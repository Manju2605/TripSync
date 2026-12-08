import type { SupabaseClient } from '@supabase/supabase-js';
import type { SyncyUserContext } from '@/lib/syncy/context';
import { runGroundedFallback } from '@/lib/syncy/fallback';
import {
  createTurnToolExecutor,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_GROQ_MODEL,
  DEFAULT_OPENAI_MODEL,
  getSyncyProviderHealth,
  isProviderInCooldown,
  logSyncyProviderEvent,
  ProviderRequestError,
  recordProviderFailure,
  recordProviderSuccess,
  type FetchLike,
} from '@/lib/syncy/providers/common';
import { runGeminiProvider } from '@/lib/syncy/providers/gemini';
import { runGroqProvider } from '@/lib/syncy/providers/groq';
import { runOpenAIProvider } from '@/lib/syncy/providers/openai';
import type { SyncyChatApiResponse } from '@/lib/syncy/types';

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface GenerateSyncyParams {
  message: string;
  history: ChatTurn[];
  currentRoute?: string;
  ctx: SyncyUserContext;
  supabase: SupabaseClient;
  fetchImpl?: FetchLike;
}

function readCleanKey(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed || trimmed.includes('your-') || trimmed === 'undefined') {
    return undefined;
  }
  return trimmed;
}

export function resolveProviderEnvConfig() {
  const preferredRaw = (process.env.SYNCY_AI_PROVIDER || 'auto').trim().toLowerCase();
  const preferred =
    preferredRaw === 'gemini' || preferredRaw === 'groq' || preferredRaw === 'openai'
      ? preferredRaw
      : 'auto';

  const geminiKey = readCleanKey(process.env.GEMINI_API_KEY);
  const geminiModel = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;

  const groqKey = readCleanKey(process.env.GROQ_API_KEY);
  const groqModel = process.env.GROQ_MODEL?.trim() || DEFAULT_GROQ_MODEL;

  const openaiKey = readCleanKey(process.env.OPENAI_API_KEY);
  const openaiModel = process.env.OPENAI_MODEL?.trim() || DEFAULT_OPENAI_MODEL;

  return {
    preferred,
    gemini: { configured: Boolean(geminiKey), apiKey: geminiKey, model: geminiModel },
    groq: { configured: Boolean(groqKey), apiKey: groqKey, model: groqModel },
    openai: { configured: Boolean(openaiKey), apiKey: openaiKey, model: openaiModel },
  };
}

export function getSyncyHealthSnapshot() {
  const cfg = resolveProviderEnvConfig();
  return getSyncyProviderHealth({
    gemini: { configured: cfg.gemini.configured, model: cfg.gemini.model },
    groq: { configured: cfg.groq.configured, model: cfg.groq.model },
    openai: { configured: cfg.openai.configured, model: cfg.openai.model },
  });
}

function toProviderError(
  provider: 'gemini' | 'groq' | 'openai',
  err: unknown
): ProviderRequestError {
  if (err instanceof ProviderRequestError) return err;
  const msg = err instanceof Error ? err.message : 'Provider execution failed';
  return new ProviderRequestError({
    provider,
    category: 'transient',
    code: `${provider.toUpperCase()}_UNEXPECTED_ERROR`,
    message: msg,
  });
}

/**
 * Zero-cost Syncy AI orchestrator with automatic failover:
 *   Gemini (Primary free tier) -> Groq Qwen 3.8 27B (Secondary free tier) -> Grounded TripSync Fallback.
 * Auth/configuration errors on the primary provider are handled separately and never silently masked.
 */
