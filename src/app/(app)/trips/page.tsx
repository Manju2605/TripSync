'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { format, parseISO } from 'date-fns';
import {
  Compass,
  Plus,
  Copy,
  Users,
  Calendar,
  CalendarDays,
  MapPin,
  Search,
  Loader2,
  Ticket,
  Upload,
  Pencil,
} from 'lucide-react';
import { toast } from 'sonner';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { useAuth } from '@/components/providers';
import { createTripSchema } from '@/lib/validations';
import { formatCurrency, generateJoinCode } from '@/lib/utils';
import { nativeCopy } from '@/lib/native/share';
import type { TripWithMembers } from '@/types/database';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import { EditTripDialog } from '@/components/trips/edit-trip-dialog';
import { TripCalendarDialog } from '@/components/trips/trip-calendar-dialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { z } from 'zod';

type CreateTripValues = z.infer<typeof createTripSchema>;

export default function TripsPage() {
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const [trips, setTrips] = useState<TripWithMembers[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(searchParams.get('create') === '1');
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [editTrip, setEditTrip] = useState<TripWithMembers | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CreateTripValues>({
    resolver: zodResolver(createTripSchema),
    defaultValues: {
      visibility: 'invite_only',
      require_approval: false,
      estimated_budget: 0,
    },
  });

  const loadTrips = useCallback(async () => {
    if (!user || !isSupabaseConfigured()) {
      setLoading(false);
      return;
    }

    const cacheKey = `tripsync_my_trips_${user.id}`;
    let hadCache = false;
    try {
      const cached = localStorage.getItem(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) {
          setTrips(parsed);
          setLoading(false);
          hadCache = true;
        }
      }
    } catch {
      // Ignore cache read error
    }

    if (!hadCache) setLoading(true);
    try {
      const supabase = createClient();
      const { data: memberRows } = await supabase
        .from('trip_members')
        .select('trip_id')
        .eq('user_id', user.id)
        .eq('status', 'active');

      const tripIds = (memberRows || []).map((r) => r.trip_id);
      if (tripIds.length === 0) {
        setTrips([]);
        try {
          localStorage.removeItem(cacheKey);
        } catch {
          // Ignore
        }
        return;
      }

      const { data } = await supabase
        .from('trips')
        .select('*, trip_members(user_id, role, status)')
        .in('id', tripIds)
        .order('start_date', { ascending: false });

      const nextTrips = (data || []) as TripWithMembers[];
      setTrips(nextTrips);
      try {
        localStorage.setItem(cacheKey, JSON.stringify(nextTrips));
      } catch {
        // Ignore cache write error
      }
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadTrips();
  }, [loadTrips]);

  const onCreateTrip = async (values: CreateTripValues) => {
    if (!user) return;
    setSubmitting(true);
    try {
      const supabase = createClient();
      const joinCode = generateJoinCode('TRIP');

      let coverUrl: string | null = null;
      if (coverFile) {
        const ext = coverFile.name.split('.').pop();
        const path = `${user.id}/${Date.now()}.${ext}`;
        const { error: upErr } = await supabase.storage
          .from('trip-covers')
          .upload(path, coverFile, { upsert: true });
        if (!upErr) {
          coverUrl = supabase.storage.from('trip-covers').getPublicUrl(path).data.publicUrl;
        }
      }

      const { data: newTrip, error } = await supabase
        .from('trips')
        .insert({
          ...values,
          cover_image_url: coverUrl,
          join_code: joinCode,
          created_by: user.id,
        })
        .select()
        .single();

      if (error) {
        toast.error(error.message);
        return;
      }

      // Add creator as trip owner
      await supabase.from('trip_members').insert({
        trip_id: newTrip.id,
        user_id: user.id,
        role: 'owner',
        status: 'active',
      });

      toast.success(`Trip "${newTrip.name}" created! Code: ${joinCode}`);
      setCreateOpen(false);
      setCoverFile(null);
      reset();
      loadTrips();
    } finally {
      setSubmitting(false);
    }
  };

  const copyCode = async (e: React.MouseEvent, code: string) => {
    e.preventDefault();
    const ok = await nativeCopy(code);
    if (ok) toast.success(`Copied code ${code}`);
  };

  const filteredTrips = trips.filter(
    (t) =>
      t.name.toLowerCase().includes(search.toLowerCase()) ||
      t.destination.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">My Trips</h1>
          <p className="text-sm text-muted-foreground">
            Create new adventures, invite friends with trip codes, and manage your journeys.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="outline" onClick={() => setCalendarOpen(true)}>
            <CalendarDays className="h-4 w-4" /> Calendar
          </Button>
          <Button variant="outline" asChild>
            <Link href="/trips/join">
              <Ticket className="h-4 w-4" /> Join with Code
            </Link>
          </Button>
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> Create Trip
          </Button>
        </div>
      </div>

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          placeholder="Search trips by name or destination..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9"
        />
      </div>

      {loading ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-64 rounded-xl" />
          ))}
        </div>
      ) : filteredTrips.length === 0 ? (
        <EmptyState
          icon={<Compass className="h-6 w-6" />}
          title="No trips found"
          description="Create your first trip or join an existing trip using an invite code."
          action={
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" /> Create Trip
            </Button>
          }
        />
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filteredTrips.map((trip) => {
            const activeCount = (trip.trip_members || []).filter(
              (m) => m.status === 'active'
            ).length;
            return (
              <Link key={trip.id} href={`/trips/${trip.id}`}>
                <Card className="group h-full overflow-hidden transition-all hover:-translate-y-1 hover:shadow-md">
                  <div className="relative h-36 bg-gradient-to-br from-primary to-sky-700">
                    {trip.cover_image_url && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={trip.cover_image_url}
                        alt={trip.name}
                        className="h-full w-full object-cover"
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
                    {(trip.created_by === user?.id ||
                      (trip.trip_members || []).some(
                        (m) => m.user_id === user?.id && (m.role === 'owner' || m.role === 'admin')
                      )) && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setEditTrip(trip);
                        }}
                        className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-black/50 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm hover:bg-black/70"
                        title="Edit trip name or cover image"
                      >
                        <Pencil className="h-3 w-3" /> Edit
                      </button>
                    )}
                    <button
                      onClick={(e) => copyCode(e, trip.join_code)}
                      className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-black/50 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm hover:bg-black/70"
                      title="Copy invite code"
                    >
                      {trip.join_code} <Copy className="h-3 w-3" />
                    </button>
                    <div className="absolute bottom-3 left-4 right-4 text-white">
                      <h3 className="truncate text-lg font-bold">{trip.name}</h3>
                      <p className="flex items-center gap-1 truncate text-xs text-white/85">
                        <MapPin className="h-3 w-3 shrink-0" />
                        {trip.starting_location} → {trip.destination}
                      </p>
                    </div>
                  </div>
                  <CardContent className="space-y-3 p-4">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5" />
                        {format(parseISO(trip.start_date), 'MMM d')} –{' '}
                        {format(parseISO(trip.end_date), 'MMM d, yyyy')}
                      </span>
                      <Badge variant="outline" className="gap-1">
                        <Users className="h-3 w-3" /> {activeCount}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between border-t pt-2.5 text-xs">
                      <span className="text-muted-foreground">Estimated Budget</span>
                      <span className="font-semibold text-foreground">
                        {formatCurrency(trip.estimated_budget)}
                      </span>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      )}

      {/* Create Trip Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Create a New Trip</DialogTitle>
            <DialogDescription>
              A unique invite code (e.g., TRIP-8X92KL) will be generated automatically.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit(onCreateTrip)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="name">Trip Name</Label>
              <Input id="name" placeholder="Tirupati & Pondicherry Roadtrip" {...register('name')} />
              {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="starting_location">Starting Location</Label>
                <Input
                  id="starting_location"
                  placeholder="Bengaluru"
                  {...register('starting_location')}
                />
                {errors.starting_location && (
                  <p className="text-xs text-destructive">{errors.starting_location.message}</p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="destination">Destination</Label>
                <Input id="destination" placeholder="Tirupati" {...register('destination')} />
                {errors.destination && (
                  <p className="text-xs text-destructive">{errors.destination.message}</p>
                )}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="start_date">Start Date</Label>
                <Input id="start_date" type="date" {...register('start_date')} />
                {errors.start_date && (
                  <p className="text-xs text-destructive">{errors.start_date.message}</p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="end_date">End Date</Label>
                <Input id="end_date" type="date" {...register('end_date')} />
                {errors.end_date && (
                  <p className="text-xs text-destructive">{errors.end_date.message}</p>
                )}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="estimated_budget">Estimated Budget (₹)</Label>
                <Input
                  id="estimated_budget"
                  type="number"
                  step="100"
                  {...register('estimated_budget')}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="visibility">Visibility</Label>
                <select
                  id="visibility"
                  className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  {...register('visibility')}
                >
                  <option value="invite_only">Invite Only (via Code)</option>
                  <option value="private">Private</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="description">Description</Label>
              <Textarea
                id="description"
                placeholder="Notes, travel goals, or packing reminders..."
                {...register('description')}
              />
            </div>

            <div className="flex items-center gap-2">
              <input
                id="require_approval"
                type="checkbox"
                className="h-4 w-4 rounded border-input accent-primary"
                {...register('require_approval')}
              />
              <Label htmlFor="require_approval" className="text-xs font-normal">
                Require owner approval when someone joins using the trip code
              </Label>
            </div>

            <div className="space-y-1.5">
              <Label>Cover Image (optional)</Label>
              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed px-3 py-2.5 text-xs text-muted-foreground hover:bg-muted/50">
                <Upload className="h-4 w-4" />
                <span>{coverFile ? coverFile.name : 'Choose cover image'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => setCoverFile(e.target.files?.[0] ?? null)}
                />
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                Create Trip
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <EditTripDialog
        trip={editTrip}
        open={Boolean(editTrip)}
        onOpenChange={(o) => !o && setEditTrip(null)}
        onUpdated={loadTrips}
      />

      <TripCalendarDialog
        open={calendarOpen}
        onOpenChange={setCalendarOpen}
        trips={trips}
      />
    </div>
  );
}
