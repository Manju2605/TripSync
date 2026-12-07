'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { format, isAfter, isBefore, parseISO } from 'date-fns';
import {
  Compass,
  Plus,
  Ticket,
  Wallet,
  Sparkles,
  FolderLock,
  Music,
  ArrowUpRight,
  ArrowDownLeft,
  Calendar,
  Users,
  Activity,
  PieChart as PieChartIcon,
} from 'lucide-react';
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
import { formatCurrency } from '@/lib/utils';
import type {
  Expense,
  ExpenseCategory,
  SettlementPayment,
  TripWithMembers,
  AppNotification,
} from '@/types/database';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';

export default function DashboardPage() {
  const { user, profile } = useAuth();
  const [trips, setTrips] = useState<TripWithMembers[]>([]);
  const [totalExpenditure, setTotalExpenditure] = useState(0);
  const [amountOwed, setAmountOwed] = useState(0);
  const [amountToReceive, setAmountToReceive] = useState(0);
  const [categoryChartData, setCategoryChartData] = useState<
    Array<{ name: string; value: number; color: string }>
  >([]);
  const [activities, setActivities] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);

  const loadDashboard = useCallback(async () => {
    if (!user || !isSupabaseConfigured()) {
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();

      // Fetch active trip memberships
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
              .select('*, trip_members(user_id, role, status, profile:profiles(id, full_name, avatar_url))')
              .in('id', tripIds)
              .order('start_date', { ascending: true }),
            supabase
              .from('expenses')
              .select('*, splits:expense_splits(*)')
              .in('trip_id', tripIds),
            supabase.from('settlement_payments').select('*').in('trip_id', tripIds),
          ]);

        const allExpenses = (expensesData || []) as Expense[];
        const allPayments = (paymentsData || []) as SettlementPayment[];

        let userOweTotal = 0;
        let userReceiveTotal = 0;
        let grandTotal = 0;

        const enrichedTrips = ((tripsData || []) as TripWithMembers[]).map((t) => {
          const tripExp = allExpenses.filter((e) => e.trip_id === t.id);
          const tripPay = allPayments.filter((p) => p.trip_id === t.id);
          const activeMembers = (t.trip_members || []).filter((m) => m.status === 'active');

          const { totalExpenditure: tripTotal, balances } = computeTripBalancesAndSettlements(
            activeMembers,
            tripExp,
            tripPay
          );

          grandTotal += tripTotal;
          const myBal = balances.find((b) => b.userId === user.id);
          if (myBal) {
            if (myBal.netBalance < -0.01) userOweTotal += Math.abs(myBal.netBalance);
            if (myBal.netBalance > 0.01) userReceiveTotal += myBal.netBalance;
          }

          return {
            ...t,
            member_count: activeMembers.length,
            total_spent: tripTotal,
          };
        });

        const catMap = new Map<string, number>();
        for (const exp of allExpenses) {
          catMap.set(exp.category, (catMap.get(exp.category) || 0) + Number(exp.amount));
        }
        setCategoryChartData(
          Array.from(catMap.entries()).map(([name, value]) => ({
            name,
            value: Math.round(value * 100) / 100,
            color: CATEGORY_COLORS[name as ExpenseCategory] || '#64748B',
          }))
        );

        setTrips(enrichedTrips);
        setTotalExpenditure(grandTotal);
        setAmountOwed(userOweTotal);
        setAmountToReceive(userReceiveTotal);
      } else {
        setTrips([]);
        setCategoryChartData([]);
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

  const now = new Date();
  const upcomingTrips = trips.filter((t) => !isBefore(parseISO(t.end_date), now));
  const completedTrips = trips.filter((t) => isBefore(parseISO(t.end_date), now));
  const firstName = profile?.full_name?.split(' ')[0] || 'Traveler';

  const quickActions = [
    { label: 'Create Trip', href: '/trips?create=1', icon: Plus, color: 'bg-primary text-primary-foreground' },
    { label: 'Join Trip', href: '/trips/join', icon: Ticket, color: 'bg-sky/15 text-sky-700 dark:text-sky' },
    { label: 'Add Expense', href: '/expenses?add=1', icon: Wallet, color: 'bg-emerald/15 text-emerald-700 dark:text-emerald' },
    { label: 'Explore Places', href: '/explore', icon: Sparkles, color: 'bg-amber-500/15 text-amber-700 dark:text-amber-300' },
    { label: 'Travel Vault', href: '/vault', icon: FolderLock, color: 'bg-purple-500/15 text-purple-700 dark:text-purple-300' },
    { label: 'Watch Party', href: '/watch-party', icon: Music, color: 'bg-rose-500/15 text-rose-700 dark:text-rose-300' },
  ];

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl bg-gradient-to-r from-primary via-primary/95 to-sky-900 p-6 text-white shadow-md sm:flex-row sm:items-center sm:p-7">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-sky-300">
            TripSync Command Center
          </p>
          <h1 className="mt-1 text-2xl font-bold sm:text-3xl">
            Hey, {firstName}! Ready for your next adventure?
          </h1>
          <p className="mt-1.5 text-sm text-sky-100/80">
            Track shared expenses, collaborate on itineraries, and stay connected with your crew.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Button variant="secondary" asChild>
            <Link href="/trips?create=1">
              <Plus className="h-4 w-4" /> New Trip
            </Link>
          </Button>
          <Button
            variant="outline"
            className="border-white/25 bg-white/10 text-white hover:bg-white/20"
            asChild
          >
            <Link href="/trips/join">Join with Code</Link>
          </Button>
        </div>
      </div>

      {/* KPI Metrics */}
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <Card>
            <CardContent className="p-5">
              <p className="text-xs font-medium text-muted-foreground">Total Trips</p>
              <p className="mt-2 text-2xl font-bold">{trips.length}</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-5">
              <p className="text-xs font-medium text-muted-foreground">Upcoming Trips</p>
              <p className="mt-2 text-2xl font-bold text-sky-600 dark:text-sky">
                {upcomingTrips.length}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-5">
              <p className="text-xs font-medium text-muted-foreground">Completed Trips</p>
              <p className="mt-2 text-2xl font-bold">{completedTrips.length}</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-5">
              <p className="text-xs font-medium text-muted-foreground">Total Expenditure</p>
              <p className="mt-2 text-2xl font-bold">{formatCurrency(totalExpenditure)}</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-muted-foreground">You Owe</p>
                <ArrowUpRight className="h-4 w-4 text-destructive" />
              </div>
              <p className="mt-2 text-2xl font-bold text-destructive">
                {formatCurrency(amountOwed)}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-muted-foreground">Owed to You</p>
                <ArrowDownLeft className="h-4 w-4 text-accent" />
              </div>
              <p className="mt-2 text-2xl font-bold text-accent">
                {formatCurrency(amountToReceive)}
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Quick Actions */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Quick Actions
        </h2>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {quickActions.map((action) => {
            const Icon = action.icon;
            return (
              <Link
                key={action.label}
                href={action.href}
                className="flex flex-col items-center justify-center gap-2.5 rounded-xl border bg-card p-4 text-center shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md"
              >
                <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${action.color}`}>
                  <Icon className="h-5 w-5" />
                </div>
                <span className="text-xs font-semibold">{action.label}</span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Main Two-Column Section: Upcoming Trips & Recent Activity */}
      <div className="grid items-start gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">Upcoming &amp; Active Trips</h2>
            <Link
              href="/trips"
              className="text-xs font-medium text-primary hover:underline dark:text-sky"
            >
              View all trips →
            </Link>
          </div>

          {loading ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Skeleton className="h-56 rounded-xl" />
              <Skeleton className="h-56 rounded-xl" />
            </div>
          ) : upcomingTrips.length === 0 ? (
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
            <div className="grid gap-4 sm:grid-cols-2">
              {upcomingTrips.slice(0, 4).map((trip) => {
                const budgetPct =
                  trip.estimated_budget > 0
                    ? Math.round(((trip.total_spent || 0) / trip.estimated_budget) * 100)
                    : 0;
                const isOngoing =
                  !isAfter(parseISO(trip.start_date), now) &&
                  !isBefore(parseISO(trip.end_date), now);

                return (
                  <Link key={trip.id} href={`/trips/${trip.id}`}>
                    <Card className="group h-full overflow-hidden transition-all hover:-translate-y-0.5 hover:shadow-md">
                      <div className="relative h-32 w-full bg-gradient-to-br from-primary/90 to-sky-600">
                        {trip.cover_image_url && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={trip.cover_image_url}
                            alt={trip.name}
                            className="h-full w-full object-cover"
                          />
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
                        <div className="absolute right-3 top-3">
                          <Badge variant={isOngoing ? 'accent' : 'secondary'}>
                            {isOngoing ? 'Ongoing' : 'Upcoming'}
                          </Badge>
                        </div>
                        <div className="absolute bottom-3 left-4 right-4 text-white">
                          <h3 className="truncate font-bold">{trip.name}</h3>
                          <p className="truncate text-xs text-white/80">{trip.destination}</p>
                        </div>
                      </div>
                      <CardContent className="space-y-3 p-4">
                        <div className="flex items-center justify-between text-xs text-muted-foreground">
                          <span className="flex items-center gap-1">
                            <Calendar className="h-3.5 w-3.5" />
                            {format(parseISO(trip.start_date), 'MMM d')} –{' '}
                            {format(parseISO(trip.end_date), 'MMM d, yyyy')}
                          </span>
                          <span className="flex items-center gap-1">
                            <Users className="h-3.5 w-3.5" />
                            {trip.member_count || 1}
                          </span>
                        </div>
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-muted-foreground">Budget used</span>
                            <span className="font-semibold">
                              {formatCurrency(trip.total_spent || 0)} /{' '}
                              {formatCurrency(trip.estimated_budget)}
                            </span>
                          </div>
                          <Progress value={budgetPct} />
                        </div>
                      </CardContent>
                    </Card>
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        {/* Overall Trip Expenses Pie Chart & Recent Activities */}
        <div className="space-y-4">
          <Card className="h-fit">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <PieChartIcon className="h-4 w-4 text-emerald" />
                Overall Trip Expenses
              </CardTitle>
            </CardHeader>
            <CardContent>
              {categoryChartData.length === 0 ? (
                <p className="py-10 text-center text-xs text-muted-foreground">
                  Add trip expenses to see your category breakdown.
                </p>
              ) : (
                <div className="space-y-3">
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={categoryChartData}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={45}
                          outerRadius={80}
                          paddingAngle={3}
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
                  </div>
                  <div className="grid grid-cols-2 gap-2 border-t pt-3">
                    {categoryChartData.map((item) => (
                      <div key={item.name} className="flex items-center justify-between gap-1.5 text-xs">
                        <span className="flex items-center gap-1.5 truncate text-muted-foreground">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: item.color }}
                          />
                          <span className="truncate">{item.name}</span>
                        </span>
                        <span className="font-semibold">{formatCurrency(item.value)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="h-fit">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Activity className="h-4 w-4 text-sky" />
                Recent Activities
              </CardTitle>
            </CardHeader>
            <CardContent>
              {activities.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  Recent trip updates, expenses, and uploads will appear here.
                </p>
              ) : (
                <div className="space-y-3.5">
                  {activities.map((act) => (
                    <div key={act.id} className="flex items-start gap-3 border-b pb-3 last:border-0 last:pb-0">
                      <div className="mt-1 h-2 w-2 shrink-0 rounded-full bg-accent" />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold">{act.title}</p>
                        <p className="text-xs text-muted-foreground line-clamp-2">{act.message}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
