import { ACTIVE_SYNCY_COMMANDS, type SyncyCommandDefinition } from '@/lib/syncy/commands/registry';

export interface ParsedSlashCommand {
  commandName: string;
  rawArgs: string;
}

export function isSlashCommandInput(input: string): boolean {
  return input.trim().startsWith('/');
}

export function parseSlashCommand(input: string): ParsedSlashCommand | null {
  const trimmed = input.trim();
  if (!trimmed.startsWith('/')) return null;

  const withoutSlash = trimmed.slice(1);
  const spaceIdx = withoutSlash.search(/\s/);
  if (spaceIdx === -1) {
    return {
      commandName: withoutSlash.toLowerCase(),
      rawArgs: '',
    };
  }

  return {
    commandName: withoutSlash.slice(0, spaceIdx).toLowerCase(),
    rawArgs: withoutSlash.slice(spaceIdx + 1).trim(),
  };
}

export function suggestSimilarCommands(unknownName: string): SyncyCommandDefinition[] {
  const q = unknownName.toLowerCase();
  if (!q) return ACTIVE_SYNCY_COMMANDS.slice(0, 5);
  const scored = ACTIVE_SYNCY_COMMANDS.map((cmd) => {
    let score = 0;
    if (cmd.name.startsWith(q.slice(0, 2))) score += 3;
    if (cmd.name.includes(q) || q.includes(cmd.name)) score += 4;
    if (cmd.description.toLowerCase().includes(q)) score += 2;
    return { cmd, score };
  })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map((item) => item.cmd);

  return scored.length > 0 ? scored : ACTIVE_SYNCY_COMMANDS.slice(0, 4);
}

/**
 * Parses `/expense 1500 hotel split 4` or `/expense 800 food`.
 */
export function parseExpenseArgs(rawArgs: string): {
  amount?: number;
  title?: string;
  splitCount?: number;
  error?: string;
} {
  if (!rawArgs.trim()) {
    return {
      error:
        'Missing expense details. Usage: `/expense <amount> <title> [split <N>]`\nExample: `/expense 1500 hotel split 4`',
    };
  }

  const splitMatch = rawArgs.match(/\bsplit\s+(\d+)\b/i);
  const splitCount = splitMatch ? parseInt(splitMatch[1], 10) : undefined;
  const cleaned = rawArgs.replace(/\bsplit\s+\d+\b/i, '').trim();

  const amountMatch = cleaned.match(/^₹?\s*(-?\d+(?:[.,]\d+)?)\s*(.*)$/);
  if (!amountMatch) {
    return {
      error:
        'Please specify a valid positive amount first. Example: `/expense 800 food` or `/expense 1500 hotel split 4`.',
    };
  }

  const amount = Number(amountMatch[1].replace(/,/g, ''));
  if (!Number.isFinite(amount) || amount <= 0) {
    return { error: 'Expense amount must be greater than ₹0.' };
  }

  const title = amountMatch[2].trim();
  if (!title) {
    return {
      error: `Got amount **₹${amount}**, but what was this expense for? Example: \`/expense ${amount} dinner\``,
    };
  }

  if (splitCount !== undefined && splitCount < 1) {
    return { error: 'Split count must be at least 1.' };
  }

  return { amount, title, splitCount };
}

/**
 * Parses `/split 2400 4` or `/split 2400`.
 */
export function parseSplitArgs(rawArgs: string): {
  amount?: number;
  count?: number;
  error?: string;
} {
  if (!rawArgs.trim()) {
    return { error: 'Usage: `/split <amount> [people]` — e.g. `/split 2400 4`' };
  }
  const tokens = rawArgs.trim().split(/\s+/);
  const amount = Number(tokens[0].replace(/[₹,]/g, ''));
  if (!Number.isFinite(amount) || amount <= 0) {
    return { error: 'Please provide a valid positive amount. Example: `/split 2400 4`' };
  }
  const count = tokens[1] ? parseInt(tokens[1], 10) : undefined;
  if (count !== undefined && (!Number.isFinite(count) || count < 1)) {
    return { error: 'Participant count must be at least 1.' };
  }
  return { amount, count };
}

/**
 * Parses `/settle 500 Punna`.
 */
export function parseSettleArgs(rawArgs: string): {
  amount?: number;
  memberQuery?: string;
  error?: string;
} {
  if (!rawArgs.trim()) {
    return { error: 'Usage: `/settle <amount> <member name>` — e.g. `/settle 500 Punna`' };
  }
  const match = rawArgs.match(/^₹?\s*(-?\d+(?:[.,]\d+)?)\s*(.*)$/);
  if (!match) {
    return { error: 'Please start with the settlement amount. Example: `/settle 500 Punna`' };
  }
  const amount = Number(match[1].replace(/,/g, ''));
  if (!Number.isFinite(amount) || amount <= 0) {
    return { error: 'Settlement amount must be greater than ₹0.' };
  }
  const memberQuery = match[2].trim();
  if (!memberQuery) {
    return { error: `Who did you pay ₹${amount} to? Example: \`/settle ${amount} Punna\`` };
  }
  return { amount, memberQuery };
}

/**
 * Parses `/route hotel to temple`.
 */
export function parseRouteArgs(rawArgs: string): {
  origin?: string;
  destination?: string;
  error?: string;
} {
  if (!rawArgs.trim()) {
    return { error: 'Usage: `/route <origin> to <destination>` — e.g. `/route hotel to temple`' };
  }
  const parts = rawArgs.split(/\s+to\s+/i);
  if (parts.length < 2 || !parts[0].trim() || !parts[1].trim()) {
    return { error: 'Please separate origin and destination with `to`. Example: `/route hotel to temple`' };
  }
  return { origin: parts[0].trim(), destination: parts.slice(1).join(' to ').trim() };
}
