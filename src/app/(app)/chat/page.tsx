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
    setLoading(true);
    try {
      const supabase = createClient();
      const { data: memRows } = await supabase
        .from('trip_members')
        .select('trip_id')
        .eq('user_id', user.id)
        .eq('status', 'active');

      const ids = (memRows || []).map((r) => r.trip_id);
      if (ids.length === 0) {
        setTrips([]);
        return;
      }

      const { data } = await supabase
        .from('trips')
        .select('*')
        .in('id', ids)
        .order('start_date', { ascending: false });

      setTrips((data || []) as TripWithMembers[]);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadTrips();
  }, [loadTrips]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Group Chat</h1>
        <p className="text-sm text-muted-foreground">
          Coordinate with your trip crew, share sudden plans, and view full message history anytime.
        </p>
      </div>

      {loading ? (
        <Skeleton className="h-[520px] w-full rounded-2xl" />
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
