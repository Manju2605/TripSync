import type { SupabaseClient } from '@supabase/supabase-js';
import type { SyncyUserContext } from '@/lib/syncy/context';
import { buildSyncySystemPrompt } from '@/lib/syncy/prompts';
import { executeSyncyTool, SYNCY_TOOL_DEFINITIONS } from '@/lib/syncy/tools';
import type {
  SyncyActionProposal,
  SyncyChatApiResponse,
  WhatIfScenario,
} from '@/lib/syncy/types';
import { formatCurrency } from '@/lib/utils';

interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

interface ProviderRunParams {
  message: string;
  history: ChatTurn[];
  currentRoute?: string;
  ctx: SyncyUserContext;
  supabase: SupabaseClient;
}

function getConfiguredProvider(): {
  provider: 'gemini' | 'openai' | 'fallback';
  apiKey?: string;
  model: string;
} {
  const preferred = (process.env.SYNCY_AI_PROVIDER || 'auto').toLowerCase();
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const openaiKey = process.env.OPENAI_API_KEY?.trim();

  if (preferred === 'openai' && openaiKey && !openaiKey.includes('your-')) {
    return {
      provider: 'openai',
      apiKey: openaiKey,
      model: process.env.OPENAI_MODEL?.trim() || 'gpt-4o-mini',
    };
  }
  if (preferred === 'gemini' && geminiKey && !geminiKey.includes('your-')) {
    return {
      provider: 'gemini',
      apiKey: geminiKey,
      model: process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash',
    };
  }
  if (geminiKey && !geminiKey.includes('your-')) {
    return {
      provider: 'gemini',
      apiKey: geminiKey,
      model: process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash',
    };
  }
  if (openaiKey && !openaiKey.includes('your-')) {
    return {
      provider: 'openai',
      apiKey: openaiKey,
      model: process.env.OPENAI_MODEL?.trim() || 'gpt-4o-mini',
    };
  }
  return { provider: 'fallback', model: 'tripsync-grounded-fallback' };
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 10000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function runGeminiProvider(
  params: ProviderRunParams,
  apiKey: string,
  model: string
): Promise<SyncyChatApiResponse> {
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

  let latestProposal: SyncyActionProposal | undefined;
  let latestSimulation: WhatIfScenario | undefined;

  for (let round = 0; round < 4; round++) {
    const res = await fetchWithTimeout(endpoint, {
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
        generationConfig: {
          temperature: 0.55,
          maxOutputTokens: 900,
        },
      }),
    });

    if (res.status === 429) {
      throw new Error('RATE_LIMIT');
    }
    if (!res.ok) {
      throw new Error(`GEMINI_HTTP_${res.status}`);
    }

    const data = (await res.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{
            text?: string;
            functionCall?: { name: string; args?: Record<string, unknown> };
          }>;
        };
      }>;
    };

    const parts = data.candidates?.[0]?.content?.parts || [];
    const functionCalls = parts.filter((p) => p.functionCall);

    if (functionCalls.length === 0) {
      const replyText = parts
        .map((p) => p.text || '')
        .join('\n')
        .trim();
      return {
        reply: replyText || 'I checked your TripSync data—how else can I help?',
        provider: 'gemini',
        model,
        aiConfigured: true,
        proposal: latestProposal,
        simulation: latestSimulation,
      };
    }

    contents.push({ role: 'model', parts });

    const responseParts: Array<Record<string, unknown>> = [];
    for (const part of functionCalls) {
      const call = part.functionCall!;
      const toolResult = await executeSyncyTool(
        call.name,
        call.args || {},
        params.ctx,
        params.supabase
      );
      if (toolResult.proposal) latestProposal = toolResult.proposal;
      if (toolResult.simulation) latestSimulation = toolResult.simulation;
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
    reply: 'Here is what I prepared based on your TripSync data!',
    provider: 'gemini',
    model,
    aiConfigured: true,
    proposal: latestProposal,
    simulation: latestSimulation,
  };
}

