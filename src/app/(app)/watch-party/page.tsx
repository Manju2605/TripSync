'use client';

import React, { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Music,
  Plus,
  Play,
  Pause,
  SkipForward,
  Trash2,
  Send,
  Copy,
  Users,
  Search,
  LogOut,
  XCircle,
  Loader2,
  Link2,
  ExternalLink,
  Disc3,
  MonitorUp,
  MonitorOff,
  RotateCcw,
  RefreshCw,
} from 'lucide-react';
import { toast } from 'sonner';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { useAuth } from '@/components/providers';
import { sendNotifications } from '@/lib/notifications';
import { generateJoinCode, getInitials, parseMediaSource } from '@/lib/utils';
import { useScreenShare } from '@/components/watch-party/use-screen-share';
import { ScreenShareStage } from '@/components/watch-party/screen-share-stage';
import type {
  MusicQueueItem,
  MusicRoom,
  MusicRoomMember,
  RoomMessage,
  Trip,
} from '@/types/database';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';

declare global {
  interface Window {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    onSpotifyIframeApiReady?: (IFrameAPI: any) => void;
  }
}

function getSpotifyUri(embedSrc: string): string | null {
  const match = embedSrc.match(
    /open\.spotify\.com\/embed\/(track|album|playlist|episode|show)\/([a-zA-Z0-9]+)/i
  );
  return match ? `spotify:${match[1].toLowerCase()}:${match[2]}` : null;
}

interface YouTubeSearchResult {
  videoId: string;
  title: string;
  channelTitle: string;
  thumbnailUrl: string;
}

