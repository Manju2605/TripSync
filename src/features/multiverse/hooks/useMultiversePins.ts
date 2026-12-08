'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import type {
  MultiverseActiveMember,
  MultiversePin,
  MultiversePinDraft,
  MultiversePinPersistenceMode,
} from '@/features/multiverse/types';
import {
  canDeletePin,
  isMissingMultiverseTableError,
  normalizePinDraft,
} from '@/features/multiverse/utils/pins';

interface UseMultiversePinsOptions {
  tripId: string;
  userId: string | undefined;
  userName: string;
  activeMembers: MultiverseActiveMember[];
  enabled: boolean;
  onPinActivity?: (text: string, color: string) => void;
}

/**
 * Manages shared Multiverse destination pins with PostgreSQL persistence (`multiverse_pins`),
 * real-time synchronization (`postgres_changes` + Broadcast), and graceful session fallback
 * if the experimental table migration has not been applied yet.
 */
export function useMultiversePins({
  tripId,
  userId,
  userName,
  activeMembers,
  enabled,
  onPinActivity,
}: UseMultiversePinsOptions) {
  const [pins, setPins] = useState<MultiversePin[]>([]);
  const [persistenceMode, setPersistenceMode] =
    useState<MultiversePinPersistenceMode>('checking');
  const [loadingPins, setLoadingPins] = useState(true);
  const [mutating, setMutating] = useState(false);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const channelRef = useRef<any>(null);
  const onPinActivityRef = useRef(onPinActivity);
  onPinActivityRef.current = onPinActivity;

  const memberNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of activeMembers) {
      const name = m.profile?.full_name?.trim();
      if (name) map.set(m.user_id, name);
    }
    return map;
  }, [activeMembers]);

  const enrichPin = useCallback(
    (raw: Omit<MultiversePin, 'creatorName'> & { creatorName?: string }): MultiversePin => ({
      ...raw,
      creatorName:
        raw.creatorName ||
        memberNameMap.get(raw.created_by) ||
        (raw.created_by === userId ? userName : 'Trip Member'),
    }),
    [memberNameMap, userId, userName]
  );

  // Load initial persisted pins (and detect if migration is applied)
  useEffect(() => {
    let cancelled = false;

    const loadPins = async () => {
      if (!enabled || !tripId || !userId || !isSupabaseConfigured()) {
        setPersistenceMode('realtime-session');
        setLoadingPins(false);
        return;
      }

      setLoadingPins(true);
      try {
        const supabase = createClient();
        const { data, error } = await supabase
          .from('multiverse_pins')
          .select('*')
          .eq('trip_id', tripId)
          .order('created_at', { ascending: false });

        if (cancelled) return;

        if (error) {
          if (isMissingMultiverseTableError(error)) {
            setPersistenceMode('realtime-session');
          } else {
            setPersistenceMode('postgres');
          }
          return;
        }

        setPersistenceMode('postgres');
        const hydrated = ((data || []) as MultiversePin[]).map((p) => enrichPin(p));
        setPins(hydrated);
      } catch {
        if (!cancelled) {
          setPersistenceMode('realtime-session');
        }
      } finally {
        if (!cancelled) setLoadingPins(false);
      }
    };

    loadPins();
    return () => {
      cancelled = true;
    };
  }, [enabled, tripId, userId, enrichPin]);

  // Realtime subscription (Postgres changes + low-latency Broadcast fallback)
  useEffect(() => {
    if (!enabled || !tripId || !userId || !isSupabaseConfigured()) return;

    const supabase = createClient();
    const channel = supabase.channel(`multiverse:pins:${tripId}`, {
      config: { broadcast: { self: false } },
    });
    channelRef.current = channel;

    channel
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'multiverse_pins',
          filter: `trip_id=eq.${tripId}`,
        },
        (payload) => {
          const row = payload.new as MultiversePin | undefined;
          if (!row?.id) return;
          const hydrated = enrichPin(row);
          setPins((prev) => {
            if (prev.some((p) => p.id === hydrated.id)) return prev;
            onPinActivityRef.current?.(
              `${hydrated.creatorName} dropped "${hydrated.title}"`,
              hydrated.color
            );
            return [hydrated, ...prev];
          });
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'multiverse_pins',
          filter: `trip_id=eq.${tripId}`,
        },
        (payload) => {
          const oldRow = payload.old as { id?: string } | undefined;
          if (!oldRow?.id) return;
          setPins((prev) => prev.filter((p) => p.id !== oldRow.id));
        }
      )
      .on('broadcast', { event: 'pin-upsert' }, ({ payload }) => {
        const incoming = payload as MultiversePin | undefined;
        if (!incoming?.id || incoming.trip_id !== tripId) return;
        const hydrated = enrichPin(incoming);
        setPins((prev) => {
          if (prev.some((p) => p.id === hydrated.id)) return prev;
          onPinActivityRef.current?.(
            `${hydrated.creatorName} dropped "${hydrated.title}"`,
            hydrated.color
          );
          return [hydrated, ...prev];
        });
      })
      .on('broadcast', { event: 'pin-delete' }, ({ payload }) => {
        const pinId = (payload as { id?: string } | undefined)?.id;
        if (!pinId) return;
        setPins((prev) => prev.filter((p) => p.id !== pinId));
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
      channelRef.current = null;
    };
  }, [enabled, tripId, userId, enrichPin]);

  const createPin = useCallback(
    async (
      draft: MultiversePinDraft
    ): Promise<{ ok: true; pin: MultiversePin } | { ok: false; error: string }> => {
      if (!userId) {
        return { ok: false, error: 'Sign in as an active trip member to place shared pins.' };
      }

      const normalized = normalizePinDraft(draft);
      if (!normalized.ok) {
        return { ok: false, error: normalized.error };
      }

      setMutating(true);
      try {
        if (persistenceMode === 'postgres' && isSupabaseConfigured()) {
          const supabase = createClient();
          const { data, error } = await supabase
            .from('multiverse_pins')
            .insert({
              trip_id: tripId,
              created_by: userId,
              ...normalized.value,
            })
            .select('*')
            .single();

          if (!error && data) {
            const hydrated = enrichPin(data as MultiversePin);
            setPins((prev) =>
              prev.some((p) => p.id === hydrated.id) ? prev : [hydrated, ...prev]
            );
            channelRef.current?.send({
              type: 'broadcast',
              event: 'pin-upsert',
              payload: hydrated,
            });
            onPinActivityRef.current?.(`You dropped "${hydrated.title}"`, hydrated.color);
            return { ok: true, pin: hydrated };
          }

          if (error && !isMissingMultiverseTableError(error)) {
            return { ok: false, error: error.message || 'Unable to save pin.' };
          }

          setPersistenceMode('realtime-session');
        }

        // Fallback when experimental DB table is not migrated yet: broadcast in-session
        const localPin: MultiversePin = enrichPin({
          id:
            typeof crypto !== 'undefined' && crypto.randomUUID
              ? crypto.randomUUID()
              : `pin-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          trip_id: tripId,
          created_by: userId,
          ...normalized.value,
          created_at: new Date().toISOString(),
        });

        setPins((prev) => [localPin, ...prev]);
        channelRef.current?.send({
          type: 'broadcast',
          event: 'pin-upsert',
          payload: localPin,
        });
        onPinActivityRef.current?.(`You dropped "${localPin.title}"`, localPin.color);
        return { ok: true, pin: localPin };
      } finally {
        setMutating(false);
      }
    },
    [userId, persistenceMode, tripId, enrichPin]
  );

  const removePin = useCallback(
    async (pin: MultiversePin): Promise<{ ok: true } | { ok: false; error: string }> => {
      if (!canDeletePin(pin, userId, activeMembers)) {
        return {
          ok: false,
          error: 'Only the pin creator or a trip admin can remove this pin.',
        };
      }

      setMutating(true);
      try {
        if (persistenceMode === 'postgres' && isSupabaseConfigured()) {
          const supabase = createClient();
          const { error } = await supabase
            .from('multiverse_pins')
            .delete()
            .eq('id', pin.id)
            .eq('trip_id', tripId);

          if (error && !isMissingMultiverseTableError(error)) {
            return { ok: false, error: error.message || 'Failed to delete pin.' };
          }
        }

        setPins((prev) => prev.filter((p) => p.id !== pin.id));
        channelRef.current?.send({
          type: 'broadcast',
          event: 'pin-delete',
          payload: { id: pin.id },
        });
        onPinActivityRef.current?.(`Removed pin "${pin.title}"`, pin.color);
        return { ok: true };
      } finally {
        setMutating(false);
      }
    },
    [userId, activeMembers, persistenceMode, tripId]
  );

  return {
    pins,
    persistenceMode,
    loadingPins,
    mutating,
    createPin,
    removePin,
  };
}
