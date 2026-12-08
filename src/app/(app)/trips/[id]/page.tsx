'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { format, isBefore, parseISO } from 'date-fns';
import {
  Copy,
  MapPin,
  Calendar,
  Wallet,
  FolderLock,
  CalendarDays,
  Sparkles,
  Music,
  Trash2,
  UserCheck,
  UserX,
  Shield,
  ArrowLeft,
  CheckCircle2,
  Globe2,
  Pencil,
} from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/components/providers';
import { computeTripBalancesAndSettlements } from '@/lib/settlement';
import { formatCurrency, getInitials } from '@/lib/utils';
import type { Expense, SettlementPayment, Trip, TripMember, TripRole } from '@/types/database';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EditTripDialog } from '@/components/trips/edit-trip-dialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export default function TripDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const tripId = params.id;

  const [trip, setTrip] = useState<Trip | null>(null);
  const [members, setMembers] = useState<TripMember[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [payments, setPayments] = useState<SettlementPayment[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleteTripOpen, setDeleteTripOpen] = useState(false);
  const [editTripOpen, setEditTripOpen] = useState(false);
  const [wrapOpen, setWrapOpen] = useState(false);
  const [wrapping, setWrapping] = useState(false);
  const [memberToRemove, setMemberToRemove] = useState<TripMember | null>(null);

  const loadTripDetails = useCallback(async () => {
    if (!tripId) return;
    setLoading(true);
    try {
      const supabase = createClient();
      const [{ data: tripData }, { data: memData }, { data: expData }, { data: payData }] =
        await Promise.all([
          supabase.from('trips').select('*').eq('id', tripId).single(),
          supabase
            .from('trip_members')
            .select('*, profile:profiles(*)')
            .eq('trip_id', tripId)
            .order('joined_at', { ascending: true }),
          supabase.from('expenses').select('*, splits:expense_splits(*)').eq('trip_id', tripId),
          supabase.from('settlement_payments').select('*').eq('trip_id', tripId),
        ]);

      if (tripData) setTrip(tripData as Trip);
      if (memData) setMembers(memData as TripMember[]);
      if (expData) setExpenses(expData as Expense[]);
      if (payData) setPayments(payData as SettlementPayment[]);
    } finally {
      setLoading(false);
    }
  }, [tripId]);

  useEffect(() => {
    loadTripDetails();
  }, [loadTripDetails]);

  const myMembership = members.find((m) => m.user_id === user?.id);
  const isOwner = trip?.created_by === user?.id || myMembership?.role === 'owner';
  const isAdmin = isOwner || myMembership?.role === 'admin';

  const activeMembers = members.filter((m) => m.status === 'active');
  const pendingMembers = members.filter((m) => m.status === 'pending');

  const { totalExpenditure, balances } = computeTripBalancesAndSettlements(
    activeMembers,
    expenses,
    payments
  );

  const handleApproveReject = async (memberId: string, action: 'active' | 'removed') => {
    const supabase = createClient();
    const { error } = await supabase
      .from('trip_members')
      .update({ status: action })
      .eq('id', memberId);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(action === 'active' ? 'Member approved!' : 'Request declined.');
    loadTripDetails();
  };

  const handleRoleChange = async (memberId: string, role: TripRole) => {
    const supabase = createClient();
    const { error } = await supabase.from('trip_members').update({ role }).eq('id', memberId);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success('Role updated.');
    loadTripDetails();
  };

  const handleRemoveMember = async () => {
    if (!memberToRemove) return;
    const supabase = createClient();
    const { error } = await supabase.from('trip_members').delete().eq('id', memberToRemove.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success('Member removed from trip.');
    setMemberToRemove(null);
    loadTripDetails();
  };

  const handleDeleteTrip = async () => {
    if (!trip) return;
    const supabase = createClient();
    const { error } = await supabase.from('trips').delete().eq('id', trip.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success('Trip deleted.');
    router.push('/trips');
  };

  const handleCompleteTrip = async () => {
    if (!trip) return;
    setWrapping(true);
    try {
      const supabase = createClient();
      const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
      const payload: { end_date: string; start_date?: string } = { end_date: yesterday };
      if (trip.start_date > yesterday) {
        payload.start_date = yesterday;
      }
      const { error } = await supabase.from('trips').update(payload).eq('id', trip.id);
      if (error) {
        toast.error(error.message);
        return;
      }
      toast.success('Trip wrapped and marked as completed!');
      setWrapOpen(false);
      loadTripDetails();
    } finally {
      setWrapping(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-48 w-full rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }

  if (!trip) {
    return (
      <div className="py-16 text-center">
        <p className="text-muted-foreground">Trip not found or you do not have access.</p>
        <Button variant="outline" className="mt-4" asChild>
          <Link href="/trips">Back to My Trips</Link>
        </Button>
      </div>
    );
  }

  const isCompleted = isBefore(parseISO(trip.end_date), new Date());
  const budgetPct =
    trip.estimated_budget > 0 ? Math.round((totalExpenditure / trip.estimated_budget) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Button variant="ghost" size="sm" asChild>
          <Link href="/trips">
            <ArrowLeft className="h-4 w-4" /> All Trips
          </Link>
        </Button>
        {isCompleted && (
          <Badge variant="accent" className="gap-1">
            <CheckCircle2 className="h-3.5 w-3.5" /> Trip Completed
          </Badge>
        )}
      </div>

      {/* Trip Hero Card */}
      <Card className="overflow-hidden">
        <div className="relative h-48 bg-gradient-to-r from-primary via-primary/90 to-sky-700 p-6 text-white sm:p-8">
          {trip.cover_image_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={trip.cover_image_url}
              alt={trip.name}
              className="absolute inset-0 h-full w-full object-cover"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/40 to-black/20" />
          <div className="relative flex h-full flex-col justify-between">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge variant="secondary" className="bg-white/20 text-white backdrop-blur-sm">
                {trip.visibility === 'invite_only' ? 'Invite Only' : 'Private'}
              </Badge>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(trip.join_code);
                  toast.success(`Copied invite code ${trip.join_code}`);
                }}
                className="inline-flex items-center gap-2 rounded-full bg-white/20 px-3.5 py-1.5 text-xs font-semibold text-white backdrop-blur-sm hover:bg-white/30"
              >
                Code: <span className="font-mono">{trip.join_code}</span>
                <Copy className="h-3.5 w-3.5" />
              </button>
            </div>
            <div>
              <h1 className="text-2xl font-bold sm:text-3xl">{trip.name}</h1>
              <div className="mt-1.5 flex flex-wrap items-center gap-4 text-xs text-white/85 sm:text-sm">
                <span className="flex items-center gap-1.5">
                  <MapPin className="h-4 w-4" />
                  {trip.starting_location} → {trip.destination}
                </span>
                <span className="flex items-center gap-1.5">
                  <Calendar className="h-4 w-4" />
                  {format(parseISO(trip.start_date), 'MMM d')} –{' '}
                  {format(parseISO(trip.end_date), 'MMM d, yyyy')}
                </span>
              </div>
            </div>
          </div>
        </div>

        <CardContent className="space-y-5 p-6">
          {trip.description && <p className="text-sm text-muted-foreground">{trip.description}</p>}

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium text-muted-foreground">Budget Utilization</span>
              <span className="font-semibold">
                {formatCurrency(totalExpenditure)} / {formatCurrency(trip.estimated_budget)} (
                {budgetPct}%)
              </span>
            </div>
            <Progress value={budgetPct} />
          </div>

          {/* Module Quick Links */}
          <div className="flex flex-wrap gap-2.5 pt-2">
            <Button variant="outline" size="sm" asChild>
              <Link href={`/expenses?tripId=${trip.id}`}>
                <Wallet className="h-4 w-4 text-emerald" /> Expenses
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href={`/itinerary?tripId=${trip.id}`}>
                <CalendarDays className="h-4 w-4 text-amber-500" /> Itinerary
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href={`/explore?tripId=${trip.id}`}>
                <Sparkles className="h-4 w-4 text-purple-500" /> Explore
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href={`/map?tripId=${trip.id}`}>
                <MapPin className="h-4 w-4 text-sky" /> Live Map
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href={`/vault?tripId=${trip.id}`}>
                <FolderLock className="h-4 w-4 text-primary" /> Vault
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href={`/watch-party?tripId=${trip.id}`}>
                <Music className="h-4 w-4 text-rose-500" /> Watch Party
              </Link>
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="border-cyan-500/40 bg-cyan-500/10 text-cyan-600 hover:bg-cyan-500/20 dark:text-cyan-300"
              asChild
            >
              <Link href={`/trips/${trip.id}/multiverse`}>
                <Globe2 className="h-4 w-4" /> Multiverse 3D (Beta version)
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Pending Join Requests (Admin/Owner Only) */}
      {isAdmin && pendingMembers.length > 0 && (
        <Card className="border-amber-500/40">
          <CardHeader>
            <CardTitle className="text-base">
              Pending Join Requests ({pendingMembers.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {pendingMembers.map((pm) => (
              <div
                key={pm.id}
                className="flex items-center justify-between rounded-xl border p-3"
              >
                <div className="flex items-center gap-3">
                  <Avatar className="h-9 w-9">
                    <AvatarImage src={pm.profile?.avatar_url ?? undefined} />
                    <AvatarFallback>{getInitials(pm.profile?.full_name)}</AvatarFallback>
                  </Avatar>
                  <div>
                    <p className="text-sm font-semibold">{pm.profile?.full_name}</p>
                    <p className="text-xs text-muted-foreground">{pm.profile?.email}</p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="accent"
                    onClick={() => handleApproveReject(pm.id, 'active')}
                  >
                    <UserCheck className="h-4 w-4" /> Approve
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleApproveReject(pm.id, 'removed')}
                  >
                    <UserX className="h-4 w-4" /> Reject
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Trip Members Table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Trip Members ({activeMembers.length})</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="pb-3 pr-4">Member</th>
                  <th className="pb-3 pr-4">Role</th>
                  <th className="pb-3 pr-4">Joined</th>
                  <th className="pb-3 pr-4">Paid</th>
                  <th className="pb-3 pr-4">Net Balance</th>
                  {isAdmin && <th className="pb-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y">
                {activeMembers.map((member) => {
                  const bal = balances.find((b) => b.userId === member.user_id);
                  const net = bal?.netBalance ?? 0;

                  return (
                    <tr key={member.id} className="hover:bg-muted/30">
                      <td className="py-3.5 pr-4">
                        <div className="flex items-center gap-3">
                          <Avatar className="h-9 w-9">
                            <AvatarImage src={member.profile?.avatar_url ?? undefined} />
                            <AvatarFallback>{getInitials(member.profile?.full_name)}</AvatarFallback>
                          </Avatar>
                          <div>
                            <p className="font-medium">{member.profile?.full_name || 'Member'}</p>
                            <p className="text-xs text-muted-foreground">{member.profile?.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 pr-4">
                        {isOwner && member.user_id !== trip.created_by ? (
                          <select
                            value={member.role}
                            onChange={(e) =>
                              handleRoleChange(member.id, e.target.value as TripRole)
                            }
                            className="rounded-md border bg-background px-2 py-1 text-xs capitalize"
                          >
                            <option value="admin">Admin</option>
                            <option value="member">Member</option>
                          </select>
                        ) : (
                          <Badge variant={member.role === 'owner' ? 'default' : 'outline'}>
                            <Shield className="mr-1 h-3 w-3" />
                            {member.role}
                          </Badge>
                        )}
                      </td>
                      <td className="py-3.5 pr-4 text-xs text-muted-foreground">
                        {format(parseISO(member.joined_at), 'MMM d, yyyy')}
                      </td>
                      <td className="py-3.5 pr-4 font-medium">
                        {formatCurrency(bal?.totalPaid ?? 0)}
                      </td>
                      <td className="py-3.5 pr-4">
                        {Math.abs(net) < 0.01 ? (
                          <Badge variant="outline">Settled</Badge>
                        ) : net > 0 ? (
                          <Badge variant="accent">Receives {formatCurrency(net)}</Badge>
                        ) : (
                          <Badge variant="destructive">Owes {formatCurrency(Math.abs(net))}</Badge>
                        )}
                      </td>
                      {isAdmin && (
                        <td className="py-3.5 text-right">
                          {member.user_id !== trip.created_by && member.user_id !== user?.id && (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-destructive hover:text-destructive"
                              onClick={() => setMemberToRemove(member)}
                            >
                              Remove
                            </Button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Bottom-Left Trip Actions (Edit Trip, Trip Wrap & Delete Trip) */}
      {(isAdmin || isOwner) && (
        <div className="flex flex-wrap items-center justify-start gap-3 pt-2">
          {isAdmin && (
            <Button variant="outline" size="sm" onClick={() => setEditTripOpen(true)}>
              <Pencil className="h-4 w-4" /> Edit Trip
            </Button>
          )}
          {isAdmin && (
            <Button
              variant={isCompleted ? 'outline' : 'accent'}
              size="sm"
              onClick={() => setWrapOpen(true)}
            >
              <CheckCircle2 className="h-4 w-4" />
              {isCompleted ? 'View Trip Wrap' : 'Trip Wrap / Complete Trip'}
            </Button>
          )}
          {isOwner && (
            <Button variant="destructive" size="sm" onClick={() => setDeleteTripOpen(true)}>
              <Trash2 className="h-4 w-4" /> Delete Trip
            </Button>
          )}
        </div>
      )}

      {/* Trip Wrap Summary Dialog */}
      <Dialog open={wrapOpen} onOpenChange={setWrapOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-accent" />
              Trip Wrap — {trip.name}
            </DialogTitle>
            <DialogDescription>
              Summary of your trip from {trip.starting_location} to {trip.destination}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 rounded-xl border bg-muted/40 p-4 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Total Members</span>
              <span className="font-semibold">{activeMembers.length}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Total Expenditure</span>
              <span className="font-semibold">{formatCurrency(totalExpenditure)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Avg. Per Person</span>
              <span className="font-semibold">
                {formatCurrency(
                  activeMembers.length > 0 ? totalExpenditure / activeMembers.length : 0
                )}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Budget Utilization</span>
              <span className="font-semibold">{budgetPct}%</span>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setWrapOpen(false)}>
              Close
            </Button>
            {!isCompleted && (
              <Button variant="accent" onClick={handleCompleteTrip} disabled={wrapping}>
                {wrapping ? 'Wrapping...' : 'Mark Trip Completed'}
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteTripOpen}
        onOpenChange={setDeleteTripOpen}
        title="Delete Trip?"
        description="This permanently deletes the trip, all expenses, documents, and itineraries. This action cannot be undone."
        confirmLabel="Delete Trip"
        onConfirm={handleDeleteTrip}
      />

      <ConfirmDialog
        open={Boolean(memberToRemove)}
        onOpenChange={(open) => !open && setMemberToRemove(null)}
        title="Remove Member?"
        description={`Remove ${memberToRemove?.profile?.full_name || 'this member'} from the trip?`}
        confirmLabel="Remove"
        onConfirm={handleRemoveMember}
      />

      <EditTripDialog
        trip={trip}
        open={editTripOpen}
        onOpenChange={setEditTripOpen}
        onUpdated={loadTripDetails}
      />
    </div>
  );
}