async function runOpenAIProvider(
  params: ProviderRunParams,
  apiKey: string,
  model: string
): Promise<SyncyChatApiResponse> {
  const systemPrompt = buildSyncySystemPrompt(params.ctx, params.currentRoute);
  const messages: Array<Record<string, unknown>> = [
    { role: 'system', content: systemPrompt },
    ...params.history.slice(-10).map((m) => ({
      role: m.role,
      content: m.content,
    })),
    { role: 'user', content: params.message },
  ];

  let latestProposal: SyncyActionProposal | undefined;
  let latestSimulation: WhatIfScenario | undefined;

  for (let round = 0; round < 4; round++) {
    const res = await fetchWithTimeout('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.55,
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
    });

    if (res.status === 429) {
      throw new Error('RATE_LIMIT');
    }
    if (!res.ok) {
      throw new Error(`OPENAI_HTTP_${res.status}`);
    }

    const data = (await res.json()) as {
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

    const msg = data.choices?.[0]?.message;
    const toolCalls = msg?.tool_calls || [];

    if (toolCalls.length === 0) {
      return {
        reply: msg?.content?.trim() || 'All checked! Let me know what you want to do next.',
        provider: 'openai',
        model,
        aiConfigured: true,
        proposal: latestProposal,
        simulation: latestSimulation,
      };
    }

    messages.push({
      role: 'assistant',
      content: msg?.content || null,
      tool_calls: toolCalls,
    });

    for (const tc of toolCalls) {
      let parsedArgs: Record<string, unknown> = {};
      try {
        parsedArgs = JSON.parse(tc.function.arguments || '{}');
      } catch {
        parsedArgs = {};
      }
      const toolResult = await executeSyncyTool(
        tc.function.name,
        parsedArgs,
        params.ctx,
        params.supabase
      );
      if (toolResult.proposal) latestProposal = toolResult.proposal;
      if (toolResult.simulation) latestSimulation = toolResult.simulation;

      messages.push({
        role: 'tool',
        tool_call_id: tc.id,
        content: JSON.stringify(toolResult.output),
      });
    }
  }

  return {
    reply: 'Here is what I prepared from your TripSync records!',
    provider: 'openai',
    model,
    aiConfigured: true,
    proposal: latestProposal,
    simulation: latestSimulation,
  };
}

/**
 * Grounded fallback when no LLM API key is configured or an upstream provider fails.
 * Uses only real authenticated TripSync data and clearly surfaces configuration status.
 */
async function runGroundedFallback(
  params: ProviderRunParams,
  notice: string
): Promise<SyncyChatApiResponse> {
  const q = params.message.toLowerCase();
  const { ctx, supabase } = params;
  const firstName = ctx.profile.first_name;

  // Expense add / split intent with an amount
  const amountMatch = params.message.match(/(?:₹|rs\.?|inr|\$)?\s*(\d[\d,]*(?:\.\d+)?)/i);
  const splitCountMatch = params.message.match(/(\d+)\s*(?:members?|people|friends|persons|ways)/i);

  if (
    (q.includes('add') || q.includes('log') || q.includes('record')) &&
    (q.includes('expense') || q.includes('hotel') || q.includes('food') || q.includes('cab') || q.includes('split')) &&
    amountMatch
  ) {
    const amount = Number(amountMatch[1].replace(/,/g, ''));
    const participantCount = splitCountMatch ? Number(splitCountMatch[1]) : undefined;
    const category = q.includes('hotel') || q.includes('stay')
      ? 'Accommodation'
      : q.includes('food') || q.includes('dinner') || q.includes('lunch')
        ? 'Food'
        : q.includes('cab') || q.includes('flight') || q.includes('train')
          ? 'Transportation'
          : 'Other';
    const title = q.includes('hotel')
      ? 'Hotel Stay'
      : q.includes('dinner')
        ? 'Group Dinner'
        : q.includes('cab')
          ? 'Cab Ride'
          : `${category} Expense`;

    const res = await executeSyncyTool(
      'prepareExpenseEntry',
      { title, amount, category, participantCount },
      ctx,
      supabase
    );
    if (res.proposal) {
      return {
        reply: `Got it, ${firstName}! Here's the expense preview — review and hit **Confirm & Add** when ready:`,
        provider: 'fallback',
        model: 'tripsync-grounded-fallback',
        aiConfigured: false,
        notice,
        proposal: res.proposal,
      };
    }
  }

  if (q.includes('what if') || q.includes('simulate') || q.includes('scenario')) {
    const res = await executeSyncyTool('simulateWhatIf', {}, ctx, supabase);
    return {
      reply: `Here's an interactive **What-If Simulator** for ${res.simulation?.destination || 'your trip'}. Adjust travelers, nights, or daily costs below without touching your actual expenses!`,
      provider: 'fallback',
      model: 'tripsync-grounded-fallback',
      aiConfigured: false,
      notice,
      simulation: res.simulation,
    };
  }

  if (q.includes('upcoming') || q.includes('how many') || q.includes('trips')) {
    const upcoming = ctx.trips.filter((t) => t.status !== 'completed');
    if (upcoming.length === 0) {
      return {
        reply: `Hey ${firstName}! You currently have **0 upcoming trips** in TripSync. Want me to help you set up a new trip?`,
        provider: 'fallback',
        model: 'tripsync-grounded-fallback',
        aiConfigured: false,
        notice,
      };
    }
    const list = upcoming
      .map(
        (t) =>
          `• **${t.name}** (${t.destination}) — ${t.start_date} to ${t.end_date}, ${t.member_count} member(s), spent ${formatCurrency(t.total_spent)} / ${formatCurrency(t.estimated_budget)}`
      )
      .join('\n');
    return {
      reply: `You have **${upcoming.length} upcoming/ongoing trip${upcoming.length === 1 ? '' : 's'}**, ${firstName}:\n${list}`,
      provider: 'fallback',
      model: 'tripsync-grounded-fallback',
      aiConfigured: false,
      notice,
    };
  }

  if (q.includes('spent') || q.includes('expense') || q.includes('budget') || q.includes('owe') || q.includes('optimize')) {
    const summaryRes = await executeSyncyTool('getExpenseSummary', {}, ctx, supabase);
    const data = summaryRes.output as {
      total_spent: number;
      you_owe: number;
      owed_to_you: number;
      category_breakdown: Array<{ category: string; amount: number }>;
    };
    const cats =
      data.category_breakdown.length > 0
        ? data.category_breakdown
            .map((c) => `• **${c.category}**: ${formatCurrency(c.amount)}`)
            .join('\n')
        : '• No expenses recorded yet.';
    return {
      reply: `Here's your live spending snapshot, ${firstName}:\n• **Total across trips:** ${formatCurrency(data.total_spent)}\n• **You owe:** ${formatCurrency(data.you_owe)} · **Owed to you:** ${formatCurrency(data.owed_to_you)}\n\n**By category:**\n${cats}`,
      provider: 'fallback',
      model: 'tripsync-grounded-fallback',
      aiConfigured: false,
      notice,
    };
  }

  if (q.includes('nearby') || q.includes('places')) {
    const dest = ctx.trips[0]?.destination;
    if (!dest) {
      return {
        reply: `Tell me a city or create a trip first, and I'll look up places nearby for you!`,
        provider: 'fallback',
        model: 'tripsync-grounded-fallback',
        aiConfigured: false,
        notice,
      };
    }
    const placesRes = await executeSyncyTool(
      'searchNearbyPlaces',
      { destination: dest },
      ctx,
      supabase
    );
    const out = placesRes.output as {
      configured?: boolean;
      places?: Array<{ name: string; rating: number | null; address: string }>;
      message?: string;
    };
    if (out.configured && out.places && out.places.length > 0) {
      const list = out.places
        .slice(0, 5)
        .map((p) => `• **${p.name}**${p.rating ? ` (${p.rating}★)` : ''} — ${p.address}`)
        .join('\n');
      return {
        reply: `Top spots around **${dest}**:\n${list}`,
        provider: 'fallback',
        model: 'tripsync-grounded-fallback',
        aiConfigured: false,
        notice,
      };
    }
    return {
      reply: out.message || `I couldn't fetch live places right now. Try the Explore Nearby page!`,
      provider: 'fallback',
      model: 'tripsync-grounded-fallback',
      aiConfigured: false,
      notice,
    };
  }

  if (q.includes('split') && amountMatch) {
    const amount = Number(amountMatch[1].replace(/,/g, ''));
    const count = splitCountMatch ? Number(splitCountMatch[1]) : ctx.trips[0]?.member_count || 2;
    const splitRes = await executeSyncyTool(
      'calculateExpenseSplit',
      { amount, participantCount: count },
      ctx,
      supabase
    );
    const out = splitRes.output as { amount: number; participants: number; individual_share: number };
    return {
      reply: `Splitting **${formatCurrency(out.amount)}** equally across **${out.participants} people** comes to **${formatCurrency(out.individual_share)}** per person.`,
      provider: 'fallback',
      model: 'tripsync-grounded-fallback',
      aiConfigured: false,
      notice,
    };
  }

  const reminderText =
    ctx.reminders.length > 0
      ? `\n\n**Heads up:**\n${ctx.reminders.map((r) => `• ${r.message}`).join('\n')}`
      : '';

  return {
    reply: `Hey ${firstName}! You have **${ctx.totals.upcoming_count} upcoming trip(s)** and **${formatCurrency(ctx.totals.total_expenditure)}** in recorded expenses. Ask me to check trips, calculate splits, simulate a budget, or say e.g. *"Add a hotel expense of ₹1,500 split between 4 members"*.${reminderText}`,
    provider: 'fallback',
    model: 'tripsync-grounded-fallback',
    aiConfigured: false,
    notice,
  };
}

