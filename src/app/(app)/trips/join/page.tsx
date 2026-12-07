'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { format, parseISO } from 'date-fns';
import { Ticket, Search, Calendar, MapPin, Users, Loader2, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { getInitials } from '@/lib/utils';

interface LookedUpTrip {
  id: string;
  name: string;
  description: string | null;
  starting_location: string;
  destination: string;
  start_date: string;
  end_date: string;
  require_approval: boolean;
  join_code: string;
  owner?: { id: string; full_name: string; avatar_url: string | null };
  trip_members?: Array<{
    id: string;
    user_id: string;
    role: string;
    status: string;
    profile?: { id: string; full_name: string; avatar_url: string | null };
  }>;
}

export default function JoinTripPage() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [searching, setSearching] = useState(false);
  const [joining, setJoining] = useState(false);
  const [trip, setTrip] = useState<LookedUpTrip | null>(null);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    setSearching(true);
    setTrip(null);
    try {
      const res = await fetch(`/api/trips/lookup?code=${encodeURIComponent(code.trim())}`);
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Trip not found.');
        return;
      }
      setTrip(data.trip);
    } catch {
      toast.error('Failed to look up trip code.');
    } finally {
      setSearching(false);
    }
  };

  const handleJoin = async () => {
    if (!trip) return;
    setJoining(true);
    try {
      const res = await fetch('/api/trips/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tripId: trip.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Could not join trip.');
        return;
      }
      toast.success(data.message);
      if (data.status === 'active') {
        router.push(`/trips/${trip.id}`);
      }
    } finally {
      setJoining(false);
    }
  };

  const activeMembers = (trip?.trip_members || []).filter((m) => m.status === 'active');

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Join a Trip</h1>
        <p className="text-sm text-muted-foreground">
          Enter a unique TripSync code (for example, <code>TRIP-8X92KL</code>) shared by your friend.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Ticket className="h-5 w-5 text-sky" /> Enter Trip Code
          </CardTitle>
          <CardDescription>
            Preview trip details, the trip organizer, and current members before joining.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleLookup} className="flex gap-2.5">
            <Input
              placeholder="TRIP-XXXXXX"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              className="font-mono uppercase tracking-wider"
            />
            <Button type="submit" disabled={searching || !code.trim()}>
              {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              Find Trip
            </Button>
          </form>
        </CardContent>
      </Card>

      {trip && (
        <Card className="border-sky/40 shadow-md">
          <CardHeader>
            <div className="flex items-start justify-between gap-4">
              <div>
                <Badge variant="secondary" className="mb-2 font-mono">
                  {trip.join_code}
                </Badge>
                <CardTitle className="text-xl">{trip.name}</CardTitle>
                <CardDescription className="mt-1 flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5" />
                  {trip.starting_location} → {trip.destination}
                </CardDescription>
              </div>
              <Badge variant={trip.require_approval ? 'warning' : 'accent'}>
                {trip.require_approval ? 'Approval Required' : 'Instant Join'}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-5">
            {trip.description && (
              <p className="text-sm text-muted-foreground">{trip.description}</p>
            )}

            <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <Calendar className="h-4 w-4" />
                {format(parseISO(trip.start_date), 'MMM d, yyyy')} –{' '}
                {format(parseISO(trip.end_date), 'MMM d, yyyy')}
              </span>
              <span className="flex items-center gap-1.5">
                <Users className="h-4 w-4" />
                {activeMembers.length} active members
              </span>
            </div>

            {trip.owner && (
              <div className="rounded-xl border bg-muted/40 p-3">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Trip Organizer
                </p>
                <div className="flex items-center gap-2.5">
                  <Avatar className="h-8 w-8">
                    <AvatarImage src={trip.owner.avatar_url ?? undefined} />
                    <AvatarFallback>{getInitials(trip.owner.full_name)}</AvatarFallback>
                  </Avatar>
                  <span className="text-sm font-medium">{trip.owner.full_name}</span>
                </div>
              </div>
            )}

            <div>
              <p className="mb-2 text-xs font-semibold text-muted-foreground">
                Existing Members ({activeMembers.length})
              </p>
              <div className="flex flex-wrap gap-2">
                {activeMembers.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center gap-2 rounded-full border bg-background px-2.5 py-1 text-xs"
                  >
                    <Avatar className="h-5 w-5">
                      <AvatarImage src={m.profile?.avatar_url ?? undefined} />
                      <AvatarFallback>{getInitials(m.profile?.full_name)}</AvatarFallback>
                    </Avatar>
                    <span>{m.profile?.full_name || 'Member'}</span>
                  </div>
                ))}
              </div>
            </div>

            <Button onClick={handleJoin} disabled={joining} className="w-full" size="lg">
              {joining ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              {trip.require_approval ? 'Request to Join Trip' : 'Join Trip Now'}
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
