'use client';

import React, { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, Globe2, ShieldAlert } from 'lucide-react';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { useAuth } from '@/components/providers';
import { buildMultiverseDestinations } from '@/features/multiverse/data/destinations';
import type { MultiverseActiveMember, MultiverseBuildResult } from '@/features/multiverse/types';
import type { ItineraryItem, PlaceSuggestion, Trip } from '@/types/database';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

const MultiverseWorkspace = dynamic(
  () =>
    import('@/features/multiverse/components/MultiverseWorkspace').then(
      (mod) => mod.MultiverseWorkspace
    ),
  {
    ssr: false,
    loading: () => (
      <div className="space-y-4">
        <Skeleton className="h-16 w-full rounded-2xl" />
        <Skeleton className="h-[520px] w-full rounded-2xl" />
      </div>
    ),
  }
);

export default function TripMultiversePage() {
  const params = useParams<{ id: string }>();
  const { user, loading: authLoading } = useAuth();
  const tripId = params.id;

  const [loading, setLoading] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const [activeMembers, setActiveMembers] = useState<MultiverseActiveMember[]>([]);
  const [multiverseData, setMultiverseData] = useState<MultiverseBuildResult | null>(null);

  const loadTripContext = useCallback(async () => {
    if (authLoading) return;
    if (!user || !tripId || !isSupabaseConfigured()) {
      setAuthorized(false);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const [{ data: tripData }, { data: memData }, { data: itinData }, { data: placesData }] =
        await Promise.all([
          supabase.from('trips').select('*').eq('id', tripId).maybeSingle(),
          supabase
            .from('trip_members')
            .select('user_id, role, status, profile:profiles(id, full_name, avatar_url)')
            .eq('trip_id', tripId)
            .eq('status', 'active'),
          supabase
            .from('itinerary_items')
            .select('*')
            .eq('trip_id', tripId)
            .order('day_number', { ascending: true })
            .order('sort_order', { ascending: true }),
          supabase
            .from('place_suggestions')
            .select('*')
            .eq('trip_id', tripId)
            .in('status', ['approved', 'saved', 'pending'])
            .order('created_at', { ascending: false }),
        ]);

      const fetchedMembers = (memData || []) as unknown as MultiverseActiveMember[];
      const isActiveMember = fetchedMembers.some((m) => m.user_id === user.id);

      if (!tripData || !isActiveMember) {
        setAuthorized(false);
        setMultiverseData(null);
        return;
      }

      const built = buildMultiverseDestinations(
        tripData as Trip,
        (itinData || []) as ItineraryItem[],
        (placesData || []) as PlaceSuggestion[]
      );
      setAuthorized(true);
      setActiveMembers(fetchedMembers);
      setMultiverseData(built);
    } finally {
      setLoading(false);
    }
  }, [authLoading, tripId, user]);

  useEffect(() => {
    loadTripContext();
  }, [loadTripContext]);

  if (loading || authLoading) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Globe2 className="h-4 w-4 animate-spin text-cyan-400" />
          <span>Loading TripSync Multiverse...</span>
        </div>
        <Skeleton className="h-[560px] w-full rounded-2xl" />
      </div>
    );
  }

  if (!authorized || !multiverseData) {
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h1 className="text-lg font-bold">Multiverse Access Restricted</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          This trip was not found or you are not an active member of it.
        </p>
        <Button variant="outline" className="mt-5" asChild>
          <Link href="/trips">
            <ArrowLeft className="h-4 w-4" /> Back to My Trips
          </Link>
        </Button>
      </div>
    );
  }

  return <MultiverseWorkspace data={multiverseData} activeMembers={activeMembers} />;
}
