'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  max as maxDate,
  min as minDate,
  parseISO,
  startOfMonth,
  startOfWeek,
  subMonths,
} from 'date-fns';
import { CalendarDays, ChevronLeft, ChevronRight, MapPin, Users, ExternalLink } from 'lucide-react';
import type { TripWithMembers } from '@/types/database';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

const TRIP_PALETTE = [
  {
    pill: 'bg-amber-400 text-slate-950',
    pillMuted: 'bg-amber-400/20 text-amber-300 border-amber-400/40',
    bar: 'bg-amber-400 text-slate-950 hover:bg-amber-300',
    dot: 'bg-amber-400',
  },
  {
    pill: 'bg-violet-500 text-white',
    pillMuted: 'bg-violet-500/20 text-violet-300 border-violet-500/40',
    bar: 'bg-violet-500 text-white hover:bg-violet-400',
    dot: 'bg-violet-500',
  },
  {
    pill: 'bg-pink-500 text-white',
    pillMuted: 'bg-pink-500/20 text-pink-300 border-pink-500/40',
    bar: 'bg-pink-500 text-white hover:bg-pink-400',
    dot: 'bg-pink-500',
  },
  {
    pill: 'bg-cyan-400 text-slate-950',
    pillMuted: 'bg-cyan-400/20 text-cyan-300 border-cyan-400/40',
    bar: 'bg-cyan-400 text-slate-950 hover:bg-cyan-300',
    dot: 'bg-cyan-400',
  },
  {
    pill: 'bg-emerald-400 text-slate-950',
    pillMuted: 'bg-emerald-400/20 text-emerald-300 border-emerald-400/40',
    bar: 'bg-emerald-400 text-slate-950 hover:bg-emerald-300',
    dot: 'bg-emerald-400',
  },
  {
    pill: 'bg-orange-400 text-slate-950',
    pillMuted: 'bg-orange-400/20 text-orange-300 border-orange-400/40',
    bar: 'bg-orange-400 text-slate-950 hover:bg-orange-300',
    dot: 'bg-orange-400',
  },
];

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

interface TripCalendarDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trips: TripWithMembers[];
}

