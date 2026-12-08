import type { SupabaseClient } from '@supabase/supabase-js';
import type { SyncyUserContext } from '@/lib/syncy/context';
import { executeSyncyTool, type SyncyToolExecutionResult } from '@/lib/syncy/tools';
import type {
  ProviderErrorCategory,
  SyncyActionProposal,
  SyncyProviderHealthSnapshot,
  SyncyProviderName,
  WhatIfScenario,
} from '@/lib/syncy/types';

export type RemoteProviderName = Exclude<SyncyProviderName, 'fallback'>;

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash';
export const DEFAULT_GROQ_MODEL = 'qwen/qwen3.8-27b';
export const DEFAULT_OPENAI_MODEL = 'gpt-4o-mini';
export const GROQ_BASE_URL = 'https://api.groq.com/openai/v1';

export type FetchLike = typeof fetch;

export interface ProviderLogEvent {
  event: 'provider_success' | 'provider_failover' | 'provider_error' | 'fallback_used';
  provider: SyncyProviderName;
  model: string;
  durationMs: number;
  httpStatus?: number | null;
  timeout?: boolean;
  retryCount: number;
  failoverReason?: string | null;
  toolCallCount: number;
  fallbackReason?: string | null;
}

export class ProviderRequestError extends Error {
  readonly provider: RemoteProviderName;
  readonly category: ProviderErrorCategory;
  readonly httpStatus: number | null;
  readonly retryAfterMs: number | null;
  readonly isTimeout: boolean;
  readonly retryCount: number;
  readonly code: string;

  constructor(opts: {
    provider: RemoteProviderName;
    category: ProviderErrorCategory;
    code: string;
    message: string;
    httpStatus?: number | null;
    retryAfterMs?: number | null;
    isTimeout?: boolean;
    retryCount?: number;
  }) {
    super(opts.message);
    this.name = 'ProviderRequestError';
    this.provider = opts.provider;
    this.category = opts.category;
    this.httpStatus = opts.httpStatus ?? null;
    this.retryAfterMs = opts.retryAfterMs ?? null;
    this.isTimeout = Boolean(opts.isTimeout);
    this.retryCount = opts.retryCount ?? 0;
    this.code = opts.code;
  }
}

export function getProviderTimeoutMs(provider: RemoteProviderName): number {
  const envName =
    provider === 'gemini'
      ? 'GEMINI_TIMEOUT_MS'
      : provider === 'groq'
        ? 'GROQ_TIMEOUT_MS'
        : 'OPENAI_TIMEOUT_MS';
  const fallbackMs = provider === 'gemini' ? 9000 : 10000;
  const parsed = Number(process.env[envName]);
  if (Number.isFinite(parsed) && parsed >= 1500 && parsed <= 25000) {
    return Math.round(parsed);
  }
  return fallbackMs;
}

export function parseRetryAfterMs(headerVal: string | null): number | null {
  if (!headerVal) return null;
  const trimmed = headerVal.trim();
  if (!trimmed) return null;

  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(60_000, Math.round(seconds * 1000));
  }

  const targetTs = Date.parse(trimmed);
  if (Number.isFinite(targetTs)) {
    const delta = targetTs - Date.now();
    return delta > 0 ? Math.min(60_000, delta) : 0;
  }

  return null;
}

export function isQuotaExhaustedHeaders(headers: Headers): boolean {
  const remReq = headers.get('x-ratelimit-remaining-requests');
  const remTok = headers.get('x-ratelimit-remaining-tokens');
  return remReq === '0' || remTok === '0';
}

