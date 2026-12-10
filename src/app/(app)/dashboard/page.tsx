'use client';

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  differenceInCalendarDays,
  format,
  formatDistanceToNow,
  isAfter,
  isBefore,
  isSameMonth,
  parseISO,
} from 'date-fns';
import {
  Compass,
  Plus,
  Plane,
  Wallet,
  Sparkles,
  Music,
  Calendar,
  Users,
  CheckCircle2,
  HandCoins,
  MapPin,
  UserPlus,
  Receipt,
  PieChart as PieChartIcon,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  CalendarDays,
  FolderLock,
  Bell,
  Settings,
  Navigation,
  PlayCircle,
} from 'lucide-react';
import { useHowItWorks } from '@/components/help/how-it-works-context';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip as RechartsTooltip,
} from 'recharts';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { useAuth } from '@/components/providers';
import { CATEGORY_COLORS } from '@/constants';
import { computeTripBalancesAndSettlements } from '@/lib/settlement';
import { formatCurrency, getInitials } from '@/lib/utils';
import type {
  Expense,
  ExpenseCategory,
  SettlementPayment,
  TripWithMembers,
  AppNotification,
} from '@/types/database';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';

const HERO_SLIDES = [
  {
    prefix: 'Your next ',
    highlight: 'adventure',
    suffix: ' awaits!',
    subtitle: 'Plan, travel, and make memories together with TripSync.',
  },
  {
    prefix: 'Every mile ',
    highlight: 'perfectly',
    suffix: ' in sync!',
    subtitle: 'Split expenses fairly, share live maps, and keep documents ready.',
  },
  {
    prefix: 'Travel more, ',
    highlight: 'worry',
    suffix: ' less!',
    subtitle: 'Your crew, itinerary, and watch parties all in one command center.',
  },
  {
    prefix: 'Collect ',
    highlight: 'moments',
    suffix: ', not things.',
    subtitle: 'Create a trip or enter an invite code to jump right in.',
  },
];

const VIBRANT_CHART_COLORS: Record<string, string> = {
  Accommodation: '#38BDF8',
  Food: '#10B981',
  Transportation: '#818CF8',
  Shopping: '#F59E0B',
  Tickets: '#A855F7',
  Fuel: '#F43F5E',
  Entertainment: '#EC4899',
  Other: '#64748B',
};