/**
 * Provider-agnostic Syncy AI orchestrator.
 */
export async function generateSyncyResponse(
  params: ProviderRunParams
): Promise<SyncyChatApiResponse> {
  const cfg = getConfiguredProvider();

  if (cfg.provider === 'fallback' || !cfg.apiKey) {
    return runGroundedFallback(
      params,
      'AI provider key not configured (set GEMINI_API_KEY or OPENAI_API_KEY) — running grounded TripSync data mode.'
    );
  }

  try {
    if (cfg.provider === 'gemini') {
      const candidateModels = Array.from(
        new Set([
          cfg.model,
          'gemini-3.5-flash',
          'gemini-3.5-flash-lite',
          'gemini-3.8-flash',
          'gemini-3.7-flash',
        ])
      );
      let lastErr: unknown;
      for (const candidate of candidateModels) {
        try {
          return await runGeminiProvider(params, cfg.apiKey, candidate);
        } catch (err) {
          lastErr = err;
        }
      }
      throw lastErr;
    }
    return await runOpenAIProvider(params, cfg.apiKey, cfg.model);
  } catch (err: unknown) {
    const code = err instanceof Error ? err.message : 'PROVIDER_ERROR';
    const notice =
      code === 'RATE_LIMIT'
        ? 'AI provider rate limit hit — temporarily using grounded TripSync fallback.'
        : 'AI provider unavailable right now — using grounded TripSync fallback.';
    return runGroundedFallback(params, notice);
  }
}
