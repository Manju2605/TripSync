import type { Expense, Profile, SettlementPayment } from '@/types/database';

export interface MemberBalance {
  userId: string;
  profile?: Profile;
  totalPaid: number;
  totalShare: number;
  settlementsPaid: number;
  settlementsReceived: number;
  /** Positive = should receive money; Negative = owes money */
  netBalance: number;
}

export interface OptimizedTransfer {
  fromUserId: string;
  toUserId: string;
  fromProfile?: Profile;
  toProfile?: Profile;
  amount: number;
}

/**
 * Converts float currency to integer minor units (paise/cents) to avoid
 * floating-point drift during settlement optimization.
 */
const toCents = (val: number) => Math.round(val * 100);
const fromCents = (cents: number) => Math.round(cents) / 100;

/**
 * Distributes `totalAmount` across `memberIds` equally, assigning any
 * remainder cents deterministically to the first N members.
 */
export function calculateEqualSplits(
  totalAmount: number,
  memberIds: string[]
): Record<string, number> {
  if (memberIds.length === 0) return {};
  const totalCents = toCents(totalAmount);
  const baseCents = Math.floor(totalCents / memberIds.length);
  let remainder = totalCents - baseCents * memberIds.length;

  const result: Record<string, number> = {};
  for (const id of memberIds) {
    const extra = remainder > 0 ? 1 : 0;
    if (remainder > 0) remainder -= 1;
    result[id] = fromCents(baseCents + extra);
  }
  return result;
}

/**
 * Computes net balances for all trip members and generates the minimum-transfer
 * optimized settlement plan (greedy min-cash-flow matching), accounting for
 * already recorded partial or full settlement payments.
 */
export function computeTripBalancesAndSettlements(
  members: Array<{ user_id: string; profile?: Profile }>,
  expenses: Expense[],
  payments: SettlementPayment[]
): {
  totalExpenditure: number;
  balances: MemberBalance[];
  transfers: OptimizedTransfer[];
} {
  const balanceMap = new Map<
    string,
    {
      profile?: Profile;
      paidCents: number;
      shareCents: number;
      settledPaidCents: number;
      settledReceivedCents: number;
    }
  >();

  for (const m of members) {
    balanceMap.set(m.user_id, {
      profile: m.profile,
      paidCents: 0,
      shareCents: 0,
      settledPaidCents: 0,
      settledReceivedCents: 0,
    });
  }

  let totalExpenditureCents = 0;

  for (const expense of expenses) {
    const amountCents = toCents(Number(expense.amount));
    totalExpenditureCents += amountCents;

    if (!balanceMap.has(expense.paid_by)) {
      balanceMap.set(expense.paid_by, {
        profile: expense.payer,
        paidCents: 0,
        shareCents: 0,
        settledPaidCents: 0,
        settledReceivedCents: 0,
      });
    }
    const payerEntry = balanceMap.get(expense.paid_by)!;
    payerEntry.paidCents += amountCents;

    if (expense.splits && expense.splits.length > 0) {
      for (const split of expense.splits) {
        if (!balanceMap.has(split.user_id)) {
          balanceMap.set(split.user_id, {
            profile: split.profile,
            paidCents: 0,
            shareCents: 0,
            settledPaidCents: 0,
            settledReceivedCents: 0,
          });
        }
        balanceMap.get(split.user_id)!.shareCents += toCents(Number(split.amount));
      }
    } else if (members.length > 0) {
      // Fallback equal split across active members if splits weren't stored
      const equal = calculateEqualSplits(
        Number(expense.amount),
        members.map((m) => m.user_id)
      );
      for (const [uid, amt] of Object.entries(equal)) {
        balanceMap.get(uid)!.shareCents += toCents(amt);
      }
    }
  }

  // Apply recorded settlement payments (partial or full)
  for (const payment of payments) {
    const payCents = toCents(Number(payment.amount));
    const fromEntry = balanceMap.get(payment.from_user_id);
    const toEntry = balanceMap.get(payment.to_user_id);
    if (fromEntry) fromEntry.settledPaidCents += payCents;
    if (toEntry) toEntry.settledReceivedCents += payCents;
  }

  const balances: MemberBalance[] = [];
  const debtors: Array<{ userId: string; profile?: Profile; cents: number }> = [];
  const creditors: Array<{ userId: string; profile?: Profile; cents: number }> = [];

  for (const [userId, entry] of Array.from(balanceMap.entries())) {
    // Net = (paid - share) + settledPaid - settledReceived
    const netCents =
      entry.paidCents - entry.shareCents + entry.settledPaidCents - entry.settledReceivedCents;

    balances.push({
      userId,
      profile: entry.profile,
      totalPaid: fromCents(entry.paidCents),
      totalShare: fromCents(entry.shareCents),
      settlementsPaid: fromCents(entry.settledPaidCents),
      settlementsReceived: fromCents(entry.settledReceivedCents),
      netBalance: fromCents(netCents),
    });

    if (netCents < -1) {
      debtors.push({ userId, profile: entry.profile, cents: Math.abs(netCents) });
    } else if (netCents > 1) {
      creditors.push({ userId, profile: entry.profile, cents: netCents });
    }
  }

  // Sort descending to minimize number of transactions
  debtors.sort((a, b) => b.cents - a.cents);
  creditors.sort((a, b) => b.cents - a.cents);

  const transfers: OptimizedTransfer[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const settleCents = Math.min(debtor.cents, creditor.cents);

    if (settleCents > 0) {
      transfers.push({
        fromUserId: debtor.userId,
        toUserId: creditor.userId,
        fromProfile: debtor.profile,
        toProfile: creditor.profile,
        amount: fromCents(settleCents),
      });
    }

    debtor.cents -= settleCents;
    creditor.cents -= settleCents;

    if (debtor.cents <= 1) i++;
    if (creditor.cents <= 1) j++;
  }

  return {
    totalExpenditure: fromCents(totalExpenditureCents),
    balances,
    transfers,
  };
}