export default function WatchPartyPage() {
  const { user, profile } = useAuth();
  const searchParams = useSearchParams();
  const initialTripId = searchParams.get('tripId') || '';

  const [trips, setTrips] = useState<Trip[]>([]);
  const [selectedTripId, setSelectedTripId] = useState(initialTripId);
  const [activeRooms, setActiveRooms] = useState<MusicRoom[]>([]);
  const [currentRoom, setCurrentRoom] = useState<MusicRoom | null>(null);
  const [roomMembers, setRoomMembers] = useState<MusicRoomMember[]>([]);
  const [queue, setQueue] = useState<MusicQueueItem[]>([]);
  const [messages, setMessages] = useState<RoomMessage[]>([]);

  // Room Create / Join
  const [newRoomName, setNewRoomName] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [creating, setCreating] = useState(false);

  // Add Song / Search
  const [mediaUrlInput, setMediaUrlInput] = useState('');
  const [customTitleInput, setCustomTitleInput] = useState('');
  const [ytSearchQuery, setYtSearchQuery] = useState('');
  const [ytResults, setYtResults] = useState<YouTubeSearchResult[]>([]);
  const [searchingYt, setSearchingYt] = useState(false);
  const [chatInput, setChatInput] = useState('');

  // Players
  const ytWrapperRef = useRef<HTMLDivElement | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const playerRef = useRef<any>(null);
  const spotifyWrapperRef = useRef<HTMLDivElement | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const spotifyApiRef = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const spotifyControllerRef = useRef<any>(null);
  const spotifyPosRef = useRef(0);
  const spotifyUriRef = useRef<string | null>(null);
  const spotifyPausedRef = useRef(true);
  const htmlMediaRef = useRef<HTMLVideoElement | HTMLAudioElement | null>(null);
  const currentRoomRef = useRef<MusicRoom | null>(null);
  const [ytReady, setYtReady] = useState(false);
  const [spotifyReady, setSpotifyReady] = useState(false);
  const [embedSyncKey, setEmbedSyncKey] = useState(0);
  const [localOutOfSync, setLocalOutOfSync] = useState(false);
  const [syncingMedia, setSyncingMedia] = useState(false);

  const {
    isPresenting,
    presenterId,
    presenterName,
    localStream,
    remoteStream,
    fallbackFrameUrl,
    startScreenShare,
    stopScreenShare,
    resyncScreenShare,
  } = useScreenShare({
    roomId: currentRoom?.id,
    userId: user?.id,
    userName: profile?.full_name || 'Host',
  });

  useEffect(() => {
    currentRoomRef.current = currentRoom;
  }, [currentRoom]);

  // Load official YouTube IFrame API (with polling fallback if script already exists)
  useEffect(() => {
    if (window.YT?.Player) {
      setYtReady(true);
      return;
    }
    const existingScript = document.querySelector(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    if (!existingScript) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      document.head.appendChild(tag);
    }
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevReady?.();
      setYtReady(true);
    };
    const poll = window.setInterval(() => {
      if (window.YT?.Player) {
        setYtReady(true);
        window.clearInterval(poll);
      }
    }, 250);
    return () => window.clearInterval(poll);
  }, []);

  // Load official Spotify Embed IFrame API
  useEffect(() => {
    if (spotifyApiRef.current) {
      setSpotifyReady(true);
      return;
    }
    const existingScript = document.querySelector(
      'script[src="https://open.spotify.com/embed/iframe-api/v1"]'
    );
    if (!existingScript) {
      const tag = document.createElement('script');
      tag.src = 'https://open.spotify.com/embed/iframe-api/v1';
      tag.async = true;
      document.head.appendChild(tag);
    }
    const prevSpotifyReady = window.onSpotifyIframeApiReady;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    window.onSpotifyIframeApiReady = (IFrameAPI: any) => {
      prevSpotifyReady?.(IFrameAPI);
      spotifyApiRef.current = IFrameAPI;
      setSpotifyReady(true);
    };
  }, []);

  const [ytEmbedError, setYtEmbedError] = useState<string | null>(null);
  const isApplyingRemoteSyncRef = useRef(false);

  const parsedCurrentMedia = useMemo(() => {
    if (!currentRoom?.current_video_id) return null;
    return parseMediaSource(currentRoom.current_video_id);
  }, [currentRoom?.current_video_id]);

  const spotifyUri = useMemo(() => {
    if (parsedCurrentMedia?.type !== 'embed' || parsedCurrentMedia.providerLabel !== 'Spotify') {
      return null;
    }
    return getSpotifyUri(parsedCurrentMedia.src);
  }, [parsedCurrentMedia]);

  const loadTripsAndRooms = useCallback(async () => {
    if (!user || !isSupabaseConfigured()) return;
    const supabase = createClient();

    const { data: memRows } = await supabase
      .from('trip_members')
      .select('trip_id')
      .eq('user_id', user.id)
      .eq('status', 'active');

    const ids = (memRows || []).map((r) => r.trip_id);
    if (ids.length > 0) {
      const { data: tripsData } = await supabase.from('trips').select('*').in('id', ids);
      if (tripsData) setTrips(tripsData as Trip[]);
    }

    const { data: roomsData } = await supabase
      .from('music_rooms')
      .select('*, host:profiles!music_rooms_host_id_fkey(*)')
      .eq('is_active', true)
      .order('created_at', { ascending: false });
    if (roomsData) {
      setActiveRooms(roomsData as MusicRoom[]);
      // Auto-rejoin & refresh if user was already in an active room and navigated back
      const { data: myRoomMem } = await supabase
        .from('music_room_members')
        .select('room_id')
        .eq('user_id', user.id)
        .limit(1)
        .maybeSingle();
      if (myRoomMem?.room_id && roomsData.some((r) => r.id === myRoomMem.room_id)) {
        loadRoomState(myRoomMem.room_id);
      }
    }
  }, [user]);

  const loadRoomState = useCallback(async (roomId: string) => {
    const supabase = createClient();
    const [{ data: roomData }, { data: memData }, { data: qData }, { data: msgData }] =
      await Promise.all([
        supabase
          .from('music_rooms')
          .select('*, host:profiles!music_rooms_host_id_fkey(*)')
          .eq('id', roomId)
          .single(),
        supabase
          .from('music_room_members')
          .select('*, profile:profiles(*)')
          .eq('room_id', roomId),
        supabase
          .from('music_queue')
          .select('*, adder:profiles!music_queue_added_by_fkey(*)')
          .eq('room_id', roomId)
          .eq('is_played', false)
          .order('position', { ascending: true }),
        supabase
          .from('room_messages')
          .select('*, profile:profiles(*)')
          .eq('room_id', roomId)
          .order('created_at', { ascending: true })
          .limit(50),
      ]);

    if (roomData) {
      const r = roomData as MusicRoom;
      if (!r.is_active) {
        setCurrentRoom(null);
        toast.info('This Watch Party room was closed by the host.');
        return;
      }
      setCurrentRoom(r);
    }
    if (memData) setRoomMembers(memData as MusicRoomMember[]);
    if (qData) setQueue(qData as MusicQueueItem[]);
    if (msgData) setMessages(msgData as RoomMessage[]);
  }, []);

  useEffect(() => {
    loadTripsAndRooms();
  }, [loadTripsAndRooms]);

  // Subscribe to Realtime updates for current room
  useEffect(() => {
    if (!currentRoom?.id || !isSupabaseConfigured()) return;
    const roomId = currentRoom.id;
    const supabase = createClient();

    const channel = supabase
      .channel(`watch-party:${roomId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'music_rooms', filter: `id=eq.${roomId}` },
        () => loadRoomState(roomId)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'music_queue', filter: `room_id=eq.${roomId}` },
        () => loadRoomState(roomId)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'music_room_members', filter: `room_id=eq.${roomId}` },
        () => loadRoomState(roomId)
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'room_messages', filter: `room_id=eq.${roomId}` },
        () => loadRoomState(roomId)
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [currentRoom?.id, loadRoomState]);

  // Destroy YouTube player cleanly on unmount
  useEffect(() => {
    return () => {
      try {
        playerRef.current?.destroy?.();
      } catch {
        // Ignore teardown errors
      }
      playerRef.current = null;
    };
  }, []);

  const computeExpectedPosition = useCallback((room: MusicRoom) => {
    const updatedMs = room.playback_updated_at
      ? new Date(room.playback_updated_at).getTime()
      : Date.now();
    return room.playback_status === 'playing'
      ? (room.playback_position || 0) + Math.max(0, (Date.now() - updatedMs) / 1000)
      : room.playback_position || 0;
  }, []);

  const applyLocalSync = useCallback(
    (room: MusicRoom, seekThreshold = 1.8) => {
      const media = room.current_video_id ? parseMediaSource(room.current_video_id) : null;
      if (!media) return 0;
      const expectedPos = computeExpectedPosition(room);

      if (media.type === 'youtube') {
        const player = playerRef.current;
        if (player) {
          try {
            isApplyingRemoteSyncRef.current = true;
            window.setTimeout(() => {
              isApplyingRemoteSyncRef.current = false;
            }, 800);
            if (typeof player.getCurrentTime === 'function') {
              const currentPos = player.getCurrentTime();
              if (Math.abs(currentPos - expectedPos) > seekThreshold) {
                player.seekTo?.(expectedPos, true);
              }
            }
            if (room.playback_status === 'playing') {
              player.playVideo?.();
            } else {
              player.pauseVideo?.();
            }
            setLocalOutOfSync(false);
          } catch {
            // Ignore transient YT player state errors
          }
        }
        return expectedPos;
      }

      const mediaEl = htmlMediaRef.current;
      if (mediaEl && (media.type === 'audio' || media.type === 'video')) {
        if (Math.abs((mediaEl.currentTime || 0) - expectedPos) > seekThreshold) {
          mediaEl.currentTime = Math.max(0, expectedPos);
        }
        if (room.playback_status === 'playing') {
          mediaEl.play().catch(() => {});
        } else {
          mediaEl.pause();
        }
        setLocalOutOfSync(false);
        return expectedPos;
      }

      if (media.type === 'embed' && media.providerLabel === 'Spotify') {
        const spController = spotifyControllerRef.current;
        if (spController) {
          try {
            isApplyingRemoteSyncRef.current = true;
            window.setTimeout(() => {
              isApplyingRemoteSyncRef.current = false;
            }, 900);
            if (Math.abs(spotifyPosRef.current - expectedPos) > seekThreshold) {
              spController.seek?.(Math.max(0, Math.floor(expectedPos)));
            }
            if (room.playback_status === 'playing') {
              if (spotifyPausedRef.current) {
                spController.play?.();
              }
            } else if (!spotifyPausedRef.current) {
              spController.pause?.();
            }
            setLocalOutOfSync(false);
          } catch {
            // Ignore transient Spotify embed controller errors
          }
        }
        return expectedPos;
      }

      if (media.type === 'embed') {
        setEmbedSyncKey((k) => k + 1);
        setLocalOutOfSync(false);
      }
      return expectedPos;
    },
    [computeExpectedPosition]
  );

  // Sync YouTube Player OR HTML5 Audio/Video Player with room state
  useEffect(() => {
    if (!currentRoom || !parsedCurrentMedia) return;

    const expectedPos = computeExpectedPosition(currentRoom);

    if (parsedCurrentMedia.type !== 'youtube') {
      if (playerRef.current) {
        try {
          playerRef.current.destroy?.();
        } catch {
          // Ignore teardown errors
        }
        playerRef.current = null;
      }
      if (ytWrapperRef.current) {
        ytWrapperRef.current.innerHTML = '';
      }

      applyLocalSync(currentRoom, 1.8);
      return;
    }

    if (!ytReady || !ytWrapperRef.current || !window.YT?.Player) return;

    const videoId = parsedCurrentMedia.src;
    if (!playerRef.current) {
      setYtEmbedError(null);
      ytWrapperRef.current.innerHTML = '';
      const mountNode = document.createElement('div');
      mountNode.style.width = '100%';
      mountNode.style.height = '100%';
      ytWrapperRef.current.appendChild(mountNode);

      playerRef.current = new window.YT.Player(mountNode, {
        height: '100%',
        width: '100%',
        videoId,
        playerVars: {
          autoplay: currentRoom.playback_status === 'playing' ? 1 : 0,
          playsinline: 1,
          enablejsapi: 1,
          modestbranding: 1,
          rel: 0,
          origin: typeof window !== 'undefined' ? window.location.origin : undefined,
        },
        events: {
          onReady: (event: { target?: { getIframe?: () => HTMLIFrameElement } }) => {
            try {
              const iframe = event?.target?.getIframe?.();
              if (iframe) {
                iframe.style.position = 'absolute';
                iframe.style.inset = '0';
                iframe.style.width = '100%';
                iframe.style.height = '100%';
                iframe.style.border = '0';
                iframe.style.display = 'block';
                iframe.setAttribute(
                  'allow',
                  'autoplay; encrypted-media; picture-in-picture; fullscreen'
                );
              }
              const latest = currentRoomRef.current || currentRoom;
              const targetPos = computeExpectedPosition(latest);
              if (targetPos > 1) playerRef.current?.seekTo?.(targetPos, true);
              if (latest.playback_status === 'playing') {
                isApplyingRemoteSyncRef.current = true;
                window.setTimeout(() => {
                  isApplyingRemoteSyncRef.current = false;
                }, 800);
                playerRef.current?.playVideo?.();
              }
              setLocalOutOfSync(false);
            } catch {
              // Ignore player readiness race
            }
          },
          onError: (event: { data: number }) => {
            if (event?.data === 101 || event?.data === 150) {
              setYtEmbedError(
                'This YouTube video has embedding disabled by its owner. Try another video or open directly on YouTube.'
              );
            } else {
              setYtEmbedError('Could not load this YouTube video in the embedded player.');
            }
          },
          onStateChange: (event: { data: number }) => {
            // YT.PlayerState: 1 = PLAYING, 2 = PAUSED
            const latest = currentRoomRef.current;
            if (!latest) return;
            if (event.data === 1) {
              setLocalOutOfSync(false);
              if (!isApplyingRemoteSyncRef.current && latest.playback_status !== 'playing') {
                void handleSyncPlayback('playing');
              }
            } else if (event.data === 2) {
              if (!isApplyingRemoteSyncRef.current && latest.playback_status === 'playing') {
                void handleSyncPlayback('paused');
              } else if (latest.playback_status === 'playing') {
                setLocalOutOfSync(true);
              }
            }
          },
        },
      });
      return;
    }

    try {
      const player = playerRef.current;
      if (typeof player.getVideoData === 'function') {
        const loadedId = player.getVideoData()?.video_id;
        if (loadedId && loadedId !== videoId) {
          player.loadVideoById?.(videoId, expectedPos);
        }
      }
      applyLocalSync(currentRoom, 1.8);
    } catch {
      // Ignore transient YT player state errors
    }
  }, [
    ytReady,
    parsedCurrentMedia,
    currentRoom,
    currentRoom?.playback_status,
    currentRoom?.playback_position,
    currentRoom?.playback_updated_at,
    computeExpectedPosition,
    applyLocalSync,
  ]);

  // Sync Spotify Embed IFrame API player with room state
  useEffect(() => {
    if (!currentRoom || !spotifyUri) {
      if (spotifyControllerRef.current) {
        try {
          spotifyControllerRef.current.destroy?.();
        } catch {
          // Ignore teardown errors
        }
        spotifyControllerRef.current = null;
      }
      spotifyUriRef.current = null;
      spotifyPosRef.current = 0;
      spotifyPausedRef.current = true;
      if (spotifyWrapperRef.current) {
        spotifyWrapperRef.current.innerHTML = '';
      }
      return;
    }

    if (!spotifyReady || !spotifyApiRef.current || !spotifyWrapperRef.current) return;

    if (!spotifyControllerRef.current) {
      spotifyWrapperRef.current.innerHTML = '';
      const mountNode = document.createElement('div');
      mountNode.style.width = '100%';
      mountNode.style.height = '100%';
      spotifyWrapperRef.current.appendChild(mountNode);
      spotifyUriRef.current = spotifyUri;

      spotifyApiRef.current.createController(
        mountNode,
        { uri: spotifyUri, width: '100%', height: '100%' },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (controller: any) => {
          spotifyControllerRef.current = controller;
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          controller.addListener?.('playback_update', (e: any) => {
            const data = e?.data;
            if (!data) return;
            const posSec = (data.position || 0) / 1000;
            spotifyPosRef.current = posSec;
            const isPaused = Boolean(data.isPaused);
            const prevPaused = spotifyPausedRef.current;
            spotifyPausedRef.current = isPaused;

            const latest = currentRoomRef.current;
            if (!latest || isApplyingRemoteSyncRef.current) return;

            if (!isPaused && (prevPaused || latest.playback_status !== 'playing')) {
              setLocalOutOfSync(false);
              if (latest.playback_status !== 'playing') {
                void handleSyncPlayback('playing', posSec);
              }
            } else if (isPaused && !prevPaused && latest.playback_status === 'playing') {
              void handleSyncPlayback('paused', posSec);
            }
          });

          const latest = currentRoomRef.current || currentRoom;
          applyLocalSync(latest, 1.8);
        }
      );
      return;
    }

    if (spotifyUriRef.current !== spotifyUri) {
      spotifyUriRef.current = spotifyUri;
      spotifyPosRef.current = 0;
      try {
        spotifyControllerRef.current.loadUri?.(spotifyUri);
      } catch {
        // Ignore transient Spotify load errors
      }
    }

    applyLocalSync(currentRoom, 1.8);
  }, [
    spotifyReady,
    spotifyUri,
    currentRoom,
    currentRoom?.playback_status,
    currentRoom?.playback_position,
    currentRoom?.playback_updated_at,
    applyLocalSync,
  ]);

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newRoomName.trim()) return;
    setCreating(true);
    try {
      const supabase = createClient();
      const roomCode = generateJoinCode('SYNC');
      const { data: room, error } = await supabase
        .from('music_rooms')
        .insert({
          trip_id: selectedTripId || null,
          name: newRoomName.trim(),
          room_code: roomCode,
          host_id: user.id,
        })
        .select()
        .single();

      if (error) {
        toast.error(error.message);
        return;
      }

      await supabase.from('music_room_members').insert({
        room_id: room.id,
        user_id: user.id,
      });

      if (selectedTripId) {
        const { data: mems } = await supabase
          .from('trip_members')
          .select('user_id')
          .eq('trip_id', selectedTripId)
          .eq('status', 'active');
        await sendNotifications({
          userIds: (mems || []).map((m) => m.user_id).filter((id) => id !== user.id),
          tripId: selectedTripId,
          type: 'watch_party_started',
          title: 'Watch Party Started!',
          message: `${profile?.full_name || 'A friend'} started "${room.name}" (Code: ${roomCode}).`,
          link: `/watch-party?tripId=${selectedTripId}`,
        });
      }

      toast.success(`Room created! Code: ${roomCode}`);
      setNewRoomName('');
      loadRoomState(room.id);
      loadTripsAndRooms();
    } finally {
      setCreating(false);
    }
  };

  const handleJoinRoom = async (roomIdOrCode: string, isCode = false) => {
    if (!user) return;
    const supabase = createClient();
    const query = isCode
      ? supabase
          .from('music_rooms')
          .select('*')
          .eq('room_code', roomIdOrCode.trim().toUpperCase())
          .eq('is_active', true)
          .single()
      : supabase
          .from('music_rooms')
          .select('*')
          .eq('id', roomIdOrCode)
          .eq('is_active', true)
          .single();

    const { data: room, error } = await query;
    if (error || !room) {
      toast.error('Active Watch Party room not found.');
      return;
    }

    await supabase
      .from('music_room_members')
      .upsert({ room_id: room.id, user_id: user.id }, { onConflict: 'room_id,user_id' });
    loadRoomState(room.id);
  };

  const handleSyncPlayback = async (status: 'playing' | 'paused', posOverride?: number) => {
    if (!currentRoom) return;
    const pos =
      typeof posOverride === 'number'
        ? posOverride
        : parsedCurrentMedia?.type === 'youtube'
          ? playerRef.current?.getCurrentTime?.() ?? currentRoom.playback_position ?? 0
          : spotifyUri
            ? spotifyPosRef.current ?? currentRoom.playback_position ?? 0
            : htmlMediaRef.current?.currentTime ?? currentRoom.playback_position ?? 0;

    if (spotifyUri && spotifyControllerRef.current) {
      try {
        isApplyingRemoteSyncRef.current = true;
        window.setTimeout(() => {
          isApplyingRemoteSyncRef.current = false;
        }, 900);
        if (status === 'playing') {
          spotifyControllerRef.current.play?.();
        } else {
          spotifyControllerRef.current.pause?.();
        }
      } catch {
        // Ignore transient Spotify embed controller errors
      }
    }

    const supabase = createClient();
    await supabase
      .from('music_rooms')
      .update({
        playback_status: status,
        playback_position: pos,
        playback_updated_at: new Date().toISOString(),
      })
      .eq('id', currentRoom.id);
    setLocalOutOfSync(false);
  };

  const handleCatchUpSync = async () => {
    if (!currentRoom) return;
    setSyncingMedia(true);
    try {
      const supabase = createClient();
      const { data: freshRoom } = await supabase
        .from('music_rooms')
        .select('*, host:profiles!music_rooms_host_id_fkey(*)')
        .eq('id', currentRoom.id)
        .single();

      const targetRoom = (freshRoom as MusicRoom) || currentRoom;
      setCurrentRoom(targetRoom);
      const pos = applyLocalSync(targetRoom, 0.3);
      const mins = Math.floor(pos / 60);
      const secs = Math.floor(pos % 60);
      toast.success(
        targetRoom.playback_status === 'playing'
          ? `Synced with room (${mins}:${String(secs).padStart(2, '0')})`
          : 'Synced (room is paused)'
      );
    } finally {
      setTimeout(() => setSyncingMedia(false), 350);
    }
  };

  const handlePlayOrQueueMedia = async (
    idOrUrl: string,
    title: string,
    thumbnailUrl?: string,
    playImmediately = false
  ) => {
    if (!currentRoom || !user) return;
    const supabase = createClient();

    if (playImmediately || !currentRoom.current_video_id) {
      await supabase
        .from('music_rooms')
        .update({
          current_video_id: idOrUrl,
          current_video_title: title,
          current_video_thumbnail: thumbnailUrl || null,
          playback_status: 'playing',
          playback_position: 0,
          playback_updated_at: new Date().toISOString(),
        })
        .eq('id', currentRoom.id);
      toast.success(`Now playing: ${title}`);
    } else {
      await supabase.from('music_queue').insert({
        room_id: currentRoom.id,
        video_id: idOrUrl,
        title,
        thumbnail_url: thumbnailUrl || null,
        added_by: user.id,
        position: queue.length,
      });
      toast.success(`Added "${title}" to queue!`);
    }
  };

  const handleAddMediaUrl = async (e: React.FormEvent, playNow = false) => {
    e.preventDefault();
    const parsed = parseMediaSource(mediaUrlInput);
    if (!parsed) {
      toast.error(
        'Please enter a valid media link (YouTube, Spotify, SoundCloud, Vimeo, MP3/MP4, or any https:// URL).'
      );
      return;
    }
    const finalTitle = customTitleInput.trim() || parsed.title;
    await handlePlayOrQueueMedia(parsed.idOrUrl, finalTitle, parsed.thumbnailUrl, playNow);
    setMediaUrlInput('');
    setCustomTitleInput('');
  };

  const handleSearchYouTube = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ytSearchQuery.trim()) return;
    setSearchingYt(true);
    try {
      const res = await fetch(`/api/youtube/search?q=${encodeURIComponent(ytSearchQuery)}`);
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'YouTube search failed.');
        return;
      }
      setYtResults(data.items || []);
    } finally {
      setSearchingYt(false);
    }
  };

  const handleSkipNext = async () => {
    if (!currentRoom || queue.length === 0) return;
    const next = queue[0];
    const supabase = createClient();
    await supabase.from('music_queue').update({ is_played: true }).eq('id', next.id);
    await handlePlayOrQueueMedia(next.video_id, next.title, next.thumbnail_url || undefined, true);
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentRoom || !user || !chatInput.trim()) return;
    const supabase = createClient();
    await supabase.from('room_messages').insert({
      room_id: currentRoom.id,
      user_id: user.id,
      message: chatInput.trim(),
    });
    setChatInput('');
  };

  const handleLeaveOrClose = async (closeRoom: boolean) => {
    if (!currentRoom || !user) return;
    const supabase = createClient();
    if (closeRoom && currentRoom.host_id === user.id) {
      await supabase.from('music_rooms').update({ is_active: false }).eq('id', currentRoom.id);
      toast.success('Watch Party room closed.');
    } else {
      await supabase
        .from('music_room_members')
        .delete()
        .eq('room_id', currentRoom.id)
        .eq('user_id', user.id);

      if (roomMembers.length <= 1) {
        await supabase
          .from('music_rooms')
          .update({
            current_video_id: null,
            current_video_title: null,
            current_video_thumbnail: null,
            playback_status: 'paused',
            playback_position: 0,
          })
          .eq('id', currentRoom.id);
      }
    }
    if (isPresenting) {
      stopScreenShare(true);
    }
    try {
      playerRef.current?.destroy?.();
    } catch {
      // Ignore teardown errors
    }
    playerRef.current = null;
    setCurrentRoom(null);
    loadTripsAndRooms();
  };

  if (currentRoom) {
    const isHost = currentRoom.host_id === user?.id;
    const activeScreenStream = isPresenting ? localStream : remoteStream;

    return (
      <div className="space-y-6">
        {/* Room Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-card p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-rose-500/15 text-rose-500">
              <Music className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold">{currentRoom.name}</h1>
                <Badge variant="secondary" className="font-mono">
                  {currentRoom.room_code}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                Host: {currentRoom.host?.full_name || 'Host'} · {roomMembers.length} listening
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant={isPresenting ? 'destructive' : 'accent'}
              onClick={() => (isPresenting ? stopScreenShare(true) : startScreenShare())}
            >
              {isPresenting ? (
                <>
                  <MonitorOff className="h-4 w-4" /> Stop Screen Share
                </>
              ) : (
                <>
                  <MonitorUp className="h-4 w-4" /> Share Screen
                </>
              )}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                navigator.clipboard.writeText(currentRoom.room_code);
                toast.success(`Copied room code ${currentRoom.room_code}`);
              }}
            >
              <Copy className="h-4 w-4" /> Copy Code
            </Button>
            <Button size="sm" variant="outline" onClick={() => handleLeaveOrClose(false)}>
              <LogOut className="h-4 w-4" /> Leave
            </Button>
            {isHost && (
              <Button size="sm" variant="destructive" onClick={() => handleLeaveOrClose(true)}>
                <XCircle className="h-4 w-4" /> Close Room
              </Button>
            )}
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          {/* Universal Media Player + Controls + Add Link */}
          <div className="space-y-5 lg:col-span-2">
            {(activeScreenStream || presenterId || fallbackFrameUrl) && (
              <ScreenShareStage
                isPresenting={isPresenting}
                presenterId={presenterId}
                presenterName={presenterName}
                stream={activeScreenStream}
                fallbackFrameUrl={fallbackFrameUrl}
                onStopSharing={() => stopScreenShare(true)}
                onResyncStream={resyncScreenShare}
              />
            )}

            <Card className="overflow-hidden">
              <div className="relative aspect-video w-full bg-black">
                {!parsedCurrentMedia ? (
                  <div className="flex h-full flex-col items-center justify-center px-6 text-center text-white/70">
                    <Music className="mb-2 h-10 w-10" />
                    <p className="text-sm">
                      Paste any link (YouTube, Spotify, SoundCloud, Vimeo, MP3/MP4, or any URL)
                      below to start listening together
                    </p>
                  </div>
                ) : parsedCurrentMedia.type === 'youtube' ? (
                  <>
                    <div ref={ytWrapperRef} className="absolute inset-0 h-full w-full" />
                    {ytEmbedError && (
                      <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black/90 p-6 text-center text-white">
                        <p className="max-w-sm text-xs text-white/85">{ytEmbedError}</p>
                        <Button size="sm" variant="secondary" asChild>
                          <a
                            href={`https://www.youtube.com/watch?v=${parsedCurrentMedia.src}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Watch on YouTube
                          </a>
                        </Button>
                      </div>
                    )}
                  </>
                ) : parsedCurrentMedia.type === 'video' ? (
                  <video
                    ref={(el) => {
                      htmlMediaRef.current = el;
                    }}
                    src={parsedCurrentMedia.src}
                    controls
                    playsInline
                    onPause={() => {
                      if (currentRoom.playback_status === 'playing') setLocalOutOfSync(true);
                    }}
                    onPlay={() => setLocalOutOfSync(false)}
                    className="h-full w-full bg-black"
                  />
                ) : parsedCurrentMedia.type === 'audio' ? (
                  <div className="flex h-full flex-col items-center justify-center gap-5 bg-gradient-to-br from-slate-900 via-primary to-slate-900 p-8 text-white">
                    <div className="flex h-20 w-20 items-center justify-center rounded-full bg-white/10 shadow-lg">
                      <Disc3
                        className={`h-10 w-10 text-sky ${
                          currentRoom.playback_status === 'playing' ? 'animate-spin' : ''
                        }`}
                      />
                    </div>
                    <p className="max-w-md truncate text-center text-base font-semibold">
                      {currentRoom.current_video_title || parsedCurrentMedia.title}
                    </p>
                    <audio
                      ref={(el) => {
                        htmlMediaRef.current = el;
                      }}
                      src={parsedCurrentMedia.src}
                      controls
                      onPause={() => {
                        if (currentRoom.playback_status === 'playing') setLocalOutOfSync(true);
                      }}
                      onPlay={() => setLocalOutOfSync(false)}
                      className="w-full max-w-md"
                    />
                  </div>
                ) : spotifyUri ? (
                  <div ref={spotifyWrapperRef} className="absolute inset-0 h-full w-full" />
                ) : (
                  <iframe
                    key={`${parsedCurrentMedia.src}:${embedSyncKey}`}
                    src={parsedCurrentMedia.src}
                    title={currentRoom.current_video_title || parsedCurrentMedia.title}
                    className="absolute inset-0 h-full w-full border-0 bg-background"
                    allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                    allowFullScreen
                  />
                )}
              </div>

              <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate font-semibold">
                      {currentRoom.current_video_title || 'No track selected'}
                    </p>
                    {parsedCurrentMedia && (
                      <Badge variant="outline" className="shrink-0 text-[10px]">
                        {parsedCurrentMedia.providerLabel}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground capitalize">
                    Status: {currentRoom.playback_status}
                    {localOutOfSync
                      ? ' · Paused locally (click Sync to catch up)'
                      : parsedCurrentMedia?.type === 'embed' && !spotifyUri
                        ? ' · Embedded player (click Sync to reload)'
                        : ' · Real-time synchronized playback'}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {parsedCurrentMedia && (
                    <>
                      <Button
                        size="sm"
                        variant={localOutOfSync ? 'accent' : 'outline'}
                        disabled={syncingMedia}
                        onClick={handleCatchUpSync}
                        title="Catch up to the room's live playback position"
                      >
                        <RefreshCw
                          className={`h-4 w-4 ${syncingMedia ? 'animate-spin' : ''}`}
                        />
                        Sync
                      </Button>
                      <Button
                        size="sm"
                        variant={currentRoom.playback_status === 'playing' ? 'outline' : 'accent'}
                        onClick={() =>
                          handleSyncPlayback(
                            currentRoom.playback_status === 'playing' ? 'paused' : 'playing'
                          )
                        }
                      >
                        {currentRoom.playback_status === 'playing' ? (
                          <>
                            <Pause className="h-4 w-4" /> Pause for All
                          </>
                        ) : (
                          <>
                            <Play className="h-4 w-4" /> Play for All
                          </>
                        )}
                      </Button>
                    </>
                  )}

                  {parsedCurrentMedia && parsedCurrentMedia.type !== 'youtube' && (
                    <Button size="sm" variant="outline" asChild>
                      <a href={parsedCurrentMedia.idOrUrl} target="_blank" rel="noreferrer">
                        <ExternalLink className="h-4 w-4" /> Open Link
                      </a>
                    </Button>
                  )}

                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleSkipNext}
                    disabled={queue.length === 0}
                  >
                    <SkipForward className="h-4 w-4" /> Next
                  </Button>

                  {currentRoom.current_video_id && (
                    <Button
                      size="sm"
                      variant="ghost"
                      title="Clear current track"
                      onClick={async () => {
                        const supabase = createClient();
                        try {
                          playerRef.current?.destroy?.();
                        } catch {
                          // Ignore
                        }
                        playerRef.current = null;
                        await supabase
                          .from('music_rooms')
                          .update({
                            current_video_id: null,
                            current_video_title: null,
                            current_video_thumbnail: null,
                            playback_status: 'paused',
                            playback_position: 0,
                          })
                          .eq('id', currentRoom.id);
                        toast.info('Player cleared.');
                      }}
                    >
                      <RotateCcw className="h-4 w-4" /> Clear
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Paste Any Media URL or Search YouTube */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Add Any Link or Music to Watch Party</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <form onSubmit={(e) => handleAddMediaUrl(e, false)} className="space-y-2.5">
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <div className="relative flex-1">
                      <Link2 className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        placeholder="Paste any link (YouTube, Spotify, SoundCloud, Vimeo, MP3/MP4, or any URL)"
                        value={mediaUrlInput}
                        onChange={(e) => setMediaUrlInput(e.target.value)}
                        className="pl-9"
                      />
                    </div>
                    <Input
                      placeholder="Custom title (optional)"
                      value={customTitleInput}
                      onChange={(e) => setCustomTitleInput(e.target.value)}
                      className="sm:w-44"
                    />
                  </div>
                  <div className="flex gap-2">
                    <Button type="submit" variant="outline" disabled={!mediaUrlInput.trim()}>
                      <Plus className="h-4 w-4" /> Add to Queue
                    </Button>
                    <Button
                      type="button"
                      disabled={!mediaUrlInput.trim()}
                      onClick={(e) => handleAddMediaUrl(e, true)}
                    >
                      <Play className="h-4 w-4" /> Play Now
                    </Button>
                  </div>
                </form>

                <form onSubmit={handleSearchYouTube} className="flex gap-2 border-t pt-4">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      placeholder="Search YouTube music videos..."
                      value={ytSearchQuery}
                      onChange={(e) => setYtSearchQuery(e.target.value)}
                      className="pl-9"
                    />
                  </div>
                  <Button type="submit" variant="secondary" disabled={searchingYt}>
                    {searchingYt ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Search'}
                  </Button>
                </form>

                {ytResults.length > 0 && (
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {ytResults.map((item) => (
                      <div
                        key={item.videoId}
                        className="flex items-center gap-3 rounded-xl border p-2.5"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={item.thumbnailUrl}
                          alt={item.title}
                          className="h-12 w-16 shrink-0 rounded-md object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold">{item.title}</p>
                          <p className="truncate text-[11px] text-muted-foreground">
                            {item.channelTitle}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            handlePlayOrQueueMedia(item.videoId, item.title, item.thumbnailUrl)
                          }
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Right Column: Queue, Members, Chat */}
          <div className="space-y-5">
            {/* Shared Queue */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Shared Queue ({queue.length})</CardTitle>
              </CardHeader>
              <CardContent className="max-h-60 space-y-2 overflow-y-auto">
                {queue.length === 0 ? (
                  <p className="py-4 text-center text-xs text-muted-foreground">
                    Queue is empty. Add any link or song to keep the vibe going!
                  </p>
                ) : (
                  queue.map((q) => (
                    <div
                      key={q.id}
                      className="flex items-center justify-between gap-2 rounded-lg border p-2"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold">{q.title}</p>
                        <p className="text-[10px] text-muted-foreground">
                          Added by {q.adder?.full_name || 'Member'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-accent"
                          title="Play now"
                          onClick={async () => {
                            const supabase = createClient();
                            await supabase
                              .from('music_queue')
                              .update({ is_played: true })
                              .eq('id', q.id);
                            await handlePlayOrQueueMedia(
                              q.video_id,
                              q.title,
                              q.thumbnail_url || undefined,
                              true
                            );
                          }}
                        >
                          <Play className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-destructive"
                          onClick={async () => {
                            const supabase = createClient();
                            await supabase.from('music_queue').delete().eq('id', q.id);
                            loadRoomState(currentRoom.id);
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            {/* Listeners */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Users className="h-4 w-4 text-sky" /> Listeners ({roomMembers.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                {roomMembers.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs"
                  >
                    <Avatar className="h-5 w-5">
                      <AvatarImage src={m.profile?.avatar_url ?? undefined} />
                      <AvatarFallback>{getInitials(m.profile?.full_name)}</AvatarFallback>
                    </Avatar>
                    <span>{m.profile?.full_name || 'Member'}</span>
                  </div>
                ))}
              </CardContent>
            </Card>

            {/* Room Chat */}
            <Card className="flex flex-col">
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Room Chat</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col space-y-3">
                <div className="h-48 space-y-2 overflow-y-auto rounded-lg bg-muted/40 p-3">
                  {messages.length === 0 ? (
                    <p className="py-12 text-center text-xs text-muted-foreground">
                      Say hi to your travel crew!
                    </p>
                  ) : (
                    messages.map((msg) => (
                      <div key={msg.id} className="text-xs">
                        <span className="font-semibold text-primary dark:text-sky">
                          {msg.profile?.full_name?.split(' ')[0] || 'User'}:{' '}
                        </span>
                        <span className="text-foreground">{msg.message}</span>
                      </div>
                    ))
                  )}
                </div>
                <form onSubmit={handleSendChat} className="flex gap-2">
                  <Input
                    placeholder="Message room..."
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                  />
                  <Button type="submit" size="icon">
                    <Send className="h-4 w-4" />
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    );
  }

  // Lobby View (Create or Join Watch Party)
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">TripSync Watch Party</h1>
        <p className="text-sm text-muted-foreground">
          Listen and watch together using YouTube, Spotify, SoundCloud, Vimeo, direct MP3/MP4
          links, or any shared media URL.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Create a Music Room</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateRoom} className="space-y-4">
              <Input
                placeholder="Room name (e.g. Roadtrip Chill Vibes)"
                value={newRoomName}
                onChange={(e) => setNewRoomName(e.target.value)}
                required
              />
              {trips.length > 0 && (
                <select
                  value={selectedTripId}
                  onChange={(e) => setSelectedTripId(e.target.value)}
                  className="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
                >
                  <option value="">Link to a trip (optional)</option>
                  {trips.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              )}
              <Button type="submit" className="w-full" disabled={creating}>
                {creating && <Loader2 className="h-4 w-4 animate-spin" />}
                Create &amp; Start Watch Party
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Join Existing Room</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleJoinRoom(joinCodeInput, true);
              }}
              className="flex gap-2"
            >
              <Input
                placeholder="Enter room code (e.g. SYNC-AB12CD)"
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                className="font-mono uppercase"
                required
              />
              <Button type="submit">Join</Button>
            </form>

            {activeRooms.length > 0 && (
              <div className="space-y-2 pt-2">
                <p className="text-xs font-semibold text-muted-foreground">Active Rooms</p>
                {activeRooms.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between rounded-xl border p-3"
                  >
                    <div>
                      <p className="text-sm font-semibold">{r.name}</p>
                      <p className="text-xs text-muted-foreground font-mono">{r.room_code}</p>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => handleJoinRoom(r.id, false)}>
                      Join
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