export async function generateSyncyResponse(
  params: GenerateSyncyParams
): Promise<SyncyChatApiResponse> {
  const cfg = resolveProviderEnvConfig();
  const turnExecutor = createTurnToolExecutor(params.ctx, params.supabase);
  const overallStartedAt = Date.now();

  // Explicit OpenAI mode (only when user explicitly configures SYNCY_AI_PROVIDER=openai)
  if (cfg.preferred === 'openai') {
    if (!cfg.openai.apiKey) {
      return runGroundedFallback({
        message: params.message,
        ctx: params.ctx,
        supabase: params.supabase,
        notice: 'OpenAI provider selected without OPENAI_API_KEY — using grounded TripSync fallback.',
        turnExecutor,
      });
    }
    try {
      const res = await runOpenAIProvider({
        params,
        apiKey: cfg.openai.apiKey,
        model: cfg.openai.model,
        turnExecutor,
        fetchImpl: params.fetchImpl,
      });
      recordProviderSuccess('openai', cfg.openai.model, res.durationMs);
      logSyncyProviderEvent({
        event: 'provider_success',
        provider: 'openai',
        model: cfg.openai.model,
        durationMs: res.durationMs,
        httpStatus: 200,
        retryCount: res.retryCount,
        toolCallCount: res.toolCallCount,
      });
      return res.response;
    } catch (err: unknown) {
      const pErr = toProviderError('openai', err);
      recordProviderFailure('openai', cfg.openai.model, pErr, Date.now() - overallStartedAt);
      logSyncyProviderEvent({
        event: 'fallback_used',
        provider: 'fallback',
        model: 'tripsync-grounded-fallback',
        durationMs: Date.now() - overallStartedAt,
        httpStatus: pErr.httpStatus,
        timeout: pErr.isTimeout,
        retryCount: pErr.retryCount,
        toolCallCount: turnExecutor.getToolCallCount(),
        fallbackReason: pErr.code,
      });
      return runGroundedFallback({
        message: params.message,
        ctx: params.ctx,
        supabase: params.supabase,
        notice: 'AI provider unavailable right now — using grounded TripSync fallback.',
        turnExecutor,
      });
    }
  }

  let primaryFailoverReason: string | null = null;
  let geminiNotice: string | null = null;

  // Step 1: Try Google Gemini primary (when preferred is 'auto' or 'gemini')
  if (cfg.preferred !== 'groq') {
    if (!cfg.gemini.apiKey) {
      primaryFailoverReason = 'GEMINI_NOT_CONFIGURED';
    } else if (isProviderInCooldown('gemini')) {
      primaryFailoverReason = 'GEMINI_COOLDOWN';
      logSyncyProviderEvent({
        event: 'provider_failover',
        provider: 'gemini',
        model: cfg.gemini.model,
        durationMs: 0,
        retryCount: 0,
        failoverReason: 'GEMINI_COOLDOWN',
        toolCallCount: 0,
      });
    } else {
      const gStart = Date.now();
      try {
        const res = await runGeminiProvider({
          params,
          apiKey: cfg.gemini.apiKey,
          model: cfg.gemini.model,
          turnExecutor,
          fetchImpl: params.fetchImpl,
        });
        recordProviderSuccess('gemini', cfg.gemini.model, res.durationMs);
        logSyncyProviderEvent({
          event: 'provider_success',
          provider: 'gemini',
          model: cfg.gemini.model,
          durationMs: res.durationMs,
          httpStatus: 200,
          retryCount: res.retryCount,
          toolCallCount: res.toolCallCount,
        });
        return res.response;
      } catch (err: unknown) {
        const gErr = toProviderError('gemini', err);
        const gDuration = Date.now() - gStart;
        recordProviderFailure('gemini', cfg.gemini.model, gErr, gDuration);

        // Authentication / permanent configuration failures MUST NOT silently switch providers
        if (gErr.category === 'auth_config') {
          logSyncyProviderEvent({
            event: 'provider_error',
            provider: 'gemini',
            model: cfg.gemini.model,
            durationMs: gDuration,
            httpStatus: gErr.httpStatus,
            timeout: false,
            retryCount: gErr.retryCount,
            failoverReason: gErr.code,
            toolCallCount: turnExecutor.getToolCallCount(),
            fallbackReason: 'PRIMARY_AUTH_OR_CONFIG_ERROR',
          });
          return runGroundedFallback({
            message: params.message,
            ctx: params.ctx,
            supabase: params.supabase,
            notice:
              'Primary AI provider configuration error — using grounded TripSync fallback.',
            turnExecutor,
          });
        }

        primaryFailoverReason = gErr.code;
        geminiNotice =
          gErr.category === 'rate_limit'
            ? 'AI provider rate limit hit — temporarily using grounded TripSync fallback.'
            : 'AI provider unavailable right now — using grounded TripSync fallback.';

        logSyncyProviderEvent({
          event: 'provider_failover',
          provider: 'gemini',
          model: cfg.gemini.model,
          durationMs: gDuration,
          httpStatus: gErr.httpStatus,
          timeout: gErr.isTimeout,
          retryCount: gErr.retryCount,
          failoverReason: gErr.code,
          toolCallCount: turnExecutor.getToolCallCount(),
        });
      }
    }
  }

  // Step 2: Fail over to Groq Qwen 3.8 27B (free-tier secondary) if configured & allowed
  const canTryGroq =
    cfg.preferred === 'groq' || (cfg.preferred === 'auto' && Boolean(cfg.groq.apiKey));

  if (canTryGroq) {
    if (!cfg.groq.apiKey) {
      logSyncyProviderEvent({
        event: 'fallback_used',
        provider: 'fallback',
        model: 'tripsync-grounded-fallback',
        durationMs: Date.now() - overallStartedAt,
        retryCount: 0,
        toolCallCount: turnExecutor.getToolCallCount(),
        fallbackReason: 'GROQ_NOT_CONFIGURED',
      });
      return runGroundedFallback({
        message: params.message,
        ctx: params.ctx,
        supabase: params.supabase,
        notice:
          'AI provider key not configured (set GEMINI_API_KEY or GROQ_API_KEY) — running grounded TripSync data mode.',
        turnExecutor,
      });
    }

    if (isProviderInCooldown('groq')) {
      logSyncyProviderEvent({
        event: 'fallback_used',
        provider: 'fallback',
        model: 'tripsync-grounded-fallback',
        durationMs: Date.now() - overallStartedAt,
        retryCount: 0,
        failoverReason: primaryFailoverReason,
        toolCallCount: turnExecutor.getToolCallCount(),
        fallbackReason: 'GROQ_COOLDOWN',
      });
      return runGroundedFallback({
        message: params.message,
        ctx: params.ctx,
        supabase: params.supabase,
        notice:
          geminiNotice ||
          'AI provider rate limit hit — temporarily using grounded TripSync fallback.',
        turnExecutor,
      });
    }

    const qStart = Date.now();
    try {
      const res = await runGroqProvider({
        params,
        apiKey: cfg.groq.apiKey,
        model: cfg.groq.model,
        turnExecutor,
        fetchImpl: params.fetchImpl,
      });
      recordProviderSuccess('groq', cfg.groq.model, res.durationMs);
      logSyncyProviderEvent({
        event: 'provider_success',
        provider: 'groq',
        model: cfg.groq.model,
        durationMs: res.durationMs,
        httpStatus: 200,
        retryCount: res.retryCount,
        failoverReason: primaryFailoverReason,
        toolCallCount: res.toolCallCount,
      });
      return res.response;
    } catch (err: unknown) {
      const qErr = toProviderError('groq', err);
      const qDuration = Date.now() - qStart;
      recordProviderFailure('groq', cfg.groq.model, qErr, qDuration);

      const fallbackReason = primaryFailoverReason
        ? `${primaryFailoverReason}->${qErr.code}`
        : qErr.code;

      logSyncyProviderEvent({
        event: 'fallback_used',
        provider: 'fallback',
        model: 'tripsync-grounded-fallback',
        durationMs: Date.now() - overallStartedAt,
        httpStatus: qErr.httpStatus,
        timeout: qErr.isTimeout,
        retryCount: qErr.retryCount,
        failoverReason: primaryFailoverReason,
        toolCallCount: turnExecutor.getToolCallCount(),
        fallbackReason,
      });

      const notice =
        qErr.category === 'auth_config'
          ? 'Secondary AI provider configuration error — using grounded TripSync fallback.'
          : qErr.category === 'rate_limit'
            ? 'AI free-tier rate limit reached — temporarily using grounded TripSync fallback.'
            : 'AI provider unavailable right now — using grounded TripSync fallback.';

      return runGroundedFallback({
        message: params.message,
        ctx: params.ctx,
        supabase: params.supabase,
        notice,
        turnExecutor,
      });
    }
  }

  // Step 3: Neither free provider is usable -> final grounded fallback (never auto-route to paid OpenAI)
  const finalFallbackReason = primaryFailoverReason || 'NO_FREE_PROVIDER_CONFIGURED';
  logSyncyProviderEvent({
    event: 'fallback_used',
    provider: 'fallback',
    model: 'tripsync-grounded-fallback',
    durationMs: Date.now() - overallStartedAt,
    retryCount: 0,
    failoverReason: primaryFailoverReason,
    toolCallCount: turnExecutor.getToolCallCount(),
    fallbackReason: finalFallbackReason,
  });

  const finalNotice =
    !cfg.gemini.apiKey && !cfg.groq.apiKey
      ? 'AI provider key not configured (set GEMINI_API_KEY or GROQ_API_KEY) — running grounded TripSync data mode.'
      : geminiNotice || 'AI provider unavailable right now — using grounded TripSync fallback.';

  return runGroundedFallback({
    message: params.message,
    ctx: params.ctx,
    supabase: params.supabase,
    notice: finalNotice,
    turnExecutor,
  });
}