export function classifyHttpStatus(
  provider: RemoteProviderName,
  status: number,
  bodyText?: string
): ProviderErrorCategory {
  if (status === 429) return 'rate_limit';
  if (status === 401 || status === 403 || status === 404) {
    return 'auth_config';
  }
  if (status === 400 || status === 422) {
    const lower = (bodyText || '').toLowerCase();
    if (lower.includes('tool_use_failed') || lower.includes('failed_generation')) {
      return 'malformed';
    }
    return 'auth_config';
  }
  if (status === 408 || status >= 500) {
    return 'transient';
  }
  return 'transient';
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function computeJitteredBackoffMs(attempt: number, baseMs = 300): number {
  const exp = baseMs * Math.pow(2, attempt);
  const jitter = Math.floor(Math.random() * 140);
  return Math.min(1800, exp + jitter);
}

/**
 * Executes an HTTP request with per-attempt AbortController timeouts and a bounded
 * retry policy (exponential backoff + jitter for transient failures; respects short
 * Retry-After headers on 429 without hammering exhausted free quotas).
 */
export async function fetchWithRetry(opts: {
  provider: RemoteProviderName;
  url: string;
  init: RequestInit;
  timeoutMs: number;
  maxRetries?: number;
  allowRateLimitRetry?: boolean;
  fetchImpl?: FetchLike;
}): Promise<{ response: Response; retryCount: number; durationMs: number }> {
  const {
    provider,
    url,
    init,
    timeoutMs,
    maxRetries = 1,
    allowRateLimitRetry = false,
    fetchImpl = fetch,
  } = opts;

  const startedAt = Date.now();
  let lastError: ProviderRequestError | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetchImpl(url, {
        ...init,
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (response.ok) {
        return {
          response,
          retryCount: attempt,
          durationMs: Date.now() - startedAt,
        };
      }

      let errBodyText = '';
      if (response.status === 400 || response.status === 422) {
        try {
          errBodyText = await response.text();
        } catch {
          errBodyText = '';
        }
      }

      const category = classifyHttpStatus(provider, response.status, errBodyText);
      const retryAfterMs = parseRetryAfterMs(response.headers.get('retry-after'));
      const quotaExhausted =
        response.status === 429 &&
        (isQuotaExhaustedHeaders(response.headers) ||
          (retryAfterMs !== null && retryAfterMs > 2000));

      lastError = new ProviderRequestError({
        provider,
        category,
        code: `${provider.toUpperCase()}_HTTP_${response.status}`,
        message: `${provider} returned HTTP ${response.status}`,
        httpStatus: response.status,
        retryAfterMs,
        isTimeout: false,
        retryCount: attempt,
      });

      if (category === 'auth_config') {
        throw lastError;
      }

      const canRetryRateLimit =
        category === 'rate_limit' &&
        allowRateLimitRetry &&
        !quotaExhausted &&
        retryAfterMs !== null &&
        retryAfterMs <= 1500;

      const canRetryTransient = category === 'transient' || category === 'malformed';

      if (attempt < maxRetries && (canRetryTransient || canRetryRateLimit)) {
        const waitMs = canRetryRateLimit
          ? Math.max(200, retryAfterMs ?? 500)
          : computeJitteredBackoffMs(attempt);
        await sleep(waitMs);
        continue;
      }

      throw lastError;
    } catch (err: unknown) {
      clearTimeout(timer);

      if (err instanceof ProviderRequestError) {
        throw err;
      }

      const isTimeout = err instanceof Error && err.name === 'AbortError';
      lastError = new ProviderRequestError({
        provider,
        category: 'transient',
        code: isTimeout
          ? `${provider.toUpperCase()}_TIMEOUT`
          : `${provider.toUpperCase()}_NETWORK_ERROR`,
        message: isTimeout
          ? `${provider} request timed out after ${timeoutMs}ms`
          : `${provider} network request failed`,
        isTimeout,
        retryCount: attempt,
      });

      if (isTimeout) {
        throw lastError;
      }

      if (attempt < maxRetries) {
        await sleep(computeJitteredBackoffMs(attempt, 250));
        continue;
      }

      throw lastError;
    }
  }

  throw (
    lastError ||
    new ProviderRequestError({
      provider,
      category: 'transient',
      code: `${provider.toUpperCase()}_UNKNOWN`,
      message: `${provider} request failed`,
    })
  );
}

/**
 * Parses model-generated tool-call JSON arguments safely without throwing on malformed payloads.
 */
export function parseToolArgumentsSafely(
  raw: unknown
): { ok: true; args: Record<string, unknown> } | { ok: false; error: string } {
  if (raw == null || raw === '') {
    return { ok: true, args: {} };
  }
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return { ok: true, args: raw as Record<string, unknown> };
  }
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Tool arguments must be a JSON object.' };
  }

  const trimmed = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  if (!trimmed) {
    return { ok: true, args: {} };
  }

  try {
    const parsed = JSON.parse(trimmed);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'Tool arguments JSON must decode to an object.' };
    }
    return { ok: true, args: parsed as Record<string, unknown> };
  } catch {
    return { ok: false, error: 'Malformed JSON in tool arguments.' };
  }
}

export function stripThinkTags(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
}

function stableArgsKey(toolName: string, args: Record<string, unknown>): string {
  const sorted = Object.keys(args)
    .sort()
    .reduce<Record<string, unknown>>((acc, key) => {
      acc[key] = args[key];
      return acc;
    }, {});
  return `${toolName}:${JSON.stringify(sorted)}`;
}

export interface TurnToolExecutor {
  executeTool: (name: string, args: Record<string, unknown>) => Promise<SyncyToolExecutionResult>;
  getLatestProposal: () => SyncyActionProposal | undefined;
  getLatestSimulation: () => WhatIfScenario | undefined;
  getToolCallCount: () => number;
  getCompletedSummaries: () => string[];
}

/**
 * Creates a per-request tool executor that deduplicates repeated tool calls and
 * preserves prepared proposals across provider failovers so actions are never duplicated.
 */
