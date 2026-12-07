'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  XCircle,
  Pencil,
  Check,
  Loader2,
  Receipt,
  Plane,
  CalendarPlus,
  Handshake,
  MailPlus,
  ExternalLink,
} from 'lucide-react';
import { EXPENSE_CATEGORIES } from '@/constants';
import { formatCurrency } from '@/lib/utils';
import type { SyncyActionProposal } from '@/lib/syncy/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface SyncyActionCardProps {
  proposal: SyncyActionProposal;
  status: 'pending' | 'confirmed' | 'cancelled';
  resultMessage?: string;
  onConfirm: (updatedProposal: SyncyActionProposal) => Promise<{ ok: boolean; message: string; link?: string }>;
  onCancel: () => void;
}

const iconByType = {
  create_trip: Plane,
  add_expense: Receipt,
  add_itinerary_item: CalendarPlus,
  record_settlement: Handshake,
  invite_member: MailPlus,
} as const;

const confirmLabelByType = {
  create_trip: 'Confirm & Create',
  add_expense: 'Confirm & Add',
  add_itinerary_item: 'Confirm & Add',
  record_settlement: 'Confirm Settlement',
  invite_member: 'Send Invitation',
} as const;

export function SyncyActionCard({
  proposal,
  status,
  resultMessage,
  onConfirm,
  onCancel,
}: SyncyActionCardProps) {
  const [draft, setDraft] = useState<SyncyActionProposal>(proposal);
  const [editing, setEditing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resultLink, setResultLink] = useState<string | undefined>(undefined);

  const Icon = iconByType[draft.type];

  const handleConfirm = async () => {
    if (submitting || status !== 'pending') return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await onConfirm(draft);
      if (!res.ok) {
        setErrorMsg(res.message);
      } else {
        setResultLink(res.link);
        setEditing(false);
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (status === 'cancelled') {
    return (
      <div className="mt-2 rounded-xl border border-border/70 bg-muted/40 px-3 py-2.5 text-xs text-muted-foreground dark:border-white/10">
        <div className="flex items-center gap-2">
          <XCircle className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span>Cancelled: {draft.title}</span>
        </div>
      </div>
    );
  }

  if (status === 'confirmed') {
    return (
      <div className="mt-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">{draft.title}</p>
              <p className="mt-0.5 text-[11px] opacity-90">{resultMessage || 'Saved successfully!'}</p>
            </div>
          </div>
          {resultLink && (
            <Link
              href={resultLink}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-500/20 px-2 py-1 text-[11px] font-semibold hover:bg-emerald-500/30"
            >
              Open <ExternalLink className="h-3 w-3" />
            </Link>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mt-2 overflow-hidden rounded-xl border border-cyan-500/35 bg-card shadow-sm dark:border-cyan-400/30 dark:bg-[#0d192e]">
      <div className="flex items-center justify-between border-b border-border/70 bg-cyan-500/10 px-3 py-2 dark:border-white/10">
        <div className="flex items-center gap-2">
          <Icon className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
          <span className="text-xs font-semibold text-foreground">{draft.title}</span>
        </div>
        <span className="rounded-full bg-cyan-500/15 px-2 py-0.5 text-[10px] font-semibold text-cyan-700 dark:text-cyan-300">
          Review
        </span>
      </div>

      <div className="space-y-2.5 p-3 text-xs">
        {!editing ? (
          <>
            {draft.type === 'add_expense' && (
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                <div>
                  <dt className="text-[10px] text-muted-foreground">Trip</dt>
                  <dd className="font-medium truncate">{draft.data.trip_name}</dd>
                </div>
                <div>
                  <dt className="text-[10px] text-muted-foreground">Category</dt>
                  <dd className="font-medium">{draft.data.category}</dd>
                </div>
                <div>
                  <dt className="text-[10px] text-muted-foreground">Title</dt>
                  <dd className="font-medium truncate">{draft.data.title}</dd>
                </div>
                <div>
                  <dt className="text-[10px] text-muted-foreground">Amount</dt>
                  <dd className="font-semibold text-foreground">{formatCurrency(draft.data.amount)}</dd>
                </div>
                <div>
                  <dt className="text-[10px] text-muted-foreground">Participants</dt>
                  <dd className="font-medium">{draft.data.participant_ids.length} members</dd>
                </div>
                <div>
                  <dt className="text-[10px] text-muted-foreground">Individual share</dt>
                  <dd className="font-semibold text-cyan-600 dark:text-cyan-300">
                    {formatCurrency(
                      draft.data.participant_ids.length > 0
                        ? Math.round((draft.data.amount / draft.data.participant_ids.length) * 100) / 100
                        : draft.data.amount
                    )}
                  </dd>
                </div>
              </dl>
            )}

            {draft.type === 'create_trip' && (
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                <div className="col-span-2">
                  <dt className="text-[10px] text-muted-foreground">Trip Name</dt>
                  <dd className="font-semibold">{draft.data.name}</dd>
                </div>
                <div>
                  <dt className="text-[10px] text-muted-foreground">Route</dt>
                  <dd className="font-medium">
                    {draft.data.starting_location} → {draft.data.destination}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] text-muted-foreground">Estimated Budget</dt>
                  <dd className="font-semibold text-cyan-600 dark:text-cyan-300">
                    {formatCurrency(draft.data.estimated_budget)}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-[10px] text-muted-foreground">Dates</dt>
                  <dd className="font-medium">
                    {draft.data.start_date} to {draft.data.end_date}
                  </dd>
                </div>
              </dl>
            )}

            {draft.type === 'add_itinerary_item' && (
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                <div>
                  <dt className="text-[10px] text-muted-foreground">Trip</dt>
                  <dd className="font-medium truncate">{draft.data.trip_name}</dd>
                </div>
                <div>
                  <dt className="text-[10px] text-muted-foreground">Day &amp; Time</dt>
                  <dd className="font-medium">
                    Day {draft.data.day_number}
                    {draft.data.start_time ? ` · ${draft.data.start_time}` : ''}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-[10px] text-muted-foreground">Activity</dt>
                  <dd className="font-semibold">{draft.data.activity}</dd>
                </div>
                <div>
                  <dt className="text-[10px] text-muted-foreground">Location</dt>
                  <dd className="font-medium truncate">{draft.data.location_name}</dd>
                </div>
                <div>
                  <dt className="text-[10px] text-muted-foreground">Est. Cost</dt>
                  <dd className="font-medium">{formatCurrency(draft.data.estimated_cost)}</dd>
                </div>
              </dl>
            )}

            {draft.type === 'record_settlement' && (
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                <div className="col-span-2">
                  <dt className="text-[10px] text-muted-foreground">Trip</dt>
                  <dd className="font-medium">{draft.data.trip_name}</dd>
                </div>
                <div>
                  <dt className="text-[10px] text-muted-foreground">From → To</dt>
                  <dd className="font-medium">
                    {draft.data.from_name} → {draft.data.to_name}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] text-muted-foreground">Amount ({draft.data.payment_method})</dt>
                  <dd className="font-semibold text-emerald-600 dark:text-emerald-300">
                    {formatCurrency(draft.data.amount)}
                  </dd>
                </div>
              </dl>
            )}

            {draft.type === 'invite_member' && (
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                <div>
                  <dt className="text-[10px] text-muted-foreground">Trip</dt>
                  <dd className="font-medium">{draft.data.trip_name}</dd>
                </div>
                <div>
                  <dt className="text-[10px] text-muted-foreground">Join Code</dt>
                  <dd className="font-mono font-semibold">{draft.data.join_code}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-[10px] text-muted-foreground">Invitee Email</dt>
                  <dd className="font-medium">{draft.data.invited_email}</dd>
                </div>
              </dl>
            )}
          </>
        ) : (
          <div className="space-y-2">
            {draft.type === 'add_expense' && (
              <>
                <div className="space-y-1">
                  <Label className="text-[11px]">Title</Label>
                  <Input
                    className="h-8 text-xs"
                    value={draft.data.title}
                    onChange={(e) =>
                      setDraft({ ...draft, data: { ...draft.data, title: e.target.value } })
                    }
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-[11px]">Amount</Label>
                    <Input
                      type="number"
                      min="1"
                      className="h-8 text-xs"
                      value={draft.data.amount}
                      onChange={(e) => {
                        const amount = Number(e.target.value) || 0;
                        const count = Math.max(1, draft.data.participant_ids.length);
                        setDraft({
                          ...draft,
                          data: {
                            ...draft.data,
                            amount,
                            per_person_share: Math.round((amount / count) * 100) / 100,
                          },
                        });
                      }}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">Category</Label>
                    <select
                      className="flex h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                      value={draft.data.category}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          data: {
                            ...draft.data,
                            category: e.target.value as typeof draft.data.category,
                          },
                        })
                      }
                    >
                      {EXPENSE_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </>
            )}

            {draft.type === 'create_trip' && (
              <>
                <div className="space-y-1">
                  <Label className="text-[11px]">Trip Name</Label>
                  <Input
                    className="h-8 text-xs"
                    value={draft.data.name}
                    onChange={(e) =>
                      setDraft({ ...draft, data: { ...draft.data, name: e.target.value } })
                    }
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-[11px]">Destination</Label>
                    <Input
                      className="h-8 text-xs"
                      value={draft.data.destination}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          data: { ...draft.data, destination: e.target.value },
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">Budget</Label>
                    <Input
                      type="number"
                      min="0"
                      className="h-8 text-xs"
                      value={draft.data.estimated_budget}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          data: {
                            ...draft.data,
                            estimated_budget: Number(e.target.value) || 0,
                          },
                        })
                      }
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-[11px]">Start Date</Label>
                    <Input
                      type="date"
                      className="h-8 text-xs"
                      value={draft.data.start_date}
                      onChange={(e) =>
                        setDraft({ ...draft, data: { ...draft.data, start_date: e.target.value } })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">End Date</Label>
                    <Input
                      type="date"
                      className="h-8 text-xs"
                      value={draft.data.end_date}
                      onChange={(e) =>
                        setDraft({ ...draft, data: { ...draft.data, end_date: e.target.value } })
                      }
                    />
                  </div>
                </div>
              </>
            )}

            {draft.type === 'add_itinerary_item' && (
              <>
                <div className="space-y-1">
                  <Label className="text-[11px]">Activity</Label>
                  <Input
                    className="h-8 text-xs"
                    value={draft.data.activity}
                    onChange={(e) =>
                      setDraft({ ...draft, data: { ...draft.data, activity: e.target.value } })
                    }
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <Label className="text-[11px]">Day</Label>
                    <Input
                      type="number"
                      min="1"
                      className="h-8 text-xs"
                      value={draft.data.day_number}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          data: {
                            ...draft.data,
                            day_number: Math.max(1, Number(e.target.value) || 1),
                          },
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">Time</Label>
                    <Input
                      type="time"
                      className="h-8 text-xs"
                      value={draft.data.start_time || ''}
                      onChange={(e) =>
                        setDraft({ ...draft, data: { ...draft.data, start_time: e.target.value } })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">Est. Cost</Label>
                    <Input
                      type="number"
                      min="0"
                      className="h-8 text-xs"
                      value={draft.data.estimated_cost}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          data: {
                            ...draft.data,
                            estimated_cost: Number(e.target.value) || 0,
                          },
                        })
                      }
                    />
                  </div>
                </div>
              </>
            )}

            {draft.type === 'record_settlement' && (
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-[11px]">Amount</Label>
                  <Input
                    type="number"
                    min="1"
                    className="h-8 text-xs"
                    value={draft.data.amount}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        data: { ...draft.data, amount: Number(e.target.value) || 0 },
                      })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px]">Method</Label>
                  <Input
                    className="h-8 text-xs"
                    value={draft.data.payment_method}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        data: { ...draft.data, payment_method: e.target.value },
                      })
                    }
                  />
                </div>
              </div>
            )}

            {draft.type === 'invite_member' && (
              <div className="space-y-1">
                <Label className="text-[11px]">Invitee Email</Label>
                <Input
                  type="email"
                  className="h-8 text-xs"
                  value={draft.data.invited_email}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      data: { ...draft.data, invited_email: e.target.value },
                    })
                  }
                />
              </div>
            )}
          </div>
        )}

        {errorMsg && (
          <p className="rounded-lg bg-destructive/10 px-2.5 py-1.5 text-[11px] text-destructive">
            {errorMsg}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button
            type="button"
            size="sm"
            disabled={submitting}
            onClick={handleConfirm}
            className="h-8 rounded-lg bg-cyan-500 px-3 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
          >
            {submitting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Check className="h-3.5 w-3.5" />
            )}
            {confirmLabelByType[draft.type]}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={submitting}
            onClick={() => setEditing((v) => !v)}
            className="h-8 rounded-lg px-2.5 text-xs"
          >
            <Pencil className="h-3 w-3" />
            {editing ? 'Done' : 'Edit'}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={submitting}
            onClick={onCancel}
            className="h-8 rounded-lg px-2.5 text-xs text-muted-foreground hover:text-destructive"
          >
            Cancel
          </Button>
        </div>
      </div>
    </div>
  );
}
