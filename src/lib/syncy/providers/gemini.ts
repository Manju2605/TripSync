import type { SyncyUserContext } from '@/lib/syncy/context';
import { ensureActionProposalIfPromised } from '@/lib/syncy/fallback';
import { buildSyncySystemPrompt } from '@/lib/syncy/prompts';
import { SYNCY_TOOL_DEFINITIONS } from '@/lib/syncy/tools';
import type { SyncyChatApiResponse } from '@/lib/syncy/types';
import {
  fetchWithRetry,
  getProviderTimeoutMs,
  parseToolArgumentsSafely,
  ProviderRequestError,
  type FetchLike,
  type TurnToolExecutor,
} from '@/lib/syncy/providers/common';

export interface GeminiRunParams {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  currentRoute?: string;
  ctx: SyncyUserContext;
}

export interface GeminiRunResult {
  response: SyncyChatApiResponse;
  retryCount: number;
  durationMs: number;
  toolCallCount: number;
}

export async function runGeminiProvider(opts: {
  params: GeminiRunParams;
  apiKey: string;
  model: string;
  turnExecutor: TurnToolExecutor;
  timeoutMs?: number;
  fetchImpl?: FetchLike;
}): Promise<GeminiRunResult> {
  const { params, apiKey, model, turnExecutor, fetchImpl } = opts;
  const timeoutMs = opts.timeoutMs ?? getProviderTimeoutMs('gemini');
  const startedAt = Date.now();
  let totalRetries = 0;

  const systemPrompt = buildSyncySystemPrompt(params.ctx, params.currentRoute);
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const contents: Array<Record<string, unknown>> = [
    ...params.history.slice(-10).map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    })),
    { role: 'user', parts: [{ text: params.message }] },
  ];

  const generationConfig: Record<string, unknown> = {
    temperature: 0.5,
    maxOutputTokens: 900,
  };

  if (model.startsWith('gemini-2.5')) {
    const budgetEnv = process.env.GEMINI_THINKING_BUDGET;
    const thinkingBudget =
      budgetEnv !== undefined && Number.isFinite(Number(budgetEnv))
        ? Math.max(0, Math.min(2048, Number(budgetEnv)))
        : 256;
    generationConfig.thinkingConfig = { thinkingBudget };
  }

  for (let round = 0; round < 4; round++) {
    const { response: res, retryCount } = await fetchWithRetry({
      provider: 'gemini',
      url: endpoint,
      init: {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents,
          tools: [
            {
              functionDeclarations: SYNCY_TOOL_DEFINITIONS.map((t) => ({
                name: t.name,
                description: t.description,
                parameters: t.parameters,
              })),
            },
          ],
          generationConfig,
        }),
      },
      timeoutMs,
      maxRetries: 1,
      allowRateLimitRetry: false,
      fetchImpl,
    });
    totalRetries += retryCount;

    let data: {
      candidates?: Array<{
        content?: {
          parts?: Array<{
            text?: string;
            functionCall?: { name: string; args?: unknown };
          }>;
        };
      }>;
    };

    try {
      data = (await res.json()) as typeof data;
    } catch {
      throw new ProviderRequestError({
        provider: 'gemini',
        category: 'malformed',
        code: 'GEMINI_MALFORMED_JSON',
        message: 'Gemini returned unreadable JSON payload',
        httpStatus: res.status,
      });
    }

    const parts = data.candidates?.[0]?.content?.parts || [];
    const functionCalls = parts.filter((p) => p.functionCall);

    if (functionCalls.length === 0) {
      const replyText = parts
        .map((p) => p.text || '')
        .join('\n')
        .trim();

      if (!turnExecutor.getLatestProposal()) {
        await ensureActionProposalIfPromised({
          message: params.message,
          reply: replyText,
          ctx: params.ctx,
          turnExecutor,
        });
      }

      return {
        response: {
          reply: replyText || 'I checked your TripSync data—how else can I help?',
          provider: 'gemini',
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

    contents.push({ role: 'model', parts });

    const responseParts: Array<Record<string, unknown>> = [];
    for (const part of functionCalls) {
      const call = part.functionCall!;
      const parsedArgs = parseToolArgumentsSafely(call.args);

      if (!parsedArgs.ok) {
        responseParts.push({
          functionResponse: {
            name: call.name,
            response: { result: { error: parsedArgs.error } },
          },
        });
        continue;
      }

      const toolResult = await turnExecutor.executeTool(call.name, parsedArgs.args);
      responseParts.push({
        functionResponse: {
          name: call.name,
          response: { result: toolResult.output },
        },
      });
    }

    contents.push({ role: 'user', parts: responseParts });
  }

  return {
    response: {
      reply: 'Here is what I prepared based on your TripSync data!',
      provider: 'gemini',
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