export function TripCalendarDialog({ open, onOpenChange, trips }: TripCalendarDialogProps) {
  const [currentMonth, setCurrentMonth] = useState<Date>(() => startOfMonth(new Date()));
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const [focusedTrip, setFocusedTrip] = useState<TripWithMembers | null>(null);

  const colorByTripId = useMemo(() => {
    const map = new Map<string, (typeof TRIP_PALETTE)[number]>();
    trips.forEach((trip, idx) => {
      map.set(trip.id, TRIP_PALETTE[idx % TRIP_PALETTE.length]);
    });
    return map;
  }, [trips]);

  const visibleTrips = useMemo(() => {
    if (!selectedTripId) return trips;
    return trips.filter((t) => t.id === selectedTripId);
  }, [trips, selectedTripId]);

  const weeks = useMemo(() => {
    const monthStart = startOfMonth(currentMonth);
    const monthEnd = endOfMonth(currentMonth);
    const gridStart = startOfWeek(monthStart, { weekStartsOn: 1 });
    const gridEnd = endOfWeek(monthEnd, { weekStartsOn: 1 });

    const rows: Date[][] = [];
    let cursor = gridStart;
    while (cursor <= gridEnd) {
      const week: Date[] = [];
      for (let i = 0; i < 7; i++) {
        week.push(cursor);
        cursor = addDays(cursor, 1);
      }
      rows.push(week);
    }
    return rows;
  }, [currentMonth]);

  const today = new Date();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl overflow-hidden p-0">
        {/* Vibrant Calendar Header matching shared group calendar widget */}
        <div className="bg-gradient-to-r from-teal-600 via-cyan-600 to-sky-600 px-5 pb-4 pt-5 text-white">
          <DialogHeader className="space-y-1 text-left">
            <div className="flex flex-wrap items-center justify-between gap-3 pr-8">
              <div className="flex items-center gap-2">
                <CalendarDays className="h-5 w-5" />
                <DialogTitle className="text-xl font-bold text-white">
                  {format(currentMonth, 'MMMM yyyy')}
                </DialogTitle>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-8 rounded-lg bg-white/15 px-2.5 text-xs font-semibold text-white hover:bg-white/25 hover:text-white"
                  onClick={() => setCurrentMonth(startOfMonth(new Date()))}
                >
                  Today
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8 rounded-lg bg-white/15 text-white hover:bg-white/25 hover:text-white"
                  onClick={() => setCurrentMonth((m) => subMonths(m, 1))}
                  aria-label="Previous month"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8 rounded-lg bg-white/15 text-white hover:bg-white/25 hover:text-white"
                  onClick={() => setCurrentMonth((m) => addMonths(m, 1))}
                  aria-label="Next month"
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <DialogDescription className="text-xs text-white/85">
              Color-coded trip schedule across all your journeys. Click a trip bar to view details.
            </DialogDescription>
          </DialogHeader>

          {/* Trip Filter Pills */}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedTripId(null)}
              className={cn(
                'rounded-full px-3 py-1 text-xs font-semibold transition-all',
                selectedTripId === null
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'bg-white/15 text-white hover:bg-white/25'
              )}
            >
              All Trips ({trips.length})
            </button>
            {trips.map((trip) => {
              const palette = colorByTripId.get(trip.id) || TRIP_PALETTE[0];
              const isSelected = selectedTripId === trip.id;
              return (
                <button
                  key={trip.id}
                  type="button"
                  onClick={() => {
                    setSelectedTripId((prev) => (prev === trip.id ? null : trip.id));
                    if (trip.start_date) {
                      setCurrentMonth(startOfMonth(parseISO(trip.start_date)));
                    }
                  }}
                  className={cn(
                    'rounded-full px-3 py-1 text-xs font-semibold transition-all',
                    isSelected || selectedTripId === null
                      ? palette.pill
                      : 'bg-white/15 text-white/80 hover:bg-white/25'
                  )}
                >
                  {trip.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* Calendar Grid */}
        <div className="bg-card p-4">
          <div className="grid grid-cols-7 border-b pb-2 text-center text-xs font-semibold text-muted-foreground">
            {WEEKDAYS.map((day, idx) => (
              <div key={idx}>{day}</div>
            ))}
          </div>

          <div className="divide-y divide-border/60 border-x border-b border-border/60 rounded-b-xl overflow-hidden">
            {weeks.map((week, weekIdx) => {
              const weekStart = week[0];
              const weekEnd = week[6];

              // Find trips overlapping this week
              const weekEvents = visibleTrips
                .filter((trip) => {
                  if (!trip.start_date || !trip.end_date) return false;
                  const s = parseISO(trip.start_date);
                  const e = parseISO(trip.end_date);
                  return s <= weekEnd && e >= weekStart;
                })
                .map((trip) => {
                  const s = parseISO(trip.start_date);
                  const e = parseISO(trip.end_date);
                  const clippedStart = maxDate([s, weekStart]);
                  const clippedEnd = minDate([e, weekEnd]);
                  const startCol = differenceInCalendarDays(clippedStart, weekStart) + 1;
                  const span = differenceInCalendarDays(clippedEnd, clippedStart) + 1;
                  return { trip, startCol, span };
                });

              return (
                <div key={weekIdx} className="relative min-h-[86px] bg-card">
                  {/* Day numbers row */}
                  <div className="grid grid-cols-7">
                    {week.map((day, dayIdx) => {
                      const inMonth = isSameMonth(day, currentMonth);
                      const isToday = isSameDay(day, today);
                      return (
                        <div
                          key={dayIdx}
                          className={cn(
                            'min-h-[86px] border-r last:border-r-0 border-border/40 p-1.5 text-center',
                            isToday && 'bg-primary/5',
                            !inMonth && 'bg-muted/25 text-muted-foreground/50'
                          )}
                        >
                          <span
                            className={cn(
                              'inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium',
                              isToday && 'bg-primary font-bold text-primary-foreground'
                            )}
                          >
                            {format(day, 'd')}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Spanning Trip Bars */}
                  {weekEvents.length > 0 && (
                    <div className="pointer-events-none absolute inset-x-0 top-8 space-y-1 px-1">
                      {weekEvents.slice(0, 3).map(({ trip, startCol, span }) => {
                        const palette = colorByTripId.get(trip.id) || TRIP_PALETTE[0];
                        return (
                          <div key={trip.id} className="grid grid-cols-7 gap-1">
                            <button
                              type="button"
                              onClick={() => setFocusedTrip(trip)}
                              style={{
                                gridColumn: `${startCol} / span ${span}`,
                              }}
                              className={cn(
                                'pointer-events-auto flex items-center justify-between gap-1.5 truncate rounded-full px-2.5 py-0.5 text-left text-[11px] font-semibold shadow-sm transition-transform hover:scale-[1.01]',
                                palette.bar
                              )}
                              title={`${trip.name} (${trip.destination})`}
                            >
                              <span className="truncate">{trip.name}</span>
                              <span className="hidden shrink-0 text-[10px] opacity-80 sm:inline">
                                {trip.member_count || 1}p
                              </span>
                            </button>
                          </div>
                        );
                      })}
                      {weekEvents.length > 3 && (
                        <p className="px-2 text-[10px] font-medium text-muted-foreground">
                          +{weekEvents.length - 3} more trips
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Selected Trip Quick Preview Bar */}
          {focusedTrip && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/40 p-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      'h-2.5 w-2.5 rounded-full',
                      (colorByTripId.get(focusedTrip.id) || TRIP_PALETTE[0]).dot
                    )}
                  />
                  <span className="text-sm font-semibold">{focusedTrip.name}</span>
                  <span className="text-xs text-muted-foreground">
                    · {format(parseISO(focusedTrip.start_date), 'MMM d')} –{' '}
                    {format(parseISO(focusedTrip.end_date), 'MMM d, yyyy')}
                  </span>
                </div>
                <p className="flex items-center gap-3 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3 w-3" /> {focusedTrip.destination}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3 w-3" /> {focusedTrip.member_count || 1} members
                  </span>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" asChild>
                  <Link href={`/itinerary?tripId=${focusedTrip.id}`}>Itinerary</Link>
                </Button>
                <Button size="sm" asChild>
                  <Link href={`/trips/${focusedTrip.id}`}>
                    Open Trip <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