export function createTurnToolExecutor(
  ctx: SyncyUserContext,
  supabase: SupabaseClient
): TurnToolExecutor {
  const cache = new Map<string, SyncyToolExecutionResult>();
  const completedSummaries: string[] = [];
  let latestProposal: SyncyActionProposal | undefined;
  let latestSimulation: WhatIfScenario | undefined;
  let toolCallCount = 0;

  return {
    async executeTool(name: string, args: Record<string, unknown>) {
      toolCallCount += 1;
      const cacheKey = stableArgsKey(name, args);
      const cached = cache.get(cacheKey);
      if (cached) {
        if (cached.proposal) latestProposal = cached.proposal;
        if (cached.simulation) latestSimulation = cached.simulation;
        return cached;
      }

      const result = await executeSyncyTool(name, args, ctx, supabase);
      cache.set(cacheKey, result);
      if (result.proposal) latestProposal = result.proposal;
      if (result.simulation) latestSimulation = result.simulation;
      completedSummaries.push(`${name} -> ${JSON.stringify(result.output).slice(0, 500)}`);
      return result;
    },
    getLatestProposal: () => latestProposal,
    getLatestSimulation: () => latestSimulation,
    getToolCallCount: () => toolCallCount,
    getCompletedSummaries: () => [...completedSummaries],
  };
}

/**
 * Structured server-side observability log (never prints keys, prompts, or PII).
 */
export function logSyncyProviderEvent(event: ProviderLogEvent): void {
  const safePayload = {
    scope: 'syncy-ai',
    event: event.event,
    provider: event.provider,
    model: event.model,
    durationMs: event.durationMs,
    httpStatus: event.httpStatus ?? null,
    timeout: Boolean(event.timeout),
    retryCount: event.retryCount,
    failoverReason: event.failoverReason ?? null,
    toolCallCount: event.toolCallCount,
    fallbackReason: event.fallbackReason ?? null,
  };

  if (event.event === 'provider_success') {
    console.info(JSON.stringify(safePayload));
  } else {
    console.warn(JSON.stringify(safePayload));
  }
}

const healthMap = new Map<RemoteProviderName, SyncyProviderHealthSnapshot>();

function ensureHealthEntry(
  provider: RemoteProviderName,
  model: string,
  configured: boolean
): SyncyProviderHealthSnapshot {
  const existing = healthMap.get(provider);
  if (existing) {
    existing.model = model;
    existing.configured = configured;
    if (!configured && existing.status !== 'auth_error') {
      existing.status = 'unconfigured';
    }
    return existing;
  }

  const created: SyncyProviderHealthSnapshot = {
    provider,
    configured,
    model,
    status: configured ? 'healthy' : 'unconfigured',
    lastHttpStatus: null,
    lastErrorCategory: null,
    lastFailureReason: null,
    lastLatencyMs: null,
    consecutiveFailures: 0,
    cooldownUntil: null,
    lastCheckedAt: null,
  };
  healthMap.set(provider, created);
  return created;
}

export function recordProviderSuccess(
  provider: RemoteProviderName,
  model: string,
  durationMs: number
): void {
  const entry = ensureHealthEntry(provider, model, true);
  entry.status = 'healthy';
  entry.lastHttpStatus = 200;
  entry.lastErrorCategory = null;
  entry.lastFailureReason = null;
  entry.lastLatencyMs = durationMs;
  entry.consecutiveFailures = 0;
  entry.cooldownUntil = null;
  entry.lastCheckedAt = new Date().toISOString();
}

export function recordProviderFailure(
  provider: RemoteProviderName,
  model: string,
  err: ProviderRequestError,
  durationMs: number
): void {
  const entry = ensureHealthEntry(provider, model, true);
  entry.lastHttpStatus = err.httpStatus;
  entry.lastErrorCategory = err.category;
  entry.lastFailureReason = err.code;
  entry.lastLatencyMs = durationMs;
  entry.consecutiveFailures += 1;
  entry.lastCheckedAt = new Date().toISOString();

  if (err.category === 'auth_config') {
    entry.status = 'auth_error';
    entry.cooldownUntil = null;
  } else if (err.category === 'rate_limit') {
    entry.status = 'cooldown';
    const cooldownMs = Math.max(15_000, Math.min(120_000, err.retryAfterMs ?? 30_000));
    entry.cooldownUntil = Date.now() + cooldownMs;
  } else {
    entry.status = 'degraded';
    entry.cooldownUntil =
      entry.consecutiveFailures >= 3 ? Date.now() + 20_000 : null;
  }
}

export function isProviderInCooldown(provider: RemoteProviderName): boolean {
  const entry = healthMap.get(provider);
  if (!entry || !entry.cooldownUntil) return false;
  if (Date.now() >= entry.cooldownUntil) {
    entry.cooldownUntil = null;
    if (entry.status === 'cooldown') {
      entry.status = 'degraded';
    }
    return false;
  }
  return true;
}

export function getSyncyProviderHealth(configuredInfo: {
  gemini: { configured: boolean; model: string };
  groq: { configured: boolean; model: string };
  openai: { configured: boolean; model: string };
}): {
  timestamp: string;
  providers: SyncyProviderHealthSnapshot[];
} {
  return {
    timestamp: new Date().toISOString(),
    providers: [
      { ...ensureHealthEntry('gemini', configuredInfo.gemini.model, configuredInfo.gemini.configured) },
      { ...ensureHealthEntry('groq', configuredInfo.groq.model, configuredInfo.groq.configured) },
      { ...ensureHealthEntry('openai', configuredInfo.openai.model, configuredInfo.openai.configured) },
    ],
  };
}

export function resetProviderHealthForTests(): void {
  healthMap.clear();
}
