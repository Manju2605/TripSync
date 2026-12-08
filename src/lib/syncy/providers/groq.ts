import type { SyncyUserContext } from '@/lib/syncy/context';
import { ensureActionProposalIfPromised } from '@/lib/syncy/fallback';
import { buildSyncySystemPrompt } from '@/lib/syncy/prompts';
import { SYNCY_TOOL_DEFINITIONS } from '@/lib/syncy/tools';
import type { SyncyChatApiResponse } from '@/lib/syncy/types';
import {
  DEFAULT_GROQ_MODEL,
  fetchWithRetry,
  getProviderTimeoutMs,
  GROQ_BASE_URL,
  parseToolArgumentsSafely,
  ProviderRequestError,
  stripThinkTags,
  type FetchLike,
  type TurnToolExecutor,
} from '@/lib/syncy/providers/common';

export interface GroqRunParams {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  currentRoute?: string;
  ctx: SyncyUserContext;
}

export interface GroqRunResult {
  response: SyncyChatApiResponse;
  retryCount: number;
  durationMs: number;
  toolCallCount: number;
}

interface GroqToolCall {
  id?: string;
  type?: string;
  function?: {
    name?: string;
    arguments?: unknown;
  };
}

/**
 * Dedicated Groq adapter (OpenAI-compatible REST API at https://api.groq.com/openai/v1)
 * targeting Alibaba Cloud Qwen 3.8 27B (`qwen/qwen3.8-27b`) on the free tier.
 */
export async function runGroqProvider(opts: {
  params: GroqRunParams;
  apiKey: string;
  model?: string;
  baseUrl?: string;
  turnExecutor: TurnToolExecutor;
  timeoutMs?: number;
  fetchImpl?: FetchLike;
}): Promise<GroqRunResult> {
  const {
    params,
    apiKey,
    model = DEFAULT_GROQ_MODEL,
    baseUrl = GROQ_BASE_URL,
    turnExecutor,
    fetchImpl,
  } = opts;
  const timeoutMs = opts.timeoutMs ?? getProviderTimeoutMs('groq');
  const startedAt = Date.now();
  let totalRetries = 0;

  let systemPrompt = buildSyncySystemPrompt(params.ctx, params.currentRoute);
  const priorSummaries = turnExecutor.getCompletedSummaries();
  if (priorSummaries.length > 0) {
    systemPrompt += `\n\nTOOLS ALREADY EXECUTED THIS TURN (do not repeat write proposals already prepared):\n${priorSummaries.join('\n')}`;
  }

  const messages: Array<Record<string, unknown>> = [
    { role: 'system', content: systemPrompt },
    ...params.history.slice(-10).map((m) => ({
      role: m.role,
      content: m.content,
    })),
    { role: 'user', content: params.message },
  ];

  const endpoint = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const toolDeclarations = SYNCY_TOOL_DEFINITIONS.map((t) => ({
    type: 'function',
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters,
    },
  }));

  let nudgedMissingTool = false;

  for (let round = 0; round < 4; round++) {
    const requestBody: Record<string, unknown> = {
      model,
      temperature: 0.45,
      max_tokens: 900,
      messages,
      tools: toolDeclarations,
      tool_choice: nudgedMissingTool && round === 1 ? 'required' : 'auto',
      parallel_tool_calls: true,
    };

    // Qwen 3.8 on Groq defaults to `none` reasoning in instruct+tool mode; set explicitly when using Qwen 3.8
    if (model.includes('qwen3.8')) {
      requestBody.reasoning_effort = 'none';
    }

    const { response: res, retryCount } = await fetchWithRetry({
      provider: 'groq',
      url: endpoint,
      init: {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(requestBody),
      },
      timeoutMs,
      maxRetries: 1,
      allowRateLimitRetry: true,
      fetchImpl,
    });
    totalRetries += retryCount;

    let data: {
      choices?: Array<{
        message?: {
          content?: string | null;
          tool_calls?: GroqToolCall[];
        };
      }>;
    };

    try {
      data = (await res.json()) as typeof data;
    } catch {
      throw new ProviderRequestError({
        provider: 'groq',
        category: 'malformed',
        code: 'GROQ_MALFORMED_JSON',
        message: 'Groq returned unreadable JSON payload',
        httpStatus: res.status,
      });
    }

    const msg = data.choices?.[0]?.message;
    const toolCalls = Array.isArray(msg?.tool_calls) ? msg.tool_calls : [];

    if (toolCalls.length === 0) {
      const cleaned = stripThinkTags(msg?.content || '');

      const promisedCardWithoutTool =
        round === 0 &&
        !nudgedMissingTool &&
        !turnExecutor.getLatestProposal() &&
        /(confirm\s*&|confirmation card|trip preview|expense preview|hit\s+\*{0,2}confirm|tap\s+\*{0,2}confirm)/i.test(
          cleaned
        );

      if (promisedCardWithoutTool) {
        nudgedMissingTool = true;
        messages.push({ role: 'assistant', content: cleaned });
        messages.push({
          role: 'user',
          content:
            'Call the appropriate prepare* function tool now so the interactive confirmation card renders in the UI.',
        });
        continue;
      }

      if (!turnExecutor.getLatestProposal()) {
        await ensureActionProposalIfPromised({
          message: params.message,
          reply: cleaned,
          ctx: params.ctx,
          turnExecutor,
        });
      }

      return {
        response: {
          reply: cleaned || 'All checked! Let me know what you want to do next.',
          provider: 'groq',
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

    const normalizedCalls = toolCalls.map((tc, index) => ({
      id: tc.id || `groq-tc-${round}-${index}`,
      type: 'function' as const,
      function: {
        name: String(tc.function?.name || '').trim(),
        arguments:
          typeof tc.function?.arguments === 'string'
            ? tc.function.arguments
            : JSON.stringify(tc.function?.arguments ?? {}),
      },
    }));

    messages.push({
      role: 'assistant',
      content: msg?.content ?? null,
      tool_calls: normalizedCalls,
    });

    // Execute normalized tool calls (supports multiple parallel calls cleanly in order)
    for (const tc of normalizedCalls) {
      if (!tc.function.name) {
        messages.push({
          role: 'tool',
          tool_call_id: tc.id,
          content: JSON.stringify({ error: 'Missing tool function name.' }),
        });
        continue;
      }

      const parsedArgs = parseToolArgumentsSafely(tc.function.arguments);
      if (!parsedArgs.ok) {
        messages.push({
          role: 'tool',
          tool_call_id: tc.id,
          name: tc.function.name,
          content: JSON.stringify({
            error: parsedArgs.error,
            hint: 'Provide valid JSON matching the tool parameter schema.',
          }),
        });
        continue;
      }

      const toolResult = await turnExecutor.executeTool(tc.function.name, parsedArgs.args);
      messages.push({
        role: 'tool',
        tool_call_id: tc.id,
        name: tc.function.name,
        content: JSON.stringify(toolResult.output),
      });
    }
  }

  return {
    response: {
      reply: 'Here is what I prepared from your TripSync records!',
      provider: 'groq',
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
