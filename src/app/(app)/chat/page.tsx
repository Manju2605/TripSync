'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { MessageCircle } from 'lucide-react';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { useAuth } from '@/components/providers';
import type { TripWithMembers } from '@/types/database';
import { TripGroupChat } from '@/components/dashboard/trip-group-chat';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';

export default function GroupChatPage() {
  const { user } = useAuth();
  const [trips, setTrips] = useState<TripWithMembers[]>([]);
  const [loading, setLoading] = useState(true);

  const loadTrips = useCallback(async () => {
    if (!user || !isSupabaseConfigured()) {
      setLoading(false);
      return;
    }

    // Instant hydration from localStorage so Group Chat opens immediately
    const cacheKey = `tripsync_trips_cache_${user.id}`;
    try {
      const cached = localStorage.getItem(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setTrips(parsed);
          setLoading(false);
        }
      }
    } catch {
      // Ignore cache read errors
    }

    try {
      const supabase = createClient();
      const { data } = await supabase
        .from('trip_members')
        .select('trip:trips(*)')
        .eq('user_id', user.id)
        .eq('status', 'active');

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const list = ((data || []) as any[])
        .map((r) => r.trip)
        .filter(Boolean) as TripWithMembers[];

      setTrips(list);
      try {
        localStorage.setItem(cacheKey, JSON.stringify(list));
      } catch {
        // Ignore cache write errors
      }
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadTrips();
  }, [loadTrips]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Group Chat</h1>
        <p className="text-sm text-muted-foreground">
          Coordinate with your trip crew, share sudden plans, and vote on polls anytime.
        </p>
      </div>

      {loading && trips.length === 0 ? (
        <div className="rounded-2xl border bg-card p-5 space-y-4">
          <div className="flex items-center justify-between border-b pb-4">
            <Skeleton className="h-9 w-48 rounded-lg" />
            <Skeleton className="h-8 w-24 rounded-lg" />
          </div>
          <div className="space-y-4 py-4">
            <div className="flex items-start gap-3">
              <Skeleton className="h-9 w-9 rounded-full shrink-0" />
              <div className="space-y-2">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-12 w-64 rounded-2xl" />
              </div>
            </div>
            <div className="flex items-start justify-end gap-3">
              <div className="space-y-2">
                <Skeleton className="h-12 w-56 rounded-2xl" />
              </div>
              <Skeleton className="h-9 w-9 rounded-full shrink-0" />
            </div>
            <div className="flex items-start gap-3">
              <Skeleton className="h-9 w-9 rounded-full shrink-0" />
              <div className="space-y-2">
                <Skeleton className="h-3 w-28" />
                <Skeleton className="h-14 w-72 rounded-2xl" />
              </div>
            </div>
          </div>
          <div className="flex gap-2 border-t pt-4">
            <Skeleton className="h-10 flex-1 rounded-xl" />
            <Skeleton className="h-10 w-20 rounded-xl" />
          </div>
        </div>
      ) : trips.length === 0 ? (
        <EmptyState
          icon={<MessageCircle className="h-6 w-6" />}
          title="No trips yet"
          description="Create or join a trip to start chatting with your travel group."
        />
      ) : (
        <TripGroupChat trips={trips} fullHeight />
      )}
    </div>
  );
}
