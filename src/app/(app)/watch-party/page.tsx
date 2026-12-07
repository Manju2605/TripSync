'use client';

import React, { useEffect, useState, useCallback, useRef } from 'react';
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
} from 'lucide-react';
import { toast } from 'sonner';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { useAuth } from '@/components/providers';
import { sendNotifications } from '@/lib/notifications';
import { extractYouTubeId, generateJoinCode, getInitials } from '@/lib/utils';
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
  }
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
  const [ytUrlInput, setYtUrlInput] = useState('');
  const [ytSearchQuery, setYtSearchQuery] = useState('');
  const [ytResults, setYtResults] = useState<YouTubeSearchResult[]>([]);
  const [searchingYt, setSearchingYt] = useState(false);
  const [chatInput, setChatInput] = useState('');

  // YouTube IFrame Player
  const playerContainerRef = useRef<HTMLDivElement | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const playerRef = useRef<any>(null);
  const [ytReady, setYtReady] = useState(false);
  const suppressSyncRef = useRef(false);

  // Load official YouTube IFrame API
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
    window.onYouTubeIframeAPIReady = () => {
      setYtReady(true);
    };
  }, []);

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
    if (roomsData) setActiveRooms(roomsData as MusicRoom[]);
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

  // Sync YouTube Player with room state using timestamp-based drift correction
  useEffect(() => {
    if (!ytReady || !currentRoom?.current_video_id || !playerContainerRef.current) return;

    const videoId = currentRoom.current_video_id;
    const expectedPos =
      currentRoom.playback_status === 'playing'
        ? currentRoom.playback_position +
          (Date.now() - new Date(currentRoom.playback_updated_at).getTime()) / 1000
        : currentRoom.playback_position;

    if (!playerRef.current) {
      playerRef.current = new window.YT.Player(playerContainerRef.current, {
        height: '360',
        width: '100%',
        videoId,
        playerVars: { autoplay: 1, modestbranding: 1, rel: 0 },
        events: {
          onReady: () => {
            if (expectedPos > 1) playerRef.current.seekTo(expectedPos, true);
            if (currentRoom.playback_status === 'playing') {
              playerRef.current.playVideo();
            } else {
              playerRef.current.pauseVideo();
            }
          },
        },
      });
      return;
    }

    const player = playerRef.current;
    if (typeof player.getVideoData === 'function') {
      const loadedId = player.getVideoData()?.video_id;
      if (loadedId !== videoId) {
        player.loadVideoById(videoId, expectedPos);
      }
    }

    if (typeof player.getCurrentTime === 'function') {
      const currentPos = player.getCurrentTime();
      if (Math.abs(currentPos - expectedPos) > 1.8) {
        player.seekTo(expectedPos, true);
      }
    }

    suppressSyncRef.current = true;
    if (currentRoom.playback_status === 'playing') {
      player.playVideo?.();
    } else {
      player.pauseVideo?.();
    }
    setTimeout(() => {
      suppressSyncRef.current = false;
    }, 400);
  }, [
    ytReady,
    currentRoom?.current_video_id,
    currentRoom?.playback_status,
    currentRoom?.playback_position,
    currentRoom?.playback_updated_at,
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
      ? supabase.from('music_rooms').select('*').eq('room_code', roomIdOrCode.trim().toUpperCase()).eq('is_active', true).single()
      : supabase.from('music_rooms').select('*').eq('id', roomIdOrCode).eq('is_active', true).single();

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

  const handleSyncPlayback = async (status: 'playing' | 'paused') => {
    if (!currentRoom) return;
    const pos = playerRef.current?.getCurrentTime?.() ?? currentRoom.playback_position ?? 0;
    const supabase = createClient();
    await supabase
      .from('music_rooms')
      .update({
        playback_status: status,
        playback_position: pos,
        playback_updated_at: new Date().toISOString(),
      })
      .eq('id', currentRoom.id);
  };

  const handlePlayOrQueueVideo = async (
    videoId: string,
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
          current_video_id: videoId,
          current_video_title: title,
          current_video_thumbnail: thumbnailUrl || `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
          playback_status: 'playing',
          playback_position: 0,
          playback_updated_at: new Date().toISOString(),
        })
        .eq('id', currentRoom.id);
      toast.success(`Now playing: ${title}`);
    } else {
      await supabase.from('music_queue').insert({
        room_id: currentRoom.id,
        video_id: videoId,
        title,
        thumbnail_url: thumbnailUrl || `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
        added_by: user.id,
        position: queue.length,
      });
      toast.success(`Added "${title}" to queue!`);
    }
  };

  const handleAddUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const vid = extractYouTubeId(ytUrlInput);
    if (!vid) {
      toast.error('Please enter a valid YouTube URL or 11-character video ID.');
      return;
    }
    await handlePlayOrQueueVideo(vid, `YouTube Track (${vid})`);
    setYtUrlInput('');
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
    await handlePlayOrQueueVideo(next.video_id, next.title, next.thumbnail_url || undefined, true);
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
    }
    playerRef.current?.destroy?.();
    playerRef.current = null;
    setCurrentRoom(null);
    loadTripsAndRooms();
  };

  if (currentRoom) {
    const isHost = currentRoom.host_id === user?.id;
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
          {/* Official YouTube Player + Controls + Search */}
          <div className="space-y-5 lg:col-span-2">
            <Card className="overflow-hidden">
              <div className="aspect-video w-full bg-black">
                {currentRoom.current_video_id ? (
                  <div ref={playerContainerRef} className="h-full w-full" />
                ) : (
                  <div className="flex h-full flex-col items-center justify-center text-white/70">
                    <Music className="mb-2 h-10 w-10" />
                    <p className="text-sm">Paste a YouTube URL or search below to start listening</p>
                  </div>
                )}
              </div>
              <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">
                    {currentRoom.current_video_title || 'No track selected'}
                  </p>
                  <p className="text-xs text-muted-foreground capitalize">
                    Status: {currentRoom.playback_status} (Synced via YouTube IFrame API)
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant={currentRoom.playback_status === 'playing' ? 'outline' : 'accent'}
                    onClick={() =>
                      handleSyncPlayback(
                        currentRoom.playback_status === 'playing' ? 'paused' : 'playing'
                      )
                    }
                    disabled={!currentRoom.current_video_id}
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
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleSkipNext}
                    disabled={queue.length === 0}
                  >
                    <SkipForward className="h-4 w-4" /> Next
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* Paste YouTube URL or Search */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Add Music to Watch Party</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <form onSubmit={handleAddUrl} className="flex gap-2">
                  <div className="relative flex-1">
                    <Link2 className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      placeholder="Paste YouTube URL (e.g. https://youtu.be/...)"
                      value={ytUrlInput}
                      onChange={(e) => setYtUrlInput(e.target.value)}
                      className="pl-9"
                    />
                  </div>
                  <Button type="submit">Add</Button>
                </form>

                <form onSubmit={handleSearchYouTube} className="flex gap-2">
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
                            handlePlayOrQueueVideo(item.videoId, item.title, item.thumbnailUrl)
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
                    Queue is empty. Add songs to keep the vibe going!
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
          Listen to YouTube music videos together in real-time synchronization using the official
          YouTube player.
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