export default function DashboardPage() {
  const { user, profile } = useAuth();
  const { openHowItWorks } = useHowItWorks();
  const [trips, setTrips] = useState<TripWithMembers[]>([]);
  const [allExpenses, setAllExpenses] = useState<Expense[]>([]);
  const [totalExpenditure, setTotalExpenditure] = useState(0);
  const [amountOwed, setAmountOwed] = useState(0);
  const [amountToReceive, setAmountToReceive] = useState(0);
  const [yourShare, setYourShare] = useState(0);
  const [activities, setActivities] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [heroSlide, setHeroSlide] = useState(0);
  const prefersReduced = useReducedMotion();

  useEffect(() => {
    if (prefersReduced) return;
    const timer = setInterval(() => {
      setHeroSlide((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [prefersReduced]);
  const [featuredIndex, setFeaturedIndex] = useState(0);
  const [expenseFilter, setExpenseFilter] = useState<'all' | 'month'>('all');
  const [showAllActions, setShowAllActions] = useState(false);

  const loadDashboard = useCallback(async () => {
    if (!user || !isSupabaseConfigured()) {
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();

      const { data: memberRows } = await supabase
        .from('trip_members')
        .select('trip_id')
        .eq('user_id', user.id)
        .eq('status', 'active');

      const tripIds = (memberRows || []).map((r) => r.trip_id);

      if (tripIds.length > 0) {
        const [{ data: tripsData }, { data: expensesData }, { data: paymentsData }] =
          await Promise.all([
            supabase
              .from('trips')
              .select(
                '*, trip_members(user_id, role, status, profile:profiles(id, full_name, avatar_url))'
              )
              .in('id', tripIds)
              .order('start_date', { ascending: true }),
            supabase
              .from('expenses')
              .select('*, splits:expense_splits(*)')
              .in('trip_id', tripIds),
            supabase.from('settlement_payments').select('*').in('trip_id', tripIds),
          ]);

        const fetchedExpenses = (expensesData || []) as Expense[];
        const allPayments = (paymentsData || []) as SettlementPayment[];

        let userOweTotal = 0;
        let userReceiveTotal = 0;
        let userShareTotal = 0;
        let grandTotal = 0;

        const enrichedTrips = ((tripsData || []) as TripWithMembers[]).map((t) => {
          const tripExp = fetchedExpenses.filter((e) => e.trip_id === t.id);
          const tripPay = allPayments.filter((p) => p.trip_id === t.id);
          const activeMembers = (t.trip_members || []).filter((m) => m.status === 'active');

          const { totalExpenditure: tripTotal, balances } =
            computeTripBalancesAndSettlements(activeMembers, tripExp, tripPay);

          grandTotal += tripTotal;
          const myBal = balances.find((b) => b.userId === user.id);
          if (myBal) {
            userShareTotal += myBal.totalShare;
            if (myBal.netBalance < -0.01) userOweTotal += Math.abs(myBal.netBalance);
            if (myBal.netBalance > 0.01) userReceiveTotal += myBal.netBalance;
          }

          return {
            ...t,
            member_count: activeMembers.length,
            total_spent: tripTotal,
          };
        });

        setTrips(enrichedTrips);
        setAllExpenses(fetchedExpenses);
        setTotalExpenditure(grandTotal);
        setAmountOwed(userOweTotal);
        setAmountToReceive(userReceiveTotal);
        setYourShare(userShareTotal);
      } else {
        setTrips([]);
        setAllExpenses([]);
      }

      const { data: notifData } = await supabase
        .from('notifications')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(6);

      if (notifData) setActivities(notifData as AppNotification[]);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const now = useMemo(() => new Date(), []);
  const upcomingTrips = useMemo(
    () => trips.filter((t) => !isBefore(parseISO(t.end_date), now)),
    [trips, now]
  );
  const completedTrips = useMemo(
    () => trips.filter((t) => isBefore(parseISO(t.end_date), now)),
    [trips, now]
  );

  const safeFeaturedIndex =
    upcomingTrips.length > 0 ? Math.min(featuredIndex, upcomingTrips.length - 1) : 0;
  const featuredTrip = upcomingTrips[safeFeaturedIndex];

  const { categoryChartData, filteredExpenseTotal } = useMemo(() => {
    const filtered =
      expenseFilter === 'month'
        ? allExpenses.filter((e) => {
            const d = e.expense_date ? parseISO(e.expense_date) : parseISO(e.created_at);
            return isSameMonth(d, now);
          })
        : allExpenses;

    const catMap = new Map<string, number>();
    let sum = 0;
    for (const exp of filtered) {
      const amt = Number(exp.amount) || 0;
      sum += amt;
      catMap.set(exp.category, (catMap.get(exp.category) || 0) + amt);
    }

    const sorted = Array.from(catMap.entries())
      .map(([name, value]) => ({
        name,
        value: Math.round(value * 100) / 100,
        pct: sum > 0 ? Math.round((value / sum) * 100) : 0,
        color:
          VIBRANT_CHART_COLORS[name] ||
          CATEGORY_COLORS[name as ExpenseCategory] ||
          '#64748B',
      }))
      .sort((a, b) => b.value - a.value);

    return { categoryChartData: sorted, filteredExpenseTotal: sum };
  }, [allExpenses, expenseFilter, now]);

  const firstName = profile?.full_name?.split(' ')[0] || 'Traveler';
  const pendingSettlements = Math.round((amountOwed + amountToReceive) * 100) / 100;
  const currentHero = HERO_SLIDES[heroSlide];

  const quickActions = [
    {
      label: 'Create Trip',
      href: '/trips?create=1',
      icon: Plane,
      color: 'bg-cyan-500/15 text-cyan-500 dark:text-cyan-300 ring-1 ring-cyan-400/25',
    },
    {
      label: 'Add Expense',
      href: '/expenses?add=1',
      icon: Wallet,
      color: 'bg-emerald-500/15 text-emerald-500 dark:text-emerald-300 ring-1 ring-emerald-400/25',
    },
    {
      label: 'Split Bill',
      href: '/expenses',
      icon: Users,
      color: 'bg-sky-500/15 text-sky-500 dark:text-sky-300 ring-1 ring-sky-400/25',
    },
    {
      label: 'Invite Friends',
      href: '/trips/join',
      icon: UserPlus,
      color: 'bg-fuchsia-500/15 text-fuchsia-500 dark:text-fuchsia-300 ring-1 ring-fuchsia-400/25',
    },
    {
      label: 'Explore Nearby',
      href: '/explore',
      icon: MapPin,
      color: 'bg-indigo-500/15 text-indigo-500 dark:text-indigo-300 ring-1 ring-indigo-400/25',
    },
    {
      label: 'Watch Party',
      href: '/watch-party',
      icon: Music,
      color: 'bg-rose-500/15 text-rose-500 dark:text-rose-300 ring-1 ring-rose-400/25',
    },
    {
      label: 'Group Chat',
      href: '/chat',
      icon: MessageCircle,
      color: 'bg-teal-500/15 text-teal-500 dark:text-teal-300 ring-1 ring-teal-400/25',
    },
    {
      label: 'Itinerary',
      href: '/itinerary',
      icon: CalendarDays,
      color: 'bg-amber-500/15 text-amber-500 dark:text-amber-300 ring-1 ring-amber-400/25',
    },
    {
      label: 'Live Map',
      href: '/map',
      icon: Navigation,
      color: 'bg-cyan-500/15 text-cyan-500 dark:text-cyan-300 ring-1 ring-cyan-400/25',
    },
    {
      label: 'Travel Vault',
      href: '/vault',
      icon: FolderLock,
      color: 'bg-purple-500/15 text-purple-500 dark:text-purple-300 ring-1 ring-purple-400/25',
    },
    {
      label: 'Notifications',
      href: '/notifications',
      icon: Bell,
      color: 'bg-orange-500/15 text-orange-500 dark:text-orange-300 ring-1 ring-orange-400/25',
    },
    {
      label: 'Settings',
      href: '/settings',
      icon: Settings,
      color: 'bg-slate-500/15 text-slate-500 dark:text-slate-300 ring-1 ring-slate-400/25',
    },
  ];

  const visibleQuickActions = showAllActions ? quickActions : quickActions.slice(0, 6);

  const kpiCards = [
    {
      label: 'Total Trips',
      value: String(trips.length),
      hint: upcomingTrips.length > 0 ? `+${upcomingTrips.length}` : undefined,
      hintTone: 'text-emerald-500 dark:text-emerald-400',
      icon: Plane,
      iconClass: 'bg-sky-500/20 text-sky-400 ring-1 ring-sky-400/30',
    },
    {
      label: 'Upcoming Trips',
      value: String(upcomingTrips.length),
      href: '/trips',
      linkLabel: '→ View',
      icon: Calendar,
      iconClass: 'bg-violet-500/20 text-violet-400 ring-1 ring-violet-400/30',
    },
    {
      label: 'Completed Trips',
      value: String(completedTrips.length),
      icon: CheckCircle2,
      iconClass: 'bg-emerald-500/20 text-emerald-400 ring-1 ring-emerald-400/30',
    },
    {
      label: 'Total Expenditure',
      value: formatCurrency(totalExpenditure),
      hint: totalExpenditure > 0 ? 'Active' : undefined,
      hintTone: 'text-emerald-500 dark:text-emerald-400',
      icon: Wallet,
      iconClass: 'bg-amber-500/20 text-amber-400 ring-1 ring-amber-400/30',
    },
    {
      label: 'You Owe',
      value: formatCurrency(amountOwed),
      icon: Users,
      iconClass: 'bg-rose-500/20 text-rose-400 ring-1 ring-rose-400/30',
    },
    {
      label: 'Owed to You',
      value: formatCurrency(amountToReceive),
      icon: HandCoins,
      iconClass: 'bg-teal-500/20 text-teal-400 ring-1 ring-teal-400/30',
    },
  ];

  return (
    <div className="space-y-5">
      {/* Scenic Welcome Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-border/70 bg-[#08152b] text-white shadow-lg dark:border-white/[0.1] dark:shadow-[0_16px_48px_rgba(2,8,23,0.5)]">
        {/* Background Airplane Wing Artwork */}
        <div className="absolute inset-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/hero-wing.jpg"
            alt="Airplane wing above sunset clouds"
            className="h-full w-full object-cover object-right opacity-85"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#061226] via-[#091a36]/90 to-[#091a36]/20" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#061226]/70 via-transparent to-transparent" />
        </div>

        <div className="relative z-10 flex flex-col justify-between gap-6 p-6 sm:p-8 lg:min-h-[210px]">
          <div className="max-w-xl space-y-2.5">
            <p className="text-sm font-medium text-sky-200/90 sm:text-base">
              Hey, <span className="font-semibold text-white">{firstName}</span>! 👋
            </p>
            <AnimatePresence mode="wait">
              <motion.div
                key={heroSlide}
                initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReduced ? undefined : { opacity: 0, y: -6 }}
                transition={{ duration: 0.3, ease: 'easeOut' }}
                className="space-y-2"
              >
                <h1 className="text-2xl font-bold tracking-tight sm:text-4xl">
                  {currentHero.prefix}
                  <span className="font-script text-3xl font-bold text-cyan-300 drop-shadow-[0_0_16px_rgba(34,211,238,0.45)] sm:text-5xl">
                    {currentHero.highlight}
                  </span>
                  {currentHero.suffix}
                </h1>
                <p className="text-xs text-slate-200/85 sm:text-sm">{currentHero.subtitle}</p>
              </motion.div>
            </AnimatePresence>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Button
                asChild
                className="rounded-full bg-gradient-to-r from-cyan-400 to-sky-400 px-5 font-semibold text-slate-950 shadow-[0_0_24px_rgba(34,211,238,0.48)] transition-all hover:brightness-110"
              >
                <Link href="/trips?create=1">
                  <Plane className="h-4 w-4" /> + New Trip
                </Link>
              </Button>
              <Button
                variant="outline"
                asChild
                className="rounded-full border-white/25 bg-white/10 px-5 text-white backdrop-blur-md transition-all hover:-translate-y-0.5 hover:bg-white/20 hover:text-white active:scale-[0.98]"
              >
                <Link href="/trips/join">
                  <Users className="h-4 w-4" /> Join with Code
                </Link>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={openHowItWorks}
                className="rounded-full border-cyan-400/50 bg-cyan-500/15 px-5 text-cyan-200 shadow-[0_0_20px_rgba(34,211,238,0.18)] backdrop-blur-md transition-all hover:-translate-y-0.5 hover:border-cyan-300/80 hover:bg-cyan-500/25 hover:text-white active:scale-[0.98]"
              >
                <PlayCircle className="h-4 w-4 text-cyan-300" /> See How It Works
              </Button>
            </div>
          </div>

          {/* Bottom Quote + Slide Indicators */}
          <div className="flex items-end justify-between">
            <div className="hidden sm:block" />
            <div className="pointer-events-none flex items-center gap-1.5" aria-hidden="true">
              {HERO_SLIDES.map((_, idx) => (
                <span
                  key={idx}
                  className={
                    idx === heroSlide
                      ? 'h-1.5 w-5 rounded-full bg-white transition-all duration-300'
                      : 'h-1.5 w-1.5 rounded-full bg-white/40 transition-all duration-300'
                  }
                />
              ))}
            </div>
            <p className="hidden -rotate-3 font-script text-lg text-white/90 drop-shadow md:block">
              Collect moments,
              <br />
              not things ♡
            </p>
          </div>
        </div>
      </section>

      {/* 6 KPI Metric Cards */}
      {loading ? (
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-2xl" />
          ))}
        </div>
      ) : (
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {kpiCards.map((kpi) => {
            const Icon = kpi.icon;
            return (
              <div
                key={kpi.label}
                className="glass-panel flex items-center gap-3.5 rounded-2xl p-4 transition-transform hover:-translate-y-0.5"
              >
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${kpi.iconClass}`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11px] font-medium text-muted-foreground">
                    {kpi.label}
                  </p>
                  <div className="mt-0.5 flex items-baseline justify-between gap-2">
                    <p className="truncate text-xl font-bold tracking-tight">{kpi.value}</p>
                    {kpi.hint && (
                      <span className={`shrink-0 text-[11px] font-semibold ${kpi.hintTone}`}>
                        {kpi.hint}
                      </span>
                    )}
                    {kpi.href && (
                      <Link
                        href={kpi.href}
                        className="shrink-0 text-[11px] font-medium text-primary hover:underline dark:text-sky"
                      >
                        {kpi.linkLabel}
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Main Asymmetric Two-Column Dashboard Grid */}
      <div className="grid min-w-0 items-start gap-5 lg:grid-cols-12">
        {/* Left Column (Upcoming Trip + Quick Actions) */}
        <div className="min-w-0 space-y-5 lg:col-span-7">
          {/* Featured Upcoming Trip */}
          <section className="glass-panel min-w-0 overflow-hidden rounded-2xl p-4 sm:p-5">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-amber-400" />
                <h2 className="text-base font-semibold">Upcoming Trip</h2>
              </div>
              <div className="flex items-center gap-2">
                {upcomingTrips.length > 1 && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        setFeaturedIndex((i) => (i - 1 + upcomingTrips.length) % upcomingTrips.length)
                      }
                      aria-label="Previous upcoming trip"
                      className="rounded-lg border border-border/70 p-1 text-muted-foreground hover:bg-muted dark:border-white/10 dark:hover:bg-white/[0.07]"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>
                    <span className="text-[11px] text-muted-foreground">
                      {safeFeaturedIndex + 1}/{upcomingTrips.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => setFeaturedIndex((i) => (i + 1) % upcomingTrips.length)}
                      aria-label="Next upcoming trip"
                      className="rounded-lg border border-border/70 p-1 text-muted-foreground hover:bg-muted dark:border-white/10 dark:hover:bg-white/[0.07]"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
                <Link
                  href="/trips"
                  className="text-xs font-medium text-primary hover:underline dark:text-sky"
                >
                  View all trips →
                </Link>
              </div>
            </div>

            {loading ? (
              <Skeleton className="h-64 w-full rounded-xl" />
            ) : !featuredTrip ? (
              <EmptyState
                icon={<Compass className="h-6 w-6" />}
                title="No upcoming trips yet"
                description="Create a new trip or join a friend's trip using their unique invite code."
                action={
                  <Button asChild>
                    <Link href="/trips?create=1">Create Your First Trip</Link>
                  </Button>
                }
              />
            ) : (
              (() => {
                const startDate = parseISO(featuredTrip.start_date);
                const endDate = parseISO(featuredTrip.end_date);
                const isOngoing = !isAfter(startDate, now) && !isBefore(endDate, now);
                const daysUntil = Math.max(0, differenceInCalendarDays(startDate, now));
                const budgetPct =
                  featuredTrip.estimated_budget > 0
                    ? Math.min(
                        100,
                        Math.round(
                          ((featuredTrip.total_spent || 0) / featuredTrip.estimated_budget) * 100
                        )
                      )
                    : 0;
                const activeMembers = (featuredTrip.trip_members || []).filter(
                  (m) => m.status === 'active'
                );

                return (
                  <div className="overflow-hidden rounded-xl border border-border/70 bg-muted/20 dark:border-white/10 dark:bg-[#081223]/90">
                    {/* Scenic Cover Image */}
                    <div className="relative h-48 w-full sm:h-52">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={featuredTrip.cover_image_url || '/images/default-trip-cover.jpg'}
                        alt={featuredTrip.name}
                        className="h-full w-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#061121] via-[#061121]/45 to-black/15" />

                      {/* Status Pill */}
                      <div className="absolute left-4 top-4">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-400/40 backdrop-blur-md">
                          <Calendar className="h-3.5 w-3.5" />
                          {isOngoing
                            ? 'Ongoing now'
                            : daysUntil === 0
                              ? 'Starts today'
                              : `Starts in ${daysUntil} day${daysUntil === 1 ? '' : 's'}`}
                        </span>
                      </div>

                      {/* Trip Title + Member Avatars */}
                      <div className="absolute inset-x-4 bottom-4 flex items-end justify-between gap-3 text-white">
                        <div className="min-w-0">
                          <h3 className="truncate text-xl font-bold sm:text-2xl">
                            {featuredTrip.name}
                          </h3>
                          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-200/90">
                            <span className="flex items-center gap-1.5">
                              <Calendar className="h-3.5 w-3.5 text-sky-300" />
                              {format(startDate, 'MMM d')} – {format(endDate, 'MMM d, yyyy')}
                            </span>
                            <span className="flex items-center gap-1.5">
                              <Users className="h-3.5 w-3.5 text-sky-300" />
                              {featuredTrip.member_count || 1} Member
                              {(featuredTrip.member_count || 1) === 1 ? '' : 's'}
                            </span>
                          </div>
                        </div>

                        {activeMembers.length > 0 && (
                          <div className="flex shrink-0 items-center -space-x-2">
                            {activeMembers.slice(0, 2).map((member) => (
                              <Avatar
                                key={member.user_id}
                                className="h-8 w-8 border-2 border-[#061121] ring-1 ring-white/25"
                              >
                                <AvatarImage src={member.profile?.avatar_url ?? undefined} />
                                <AvatarFallback className="bg-sky-500/30 text-[10px] font-semibold text-white">
                                  {getInitials(member.profile?.full_name)}
                                </AvatarFallback>
                              </Avatar>
                            ))}
                            {activeMembers.length > 2 && (
                              <span className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#061121] bg-slate-800 text-[11px] font-semibold text-white">
                                +{activeMembers.length - 2}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Budget Footer Bar */}
                    <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="flex items-center gap-1.5 text-muted-foreground">
                            <Wallet className="h-3.5 w-3.5 text-emerald-400" />
                            Budget Used
                          </span>
                          <span className="font-semibold">
                            {formatCurrency(featuredTrip.total_spent || 0)} /{' '}
                            {formatCurrency(featuredTrip.estimated_budget)}
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-muted dark:bg-white/10">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-300"
                            style={{ width: `${budgetPct}%` }}
                          />
                        </div>
                      </div>

                      <Button
                        asChild
                        size="sm"
                        className="shrink-0 rounded-full bg-foreground text-background hover:bg-foreground/90 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-100"
                      >
                        <Link href={`/trips/${featuredTrip.id}`}>
                          View Trip <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </Button>
                    </div>
                  </div>
                );
              })()
            )}
          </section>

          {/* Quick Actions */}
          <section className="glass-panel rounded-2xl p-5">
            <div className="mb-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-amber-400" />
                <h2 className="text-base font-semibold">Quick Actions</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowAllActions((v) => !v)}
                className="text-xs font-medium text-primary hover:underline dark:text-sky"
              >
                {showAllActions ? 'Show less ↑' : 'View all →'}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
              {visibleQuickActions.map((action) => {
                const Icon = action.icon;
                return (
                  <Link
                    key={action.label}
                    href={action.href}
                    className="group flex flex-col items-center justify-center gap-2.5 rounded-xl border border-border/70 bg-background/50 p-3.5 text-center transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md dark:border-white/[0.08] dark:bg-white/[0.03] dark:hover:border-sky/40 dark:hover:bg-white/[0.06]"
                  >
                    <div
                      className={`flex h-10 w-10 items-center justify-center rounded-xl transition-transform group-hover:scale-105 ${action.color}`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <span className="text-[11px] font-semibold">{action.label}</span>
                  </Link>
                );
              })}
            </div>
          </section>
        </div>

        {/* Right Column (Overall Trip Expenses + Upcoming Activities) */}
        <div className="min-w-0 space-y-5 lg:col-span-5">
          {/* Overall Trip Expenses */}
          <section className="glass-panel min-w-0 overflow-hidden rounded-2xl p-4 sm:p-5">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <PieChartIcon className="h-4 w-4 text-sky" />
                <h2 className="text-base font-semibold">Overall Trip Expenses</h2>
              </div>
              <div className="inline-flex rounded-full border border-border/70 bg-muted/50 p-0.5 text-[11px] dark:border-white/10 dark:bg-white/[0.04]">
                <button
                  type="button"
                  onClick={() => setExpenseFilter('all')}
                  className={`rounded-full px-2.5 py-1 font-medium transition-colors ${
                    expenseFilter === 'all'
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  All Time
                </button>
                <button
                  type="button"
                  onClick={() => setExpenseFilter('month')}
                  className={`rounded-full px-2.5 py-1 font-medium transition-colors ${
                    expenseFilter === 'month'
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  This Month
                </button>
              </div>
            </div>

            {categoryChartData.length === 0 ? (
              <p className="py-10 text-center text-xs text-muted-foreground">
                Add trip expenses to see your category breakdown.
              </p>
            ) : (
              <div className="grid items-center gap-4 sm:grid-cols-2">
                <div className="relative mx-auto h-44 w-44">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={categoryChartData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={52}
                        outerRadius={76}
                        paddingAngle={3}
                        stroke="none"
                      >
                        {categoryChartData.map((entry, idx) => (
                          <Cell key={idx} fill={entry.color} />
                        ))}
                      </Pie>
                      <RechartsTooltip
                        formatter={(val: number) => formatCurrency(val)}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="text-base font-bold">
                      {formatCurrency(filteredExpenseTotal)}
                    </span>
                    <span className="text-[11px] text-muted-foreground">Total</span>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {categoryChartData.slice(0, 5).map((item) => (
                    <div
                      key={item.name}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="flex min-w-0 items-center gap-2 text-muted-foreground">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: item.color }}
                        />
                        <span className="truncate font-medium text-foreground/90">
                          {item.name}
                        </span>
                      </span>
                      <span className="shrink-0 font-semibold">{item.pct}%</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Your Share & Pending Settlements Sub-cards */}
            <div className="mt-4 grid grid-cols-2 gap-3 border-t border-border/70 pt-4 dark:border-white/[0.08]">
              <div className="flex items-center gap-2.5 rounded-xl border border-border/70 bg-muted/30 p-3 dark:border-white/[0.08] dark:bg-white/[0.03]">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-cyan-500/15 text-cyan-400">
                  <Users className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-[11px] text-muted-foreground">Your Share</p>
                  <p className="truncate text-sm font-bold">{formatCurrency(yourShare)}</p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 rounded-xl border border-border/70 bg-muted/30 p-3 dark:border-white/[0.08] dark:bg-white/[0.03]">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400">
                  <Receipt className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-[11px] text-muted-foreground">
                    Pending Settlements
                  </p>
                  <p className="truncate text-sm font-bold text-amber-500 dark:text-amber-300">
                    {formatCurrency(pendingSettlements)}
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* Upcoming & Recent Activities */}
          <section className="glass-panel rounded-2xl p-5">
            <div className="mb-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-violet-400" />
                <h2 className="text-base font-semibold">Upcoming Activities</h2>
              </div>
              <Link
                href="/notifications"
                className="text-xs font-medium text-primary hover:underline dark:text-sky"
              >
                View all →
              </Link>
            </div>

            {upcomingTrips.length === 0 && activities.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                Recent trip updates, expenses, and upcoming departures will appear here.
              </p>
            ) : (
              <div className="space-y-2.5">
                {upcomingTrips.slice(0, 2).map((trip) => {
                  const startDate = parseISO(trip.start_date);
                  const endDate = parseISO(trip.end_date);
                  const daysLeft = Math.max(0, differenceInCalendarDays(startDate, now));
                  return (
                    <Link
                      key={trip.id}
                      href={`/trips/${trip.id}`}
                      className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-background/50 p-2.5 transition-colors hover:border-primary/40 hover:bg-muted/50 dark:border-white/[0.08] dark:bg-white/[0.03] dark:hover:border-sky/30 dark:hover:bg-white/[0.06]"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={trip.cover_image_url || '/images/default-trip-cover.jpg'}
                          alt={trip.name}
                          className="h-12 w-16 shrink-0 rounded-lg object-cover"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold">{trip.name}</p>
                          <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                            {format(startDate, 'MMM d')} – {format(endDate, 'MMM d, yyyy')}
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-500 ring-1 ring-emerald-400/30 dark:text-emerald-300">
                        {daysLeft === 0 ? 'Today' : `${daysLeft}d left`}
                      </span>
                    </Link>
                  );
                })}

                {activities.slice(0, upcomingTrips.length > 0 ? 2 : 4).map((act) => (
                  <div
                    key={act.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-background/40 px-3 py-2.5 dark:border-white/[0.07] dark:bg-white/[0.02]"
                  >
                    <div className="flex min-w-0 items-start gap-2.5">
                      <div className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-sky" />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold">{act.title}</p>
                        <p className="truncate text-[11px] text-muted-foreground">{act.message}</p>
                      </div>
                    </div>
                    <span className="shrink-0 text-[10px] text-muted-foreground">
                      {formatDistanceToNow(new Date(act.created_at), { addSuffix: true })}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
