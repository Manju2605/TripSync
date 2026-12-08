'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import type {
  MultiverseActiveMember,
  MultiverseConnectionStatus,
  MultiverseFeedEvent,
  MultiversePeer,
} from '@/features/multiverse/types';

const AVATAR_PALETTE = [
  '#22d3ee',
  '#34d399',
  '#a78bfa',
  '#fbbf24',
  '#fb7185',
  '#38bdf8',
  '#2dd4bf',
  '#f472b6',
];

export function getMemberColor(userId: string): string {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = (hash * 31 + userId.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

interface UseMultiverseMultiplayerOptions {
  tripId: string;
  userId: string | undefined;
  userName: string;
  avatarUrl?: string | null;
  activeMembers: MultiverseActiveMember[];
  initialLat: number;
  initialLng: number;
  initialDestinationName?: string | null;
  enabled: boolean;
}

const THROTTLE_MS = 250;

/**
 * Manages ephemeral multiplayer avatar presence & throttled movement broadcasts
 * over Supabase Realtime without writing movement frames to PostgreSQL.
 */
export function useMultiverseMultiplayer({
  tripId,
  userId,
  userName,
  avatarUrl,
  activeMembers,
  initialLat,
  initialLng,
  initialDestinationName,
  enabled,
}: UseMultiverseMultiplayerOptions) {
  const [status, setStatus] = useState<MultiverseConnectionStatus>('connecting');
  const [peersMap, setPeersMap] = useState<Record<string, MultiversePeer>>({});
  const [feed, setFeed] = useState<MultiverseFeedEvent[]>([]);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const channelRef = useRef<any>(null);
  const lastSentAtRef = useRef(0);
  const lastCoordsRef = useRef({
    lat: initialLat,
    lng: initialLng,
    focusedDestinationName: initialDestinationName ?? null,
  });
  const trailingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const allowedMemberIds = useMemo(
    () => new Set(activeMembers.map((m) => m.user_id)),
    [activeMembers]
  );

  const selfColor = useMemo(
    () => getMemberColor(userId || 'guest'),
    [userId]
  );

  const pushFeedEvent = useCallback((text: string, color: string) => {
    setFeed((prev) =>
      [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          text,
          color,
          timestamp: Date.now(),
        },
        ...prev,
      ].slice(0, 6)
    );
  }, []);

  useEffect(() => {
    if (!enabled || !tripId || !userId || !isSupabaseConfigured()) {
      setStatus('disconnected');
      return;
    }

    if (allowedMemberIds.size > 0 && !allowedMemberIds.has(userId)) {
      setStatus('disconnected');
      return;
    }

    setStatus('connecting');
    const supabase = createClient();
    const channel = supabase.channel(`multiverse:room:${tripId}`, {
      config: {
        presence: { key: userId },
        broadcast: { self: false },
      },
    });
    channelRef.current = channel;

    const syncFromPresenceState = () => {
      const state = channel.presenceState() as Record<
        string,
        Array<{
          userId?: string;
          name?: string;
          avatarUrl?: string | null;
          color?: string;
          lat?: number;
          lng?: number;
          focusedDestinationName?: string | null;
        }>
      >;

      setPeersMap((prev) => {
        const next: Record<string, MultiversePeer> = {};
        for (const [key, presences] of Object.entries(state)) {
          const entry = presences?.[0];
          const uid = entry?.userId || key;
          if (uid === userId) continue;
          if (allowedMemberIds.size > 0 && !allowedMemberIds.has(uid)) continue;
          const existing = prev[uid];
          next[uid] = {
            userId: uid,
            name: entry?.name || existing?.name || 'Traveler',
            avatarUrl: entry?.avatarUrl ?? existing?.avatarUrl ?? null,
            color: entry?.color || existing?.color || getMemberColor(uid),
            lat: existing?.lat ?? entry?.lat ?? initialLat,
            lng: existing?.lng ?? entry?.lng ?? initialLng,
            focusedDestinationName:
              existing?.focusedDestinationName ?? entry?.focusedDestinationName ?? null,
            lastSeenAt: Date.now(),
          };
        }
        return next;
      });
    };

    channel
      .on('presence', { event: 'sync' }, syncFromPresenceState)
      .on('presence', { event: 'join' }, ({ key, newPresences }) => {
        const p = newPresences?.[0] as { userId?: string; name?: string; color?: string } | undefined;
        const joinedId = p?.userId || key;
        if (!joinedId || joinedId === userId) return;
        if (allowedMemberIds.size > 0 && !allowedMemberIds.has(joinedId)) return;
        pushFeedEvent(
          `${p?.name || 'A member'} entered the Multiverse`,
          p?.color || getMemberColor(joinedId)
        );
      })
      .on('presence', { event: 'leave' }, ({ key, leftPresences }) => {
        const p = leftPresences?.[0] as { userId?: string; name?: string; color?: string } | undefined;
        const leftId = p?.userId || key;
        if (!leftId || leftId === userId) return;
        pushFeedEvent(
          `${p?.name || 'A member'} left the Multiverse`,
          p?.color || getMemberColor(leftId)
        );
      })
      .on('broadcast', { event: 'avatar-move' }, ({ payload }) => {
        if (!payload || typeof payload.userId !== 'string') return;
        const peerId = payload.userId as string;
        if (peerId === userId) return;
        if (allowedMemberIds.size > 0 && !allowedMemberIds.has(peerId)) return;

        const lat = Number(payload.lat);
        const lng = Number(payload.lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

        setPeersMap((prev) => {
          const existing = prev[peerId];
          return {
            ...prev,
            [peerId]: {
              userId: peerId,
              name:
                typeof payload.name === 'string' && payload.name
                  ? payload.name
                  : existing?.name || 'Traveler',
              avatarUrl: existing?.avatarUrl ?? null,
              color:
                typeof payload.color === 'string' && payload.color
                  ? payload.color
                  : existing?.color || getMemberColor(peerId),
              lat,
              lng,
              focusedDestinationName:
                typeof payload.focusedDestinationName === 'string'
                  ? payload.focusedDestinationName
                  : null,
              lastSeenAt: Date.now(),
            },
          };
        });
      })
      .subscribe(async (subStatus) => {
        if (subStatus === 'SUBSCRIBED') {
          setStatus('connected');
          await channel.track({
            userId,
            name: userName,
            avatarUrl: avatarUrl || null,
            color: selfColor,
            lat: lastCoordsRef.current.lat,
            lng: lastCoordsRef.current.lng,
            focusedDestinationName: lastCoordsRef.current.focusedDestinationName,
          });
        } else if (subStatus === 'TIMED_OUT' || subStatus === 'CHANNEL_ERROR') {
          setStatus('reconnecting');
        } else if (subStatus === 'CLOSED') {
          setStatus('disconnected');
        }
      });

    return () => {
      if (trailingTimerRef.current) clearTimeout(trailingTimerRef.current);
      try {
        channel.untrack();
      } catch {
        // Ignore untrack errors
      }
      supabase.removeChannel(channel);
      channelRef.current = null;
      setPeersMap({});
      setStatus('disconnected');
    };
  }, [
    enabled,
    tripId,
    userId,
    userName,
    avatarUrl,
    selfColor,
    allowedMemberIds,
    initialLat,
    initialLng,
    pushFeedEvent,
  ]);

  const sendBroadcastNow = useCallback(
    (lat: number, lng: number, focusedDestinationName?: string | null) => {
      const channel = channelRef.current;
      if (!channel || !userId) return;
      lastSentAtRef.current = Date.now();
      channel.send({
        type: 'broadcast',
        event: 'avatar-move',
        payload: {
          userId,
          name: userName,
          color: selfColor,
          lat,
          lng,
          focusedDestinationName: focusedDestinationName ?? null,
        },
      });
    },
    [userId, userName, selfColor]
  );

  const publishMove = useCallback(
    (lat: number, lng: number, focusedDestinationName?: string | null) => {
      const prev = lastCoordsRef.current;
      const movedEnough =
        Math.abs(lat - prev.lat) > 0.4 ||
        Math.abs(lng - prev.lng) > 0.4 ||
        (focusedDestinationName ?? null) !== prev.focusedDestinationName;

      if (!movedEnough) return;

      lastCoordsRef.current = {
        lat,
        lng,
        focusedDestinationName: focusedDestinationName ?? null,
      };

      const elapsed = Date.now() - lastSentAtRef.current;
      if (elapsed >= THROTTLE_MS) {
        if (trailingTimerRef.current) {
          clearTimeout(trailingTimerRef.current);
          trailingTimerRef.current = null;
        }
        sendBroadcastNow(lat, lng, focusedDestinationName);
      } else {
        if (trailingTimerRef.current) clearTimeout(trailingTimerRef.current);
        trailingTimerRef.current = setTimeout(() => {
          sendBroadcastNow(
            lastCoordsRef.current.lat,
            lastCoordsRef.current.lng,
            lastCoordsRef.current.focusedDestinationName
          );
          trailingTimerRef.current = null;
        }, THROTTLE_MS - elapsed);
      }
    },
    [sendBroadcastNow]
  );

  const remotePeers = useMemo(() => Object.values(peersMap), [peersMap]);

  const selfPeer: MultiversePeer | null = useMemo(() => {
    if (!userId) return null;
    return {
      userId,
      name: userName,
      avatarUrl: avatarUrl || null,
      color: selfColor,
      lat: lastCoordsRef.current.lat,
      lng: lastCoordsRef.current.lng,
      focusedDestinationName: lastCoordsRef.current.focusedDestinationName,
      lastSeenAt: Date.now(),
      isSelf: true,
    };
  }, [userId, userName, avatarUrl, selfColor]);

  return {
    status,
    remotePeers,
    selfPeer,
    feed,
    publishMove,
    pushFeedEvent,
  };
}
