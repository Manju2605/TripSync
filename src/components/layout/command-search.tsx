'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Search,
  Compass,
  MapPin,
  Wallet,
  CalendarDays,
  Sparkles,
  FolderLock,
  Music,
  Bell,
  Settings,
  Ticket,
  MessageCircle,
  LayoutDashboard,
  ArrowRight,
} from 'lucide-react';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { useAuth } from '@/components/providers';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

interface SearchTrip {
  id: string;
  name: string;
  destination: string;
}

const QUICK_ROUTES = [
  { label: 'Dashboard', hint: 'Overview & analytics', href: '/dashboard', icon: LayoutDashboard },
  { label: 'My Trips', hint: 'View and create trips', href: '/trips', icon: Compass },
  { label: 'Join a Trip', hint: 'Enter an invite code', href: '/trips/join', icon: Ticket },
  { label: 'Expenses', hint: 'Split bills & settle up', href: '/expenses', icon: Wallet },
  { label: 'Group Chat', hint: 'Message your trip crew', href: '/chat', icon: MessageCircle },
  { label: 'Itinerary', hint: 'Plan daily schedules', href: '/itinerary', icon: CalendarDays },
  { label: 'Explore Nearby', hint: 'Discover restaurants & sights', href: '/explore', icon: Sparkles },
  { label: 'Live Map', hint: 'Find your group', href: '/map', icon: MapPin },
  { label: 'Travel Vault', hint: 'Tickets & documents', href: '/vault', icon: FolderLock },
  { label: 'Watch Party', hint: 'Sync music together', href: '/watch-party', icon: Music },
  { label: 'Notifications', hint: 'Recent activity alerts', href: '/notifications', icon: Bell },
  { label: 'Settings', hint: 'Profile & theme preferences', href: '/settings', icon: Settings },
];

/**
 * Header search trigger and Ctrl/Cmd+K command palette for trips and pages.
 */
export function CommandSearch() {
  const router = useRouter();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [trips, setTrips] = useState<SearchTrip[]>([]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!open || !user || !isSupabaseConfigured()) return;
    let cancelled = false;
    (async () => {
      const supabase = createClient();
      const { data: memberRows } = await supabase
        .from('trip_members')
        .select('trip_id')
        .eq('user_id', user.id)
        .eq('status', 'active');
      const ids = (memberRows || []).map((r) => r.trip_id);
      if (ids.length === 0 || cancelled) return;
      const { data } = await supabase
        .from('trips')
        .select('id, name, destination')
        .in('id', ids)
        .order('start_date', { ascending: true });
      if (!cancelled && data) setTrips(data as SearchTrip[]);
    })();
    return () => {
      cancelled = true;
    };
  }, [open, user]);

  const normalized = query.trim().toLowerCase();

  const filteredTrips = useMemo(() => {
    if (!normalized) return trips.slice(0, 4);
    return trips.filter(
      (t) =>
        t.name.toLowerCase().includes(normalized) ||
        t.destination.toLowerCase().includes(normalized)
    );
  }, [trips, normalized]);

  const filteredRoutes = useMemo(() => {
    if (!normalized) return QUICK_ROUTES.slice(0, 6);
    return QUICK_ROUTES.filter(
      (r) =>
        r.label.toLowerCase().includes(normalized) ||
        r.hint.toLowerCase().includes(normalized)
    );
  }, [normalized]);

  const navigateTo = (href: string) => {
    setOpen(false);
    setQuery('');
    router.push(href);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="hidden h-10 w-full max-w-md items-center justify-between gap-3 rounded-full border border-border/80 bg-muted/50 px-4 text-sm text-muted-foreground transition-colors hover:border-primary/40 hover:bg-muted/80 dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-sky/40 dark:hover:bg-white/[0.07] md:flex"
      >
        <span className="flex items-center gap-2.5 truncate">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className="truncate">Search trips, places, or friends...</span>
        </span>
        <kbd className="rounded-md border border-border/80 bg-background/70 px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground dark:border-white/10 dark:bg-white/[0.06]">
          ⌘K
        </kbd>
      </button>

      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Search"
        className="flex h-9 w-9 items-center justify-center rounded-full border border-border/80 bg-muted/40 text-muted-foreground hover:bg-muted md:hidden dark:border-white/10 dark:bg-white/[0.04]"
      >
        <Search className="h-4 w-4" />
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg overflow-hidden p-0 dark:border-white/10 dark:bg-[#0b1528]/95 dark:backdrop-blur-xl">
          <DialogTitle className="sr-only">Search trips and navigation</DialogTitle>
          <div className="flex items-center gap-3 border-b px-4 py-3 dark:border-white/10">
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search trips, destinations, or sections..."
              className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
          </div>

          <div className="max-h-80 space-y-4 overflow-y-auto p-3">
            {filteredTrips.length > 0 && (
              <div className="space-y-1">
                <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Your Trips
                </p>
                {filteredTrips.map((trip) => (
                  <button
                    key={trip.id}
                    type="button"
                    onClick={() => navigateTo(`/trips/${trip.id}`)}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm transition-colors hover:bg-muted dark:hover:bg-white/[0.07]"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Compass className="h-4 w-4 shrink-0 text-sky" />
                      <span className="truncate font-medium">{trip.name}</span>
                      <span className="truncate text-xs text-muted-foreground">
                        {trip.destination}
                      </span>
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  </button>
                ))}
              </div>
            )}

            <div className="space-y-1">
              <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Quick Navigation
              </p>
              {filteredRoutes.map((route) => {
                const Icon = route.icon;
                return (
                  <button
                    key={route.href}
                    type="button"
                    onClick={() => navigateTo(route.href)}
                    className={cn(
                      'flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm transition-colors hover:bg-muted dark:hover:bg-white/[0.07]'
                    )}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <span className="font-medium">{route.label}</span>
                      <span className="truncate text-xs text-muted-foreground">{route.hint}</span>
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  </button>
                );
              })}
            </div>

            {normalized && filteredTrips.length === 0 && filteredRoutes.length === 0 && (
              <button
                type="button"
                onClick={() => navigateTo('/explore')}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm hover:bg-muted dark:hover:bg-white/[0.07]"
              >
                <span className="flex items-center gap-2.5">
                  <MapPin className="h-4 w-4 text-sky" />
                  <span>Explore places near &ldquo;{query.trim()}&rdquo;</span>
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
              </button>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
