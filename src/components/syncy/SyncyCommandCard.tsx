'use client';

import React from 'react';
import Link from 'next/link';
import {
  MapPin,
  Users,
  Wallet,
  CalendarDays,
  FolderLock,
  ExternalLink,
  CloudSun,
  Radio,
  ArrowRight,
  Star,
} from 'lucide-react';
import type { SyncyCommandResult } from '@/lib/syncy/types';
import { formatCurrency } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';

export function SyncyCommandCard({ result }: { result: SyncyCommandResult }) {
  switch (result.kind) {
    case 'trips_list':
      return (
        <div className="mt-2.5 space-y-2">
          {result.trips.map((t) => {
            const pct =
              t.estimated_budget > 0 ? Math.round((t.total_spent / t.estimated_budget) * 100) : 0;
            return (
              <Link
                key={t.id}
                href={`/trips/${t.id}`}
                className="block rounded-xl border border-border/70 bg-background/80 p-2.5 transition-colors hover:border-cyan-500/50 dark:border-white/10 dark:bg-white/[0.04]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-semibold">{t.name}</span>
                  <Badge variant="outline" className="text-[10px]">
                    {t.member_count} members
                  </Badge>
                </div>
                <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
                  <MapPin className="h-3 w-3 text-sky" /> {t.destination} · {t.start_date}
                </p>
                <div className="mt-2 space-y-1">
                  <div className="flex justify-between text-[10px] text-muted-foreground">
                    <span>Spent {formatCurrency(t.total_spent)}</span>
                    <span>Budget {formatCurrency(t.estimated_budget)} ({pct}%)</span>
                  </div>
                  <Progress value={pct} className="h-1.5" />
                </div>
              </Link>
            );
          })}
        </div>
      );

    case 'balances':
      return (
        <div className="mt-2.5 space-y-2 rounded-xl border border-border/70 bg-background/80 p-2.5 dark:border-white/10 dark:bg-white/[0.04]">
          <div className="space-y-1.5">
            {result.balances.map((b, i) => (
              <div key={i} className="flex items-center justify-between text-xs">
                <span className="truncate font-medium">{b.name}</span>
                {Math.abs(b.net) < 0.01 ? (
                  <Badge variant="outline" className="text-[10px]">Settled</Badge>
                ) : b.net > 0 ? (
                  <Badge variant="accent" className="text-[10px]">
                    +{formatCurrency(b.net)}
                  </Badge>
                ) : (
                  <Badge variant="destructive" className="text-[10px]">
                    -{formatCurrency(Math.abs(b.net))}
                  </Badge>
                )}
              </div>
            ))}
          </div>
          {result.transfers.length > 0 && (
            <div className="border-t pt-2 space-y-1 dark:border-white/10">
              <p className="text-[10px] font-semibold uppercase text-muted-foreground">
                Optimized Transfers
              </p>
              {result.transfers.map((tr, i) => (
                <div key={i} className="flex items-center justify-between text-[11px]">
                  <span className="flex items-center gap-1 truncate">
                    {tr.from} <ArrowRight className="h-3 w-3 text-muted-foreground" /> {tr.to}
                  </span>
                  <span className="font-semibold text-cyan-600 dark:text-cyan-300">
                    {formatCurrency(tr.amount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      );

    case 'budget':
      return (
        <div className="mt-2.5 space-y-2 rounded-xl border border-border/70 bg-background/80 p-3 dark:border-white/10 dark:bg-white/[0.04]">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 font-semibold">
              <Wallet className="h-3.5 w-3.5 text-emerald" /> {result.tripName}
            </span>
            <Badge variant={result.utilizationPct > 90 ? 'destructive' : 'secondary'}>
              {result.utilizationPct}% used
            </Badge>
          </div>
          <Progress value={result.utilizationPct} className="h-2" />
          <div className="grid grid-cols-3 gap-2 pt-1 text-[11px]">
            <div>
              <p className="text-muted-foreground">Budget</p>
              <p className="font-semibold">{formatCurrency(result.budget)}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Spent</p>
              <p className="font-semibold">{formatCurrency(result.spent)}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Remaining</p>
              <p className="font-semibold text-emerald">{formatCurrency(result.remaining)}</p>
            </div>
          </div>
        </div>
      );

    case 'spending':
      return (
        <div className="mt-2.5 space-y-2 rounded-xl border border-border/70 bg-background/80 p-3 dark:border-white/10 dark:bg-white/[0.04]">
          {result.categories.map((c) => (
            <div key={c.category} className="space-y-1 text-xs">
              <div className="flex justify-between">
                <span>{c.category}</span>
                <span className="font-semibold">
                  {formatCurrency(c.amount)} ({c.pct}%)
                </span>
              </div>
              <Progress value={c.pct} className="h-1.5" />
            </div>
          ))}
        </div>
      );

    case 'itinerary':
      return (
        <div className="mt-2.5 space-y-2">
          {result.items.map((item, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-border/70 bg-background/80 p-2.5 text-xs dark:border-white/10 dark:bg-white/[0.04]"
            >
              <div className="flex items-center justify-between gap-2">
                <Badge variant="secondary" className="text-[10px]">
                  Day {item.day_number}
                  {item.start_time ? ` · ${item.start_time.slice(0, 5)}` : ''}
                </Badge>
                {item.estimated_cost > 0 && (
                  <span className="text-[11px] font-semibold text-emerald">
                    {formatCurrency(item.estimated_cost)}
                  </span>
                )}
              </div>
              <p className="mt-1 flex items-center gap-1 font-semibold">
                <CalendarDays className="h-3 w-3 text-sky" /> {item.activity}
              </p>
              <p className="text-[11px] text-muted-foreground">{item.location_name}</p>
            </div>
          ))}
        </div>
      );

    case 'members':
      return (
        <div className="mt-2.5 space-y-1.5 rounded-xl border border-border/70 bg-background/80 p-2.5 dark:border-white/10 dark:bg-white/[0.04]">
          {result.members.map((m, i) => (
            <div key={i} className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-medium">
                <Users className="h-3.5 w-3.5 text-sky" /> {m.name}
              </span>
              <Badge variant="outline" className="text-[10px] capitalize">
                {m.role}
              </Badge>
            </div>
          ))}
        </div>
      );

    case 'vault':
      return (
        <div className="mt-2.5 space-y-1.5 rounded-xl border border-border/70 bg-background/80 p-2.5 dark:border-white/10 dark:bg-white/[0.04]">
          {result.documents.map((d, i) => (
            <div key={i} className="flex items-center justify-between gap-2 text-xs">
              <span className="flex items-center gap-1.5 truncate">
                <FolderLock className="h-3.5 w-3.5 shrink-0 text-sky" />
                <span className="truncate">{d.title}</span>
              </span>
              <Badge variant="outline" className="shrink-0 text-[10px]">
                {d.category}
              </Badge>
            </div>
          ))}
        </div>
      );

    case 'places':
      return (
        <div className="mt-2.5 space-y-2">
          {result.places.map((p, i) => (
            <div
              key={i}
              className="rounded-xl border border-border/70 bg-background/80 p-2.5 text-xs dark:border-white/10 dark:bg-white/[0.04]"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="font-semibold">{p.name}</span>
                {p.rating && (
                  <Badge variant="secondary" className="shrink-0 gap-1 text-[10px]">
                    <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-400" /> {p.rating}
                  </Badge>
                )}
              </div>
              <p className="mt-0.5 text-[11px] text-muted-foreground">{p.address}</p>
            </div>
          ))}
        </div>
      );

    case 'weather':
      return (
        <div className="mt-2.5 flex items-center justify-between rounded-xl border border-border/70 bg-background/80 p-3 text-xs dark:border-white/10 dark:bg-white/[0.04]">
          <div className="flex items-center gap-2.5">
            <CloudSun className="h-6 w-6 text-amber-400" />
            <div>
              <p className="font-semibold">{result.location}</p>
              <p className="text-[11px] text-muted-foreground">
                {result.condition} · Wind {result.windKmh} km/h
              </p>
            </div>
          </div>
          <span className="text-lg font-bold">{result.temperatureC}°C</span>
        </div>
      );

    case 'route':
      return (
        <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-background/80 p-3 text-xs dark:border-white/10 dark:bg-white/[0.04]">
          <div className="min-w-0">
            <p className="truncate font-semibold">
              {result.origin} → {result.destination}
            </p>
            <p className="text-[11px] text-muted-foreground">Google Maps Directions</p>
          </div>
          <a
            href={result.mapsUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-cyan-500 px-2.5 py-1.5 text-[11px] font-semibold text-slate-950 hover:bg-cyan-400"
          >
            Open <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      );

    case 'locations':
      return (
        <div className="mt-2.5 space-y-1.5 rounded-xl border border-border/70 bg-background/80 p-2.5 dark:border-white/10 dark:bg-white/[0.04]">
          {result.members.map((m, i) => (
            <div key={i} className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5">
                <Radio className={`h-3.5 w-3.5 ${m.is_sharing ? 'text-emerald' : 'text-muted-foreground'}`} />
                {m.name}
              </span>
              <Badge variant={m.is_sharing ? 'accent' : 'outline'} className="text-[10px]">
                {m.is_sharing ? 'Live' : 'Offline'}
              </Badge>
            </div>
          ))}
        </div>
      );

    case 'help':
      return (
        <div className="mt-2.5 max-h-60 space-y-1.5 overflow-y-auto rounded-xl border border-border/70 bg-background/80 p-2.5 dark:border-white/10 dark:bg-white/[0.04]">
          {result.commands.map((c) => (
            <div key={c.name} className="border-b border-border/40 pb-1.5 last:border-0 last:pb-0 dark:border-white/10">
              <div className="flex items-center justify-between gap-2">
                <code className="font-mono text-[11px] font-semibold text-cyan-600 dark:text-cyan-300">
                  {c.syntax}
                </code>
                <Badge variant="outline" className="text-[9px]">
                  {c.category}
                </Badge>
              </div>
              <p className="text-[11px] text-muted-foreground">{c.description}</p>
            </div>
          ))}
        </div>
      );

    default:
      return null;
  }
}
