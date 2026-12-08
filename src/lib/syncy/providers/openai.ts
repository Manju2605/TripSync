import type { SyncyUserContext } from '@/lib/syncy/context';
import { buildSyncySystemPrompt } from '@/lib/syncy/prompts';
import { SYNCY_TOOL_DEFINITIONS } from '@/lib/syncy/tools';
import type { SyncyChatApiResponse } from '@/lib/syncy/types';
import {
  DEFAULT_OPENAI_MODEL,
  fetchWithRetry,
  getProviderTimeoutMs,
  parseToolArgumentsSafely,
  ProviderRequestError,
  type FetchLike,
  type TurnToolExecutor,
} from '@/lib/syncy/providers/common';

export interface OpenAIRunParams {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  currentRoute?: string;
  ctx: SyncyUserContext;
}

export async function runOpenAIProvider(opts: {
  params: OpenAIRunParams;
  apiKey: string;
  model?: string;
  turnExecutor: TurnToolExecutor;
  timeoutMs?: number;
  fetchImpl?: FetchLike;
}): Promise<{
  response: SyncyChatApiResponse;
  retryCount: number;
  durationMs: number;
  toolCallCount: number;
}> {
  const {
    params,
    apiKey,
    model = DEFAULT_OPENAI_MODEL,
    turnExecutor,
    fetchImpl,
  } = opts;
  const timeoutMs = opts.timeoutMs ?? getProviderTimeoutMs('openai');
  const startedAt = Date.now();
  let totalRetries = 0;

  const systemPrompt = buildSyncySystemPrompt(params.ctx, params.currentRoute);
  const messages: Array<Record<string, unknown>> = [
    { role: 'system', content: systemPrompt },
    ...params.history.slice(-10).map((m) => ({
      role: m.role,
      content: m.content,
    })),
    { role: 'user', content: params.message },
  ];

  for (let round = 0; round < 4; round++) {
    const { response: res, retryCount } = await fetchWithRetry({
      provider: 'openai',
      url: 'https://api.openai.com/v1/chat/completions',
      init: {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.5,
          max_tokens: 900,
          messages,
          tools: SYNCY_TOOL_DEFINITIONS.map((t) => ({
            type: 'function',
            function: {
              name: t.name,
              description: t.description,
              parameters: t.parameters,
            },
          })),
        }),
      },
      timeoutMs,
      maxRetries: 1,
      allowRateLimitRetry: false,
      fetchImpl,
    });
    totalRetries += retryCount;

    let data: {
      choices?: Array<{
        message?: {
          content?: string | null;
          tool_calls?: Array<{
            id: string;
            function: { name: string; arguments: string };
          }>;
        };
      }>;
    };

    try {
      data = (await res.json()) as typeof data;
    } catch {
      throw new ProviderRequestError({
        provider: 'openai',
        category: 'malformed',
        code: 'OPENAI_MALFORMED_JSON',
        message: 'OpenAI returned unreadable JSON payload',
        httpStatus: res.status,
      });
    }

    const msg = data.choices?.[0]?.message;
    const toolCalls = msg?.tool_calls || [];

    if (toolCalls.length === 0) {
      return {
        response: {
          reply: msg?.content?.trim() || 'All checked! Let me know what you want to do next.',
          provider: 'openai',
          model,
          aiConfigured: true,
          proposal: turnExecutor.getLatestProposal(),
          simulation: turnExecutor.getLatestSimulation(),
        },
        retryCount: totalRetries,
        durationMs: Date.now() - startedAt,
        toolCallCount: turnExecutor.getToolCallCount(),
      };
    }

    messages.push({
      role: 'assistant',
      content: msg?.content || null,
      tool_calls: toolCalls,
    });

    for (const tc of toolCalls) {
      const parsedArgs = parseToolArgumentsSafely(tc.function.arguments);
      if (!parsedArgs.ok) {
        messages.push({
          role: 'tool',
          tool_call_id: tc.id,
          content: JSON.stringify({ error: parsedArgs.error }),
        });
        continue;
      }

      const toolResult = await turnExecutor.executeTool(tc.function.name, parsedArgs.args);
      messages.push({
        role: 'tool',
        tool_call_id: tc.id,
        content: JSON.stringify(toolResult.output),
      });
    }
  }

  return {
    response: {
      reply: 'Here is what I prepared from your TripSync records!',
      provider: 'openai',
      model,
      aiConfigured: true,
      proposal: turnExecutor.getLatestProposal(),
      simulation: turnExecutor.getLatestSimulation(),
    },
    retryCount: totalRetries,
    durationMs: Date.now() - startedAt,
    toolCallCount: turnExecutor.getToolCallCount(),
  };
}
