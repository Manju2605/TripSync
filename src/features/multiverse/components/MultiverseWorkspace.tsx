'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  Compass,
  Globe2,
  MapPin,
  RotateCcw,
  Sparkles,
  Users,
  Calendar,
  AlertTriangle,
  Navigation,
  Radio,
  Pin,
  Plus,
  Trash2,
  X,
  Eye,
} from 'lucide-react';
import { useAuth } from '@/components/providers';
import { useMultiverseMultiplayer } from '@/features/multiverse/hooks/useMultiverseMultiplayer';
import { useMultiversePins } from '@/features/multiverse/hooks/useMultiversePins';
import {
  buildNearbyExplorationSpots,
  inferDestinationBiome,
} from '@/features/multiverse/data/destinations';
import type {
  MultiverseActiveMember,
  MultiverseBuildResult,
  MultiverseDestination,
  MultiversePin,
  MultiversePinCategory,
  NearbyExplorationSpot,
} from '@/features/multiverse/types';
import { formatCoords, haversineKm } from '@/features/multiverse/utils/geo';
import { canDeletePin, PIN_CATEGORY_META } from '@/features/multiverse/utils/pins';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { cn, getInitials } from '@/lib/utils';

const MultiverseGlobeCanvas = dynamic(
  () =>
    import('@/features/multiverse/components/MultiverseGlobeCanvas').then(
      (mod) => mod.MultiverseGlobeCanvas
    ),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-[#030816] text-slate-200">
        <div className="h-12 w-12 animate-spin rounded-full border-2 border-cyan-400/25 border-t-cyan-400" />
        <p className="text-xs font-medium tracking-wide text-cyan-200/90">
          Initializing TripSync Multiverse 3D Globe...
        </p>
      </div>
    ),
  }
);

const MultiverseDestinationScene = dynamic(
  () =>
    import('@/features/multiverse/components/MultiverseDestinationScene').then(
      (mod) => mod.MultiverseDestinationScene
    ),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-[#030816] text-slate-200">
        <div className="h-12 w-12 animate-spin rounded-full border-2 border-cyan-400/25 border-t-cyan-400" />
        <p className="text-xs font-medium tracking-wide text-cyan-200/90">
          Preparing 3D Destination Environment...
        </p>
      </div>
    ),
  }
);

function detectWebGLSupport(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') || canvas.getContext('webgl'))
    );
  } catch {
    return false;
  }
}

interface MultiverseWorkspaceProps {
  data: MultiverseBuildResult;
  activeMembers: MultiverseActiveMember[];
}

const KIND_LABELS: Record<MultiverseDestination['kind'], string> = {
  trip_destination: 'Trip Destination',
  trip_origin: 'Departure Hub',
  itinerary: 'Itinerary Stop',
  curated: 'Featured World Hub',
};

export function MultiverseWorkspace({ data, activeMembers }: MultiverseWorkspaceProps) {
  const { user, profile } = useAuth();
  const {
    trip,
    destinations,
    originDestination,
    primaryDestination,
    itineraryItems,
    placeSuggestions,
  } = data;

  const initialFocus = primaryDestination || destinations[0] || null;
  const [selected, setSelected] = useState<MultiverseDestination | null>(initialFocus);
  const [selectedPin, setSelectedPin] = useState<MultiversePin | null>(null);
  const [exploringDestination, setExploringDestination] =
    useState<MultiverseDestination | null>(null);
  const [focusCoords, setFocusCoords] = useState<{
    lat: number;
    lng: number;
    nonce: number;
  } | null>(null);
  const [cameraResetNonce, setCameraResetNonce] = useState(0);
  const [webglSupported, setWebglSupported] = useState(true);
  const [use2DFallback, setUse2DFallback] = useState(false);

  // Pin drop & composer state
  const [dropPinMode, setDropPinMode] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [draftCoords, setDraftCoords] = useState<{
    lat: number;
    lng: number;
    destinationName: string | null;
  } | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftDescription, setDraftDescription] = useState('');
  const [draftCategory, setDraftCategory] = useState<MultiversePinCategory>('spot');
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinToast, setPinToast] = useState<string | null>(null);

  useEffect(() => {
    const supported = detectWebGLSupport();
    setWebglSupported(supported);
    if (!supported) setUse2DFallback(true);
  }, []);

  const userDisplayName =
    profile?.full_name || user?.email?.split('@')[0] || 'Traveler';

  const { status, remotePeers, selfPeer, feed, publishMove, pushFeedEvent } =
    useMultiverseMultiplayer({
      tripId: trip.id,
      userId: user?.id,
      userName: userDisplayName,
      avatarUrl: profile?.avatar_url,
      activeMembers,
      initialLat: initialFocus?.lat ?? 17.385,
      initialLng: initialFocus?.lng ?? 78.4867,
      initialDestinationName: initialFocus?.name ?? null,
      enabled: Boolean(user?.id),
    });

  const { pins, persistenceMode, mutating, createPin, removePin } = useMultiversePins({
    tripId: trip.id,
    userId: user?.id,
    userName: userDisplayName,
    activeMembers,
    enabled: Boolean(user?.id),
    onPinActivity: pushFeedEvent,
  });

  useEffect(() => {
    if (!pinToast) return;
    const t = setTimeout(() => setPinToast(null), 3200);
    return () => clearTimeout(t);
  }, [pinToast]);

  const handleSelectDestination = useCallback(
    (dest: MultiverseDestination) => {
      setSelectedPin(null);
      setSelected(dest);
      publishMove(dest.lat, dest.lng, dest.name);
    },
    [publishMove]
  );

  const handleSelectPin = useCallback(
    (pin: MultiversePin) => {
      setSelected(null);
      setSelectedPin(pin);
      publishMove(pin.lat, pin.lng, pin.destination_name || pin.title);
    },
    [publishMove]
  );

  const openPinComposer = useCallback(
    (lat: number, lng: number, destinationName: string | null, presetTitle = '') => {
      setDropPinMode(false);
      setPinError(null);
      setDraftCoords({ lat, lng, destinationName });
      setDraftTitle(presetTitle);
      setDraftDescription('');
      setDraftCategory('spot');
      setComposerOpen(true);
    },
    []
  );

  const handleCreatePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftCoords) return;
    setPinError(null);

    const res = await createPin({
      title: draftTitle,
      description: draftDescription,
      destination_name: draftCoords.destinationName,
      category: draftCategory,
      lat: draftCoords.lat,
      lng: draftCoords.lng,
    });

    if (!res.ok) {
      setPinError(res.error);
      return;
    }

    setComposerOpen(false);
    setSelected(null);
    setSelectedPin(res.pin);
    setPinToast(`Shared pin "${res.pin.title}" added for the group`);
  };

  const handleDeleteSelectedPin = async (pin: MultiversePin) => {
    const res = await removePin(pin);
    if (!res.ok) {
      setPinToast(res.error);
      return;
    }
    if (selectedPin?.id === pin.id) {
      setSelectedPin(null);
    }
    setPinToast(`Removed shared pin "${pin.title}"`);
  };

  const handleQuickSaveSpotAsPin = useCallback(
    async (spot: NearbyExplorationSpot) => {
      const res = await createPin({
        title: spot.name,
        description: spot.subtitle,
        destination_name: exploringDestination?.name ?? selected?.name ?? null,
        category: spot.category || 'spot',
        lat: spot.lat,
        lng: spot.lng,
        color: spot.accentColor,
      });

      if (!res.ok) {
        setPinToast(res.error);
        return;
      }
      setPinToast(`Saved "${res.pin.title}" to shared Multiverse pins`);
    },
    [createPin, exploringDestination?.name, selected?.name]
  );

  const handleCameraMove = useCallback(
    (lat: number, lng: number) => {
      publishMove(
        lat,
        lng,
        exploringDestination?.name ?? selected?.name ?? selectedPin?.title ?? null
      );
    },
    [publishMove, exploringDestination?.name, selected?.name, selectedPin?.title]
  );

  const onlineExplorers = useMemo(
    () => (selfPeer ? [selfPeer, ...remotePeers] : remotePeers),
    [selfPeer, remotePeers]
  );

  const distanceFromOrigin = useMemo(() => {
    if (!selected || !originDestination || selected.id === originDestination.id) return null;
    return haversineKm(
      originDestination.lat,
      originDestination.lng,
      selected.lat,
      selected.lng
    );
  }, [selected, originDestination]);

  const explorationBiome = useMemo(
    () =>
      exploringDestination ? inferDestinationBiome(exploringDestination) : 'heritage',
    [exploringDestination]
  );

  const nearbySpots = useMemo(() => {
    if (!exploringDestination) return [];
    return buildNearbyExplorationSpots({
      destination: exploringDestination,
      itineraryItems,
      placeSuggestions,
      pins,
    });
  }, [exploringDestination, itineraryItems, placeSuggestions, pins]);

  return (
    <div className="relative flex min-h-[calc(100vh-7.5rem)] flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#030816] text-white shadow-2xl">
      {/* Top Multiverse HUD Bar */}
      <header className="relative z-20 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#060f22]/85 px-4 py-3 backdrop-blur-xl sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-400/35">
            <Globe2 className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-sm font-bold tracking-wider text-white sm:text-base">
                TRIPSYNC MULTIVERSE{' '}
                <span className="text-xs font-medium tracking-normal text-cyan-300/90">
                  (Beta version)
                </span>
              </h1>
              <Badge
                className={cn(
                  'gap-1 text-[10px] font-semibold',
                  status === 'connected'
                    ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300'
                    : status === 'reconnecting'
                      ? 'border-amber-400/35 bg-amber-500/15 text-amber-300'
                      : 'border-cyan-400/30 bg-cyan-500/15 text-cyan-300'
                )}
              >
                <Radio className="h-2.5 w-2.5 animate-pulse" />
                {status === 'connected'
                  ? `Live · ${onlineExplorers.length} online`
                  : status === 'reconnecting'
                    ? 'Reconnecting...'
                    : 'Connecting...'}
              </Badge>
              <Badge
                variant="outline"
                className="border-white/15 bg-white/5 text-[10px] text-slate-300"
              >
                <Pin className="mr-1 h-2.5 w-2.5 text-cyan-300" />
                {pins.length} shared pin{pins.length === 1 ? '' : 's'}
                {persistenceMode === 'realtime-session' ? ' · live sync' : ''}
              </Badge>
            </div>
            <p className="truncate text-[11px] text-slate-300/80">
              Explore the world together, even before the journey begins. ·{' '}
              <span className="text-cyan-200">{trip.name}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!exploringDestination && !use2DFallback && webglSupported && (
            <Button
              type="button"
              size="sm"
              variant={dropPinMode ? 'default' : 'outline'}
              onClick={() => setDropPinMode((v) => !v)}
              className={cn(
                'text-xs',
                dropPinMode
                  ? 'bg-cyan-400 font-semibold text-slate-950 hover:bg-cyan-300'
                  : 'border-cyan-400/35 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20'
              )}
            >
              <Pin className="h-3.5 w-3.5" />
              {dropPinMode ? 'Click Globe to Place Pin' : 'Drop Pin'}
            </Button>
          )}

          {webglSupported && !exploringDestination && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setDropPinMode(false);
                setUse2DFallback((v) => !v);
              }}
              className="border-white/15 bg-white/5 text-xs text-slate-200 hover:bg-white/15 hover:text-white"
            >
              {use2DFallback ? 'Switch to 3D Globe' : '2D List Mode'}
            </Button>
          )}

          {!use2DFallback && !exploringDestination && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setSelected(null);
                setSelectedPin(null);
                setCameraResetNonce((n) => n + 1);
              }}
              className="border-white/15 bg-white/5 text-xs text-slate-200 hover:bg-white/15 hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset Orbit
            </Button>
          )}

          <Button size="sm" asChild className="bg-white/10 text-xs text-white hover:bg-white/20">
            <Link href={`/trips/${trip.id}`}>
              <ArrowLeft className="h-3.5 w-3.5" /> Exit to Trip
            </Link>
          </Button>
        </div>
      </header>

      {/* Main Stage: Orbital Globe vs Phase 4 Destination Exploration */}
      <AnimatePresence mode="wait">
        {exploringDestination ? (
          <motion.div
            key={`explore-${exploringDestination.id}`}
            initial={{ opacity: 0, scale: 0.985 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.985 }}
            transition={{ duration: 0.28 }}
            className="flex flex-1 flex-col"
          >
            <MultiverseDestinationScene
              destination={exploringDestination}
              biome={explorationBiome}
              nearbySpots={nearbySpots}
              webglSupported={webglSupported}
              onPinSpot={handleQuickSaveSpotAsPin}
              onPinDestination={() =>
                openPinComposer(
                  exploringDestination.lat,
                  exploringDestination.lng,
                  exploringDestination.name,
                  exploringDestination.name
                )
              }
              onReturnToGlobe={() => {
                const target = exploringDestination;
                setExploringDestination(null);
                setSelected(target);
              }}
              onWebGLError={() => setWebglSupported(false)}
            />
          </motion.div>
        ) : (
          <motion.div
            key="orbital-globe"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            className="relative flex flex-1 flex-col lg:block"
          >
            {/* 3D Globe OR Accessible 2D Fallback */}
            <div className="relative h-[420px] w-full sm:h-[520px] lg:h-[calc(100vh-12rem)]">
              {!use2DFallback ? (
                <MultiverseGlobeCanvas
                  destinations={destinations}
                  selectedDestination={selected}
                  originDestination={originDestination}
                  primaryDestination={primaryDestination}
                  peers={remotePeers}
                  pins={pins}
                  selectedPin={selectedPin}
                  dropPinMode={dropPinMode}
                  focusCoords={focusCoords}
                  cameraResetNonce={cameraResetNonce}
                  onSelectDestination={handleSelectDestination}
                  onSelectPin={handleSelectPin}
                  onDropPinAtCoords={(lat, lng) =>
                    openPinComposer(lat, lng, selected?.name ?? null)
                  }
                  onCameraMove={handleCameraMove}
                  onWebGLError={() => {
                    setWebglSupported(false);
                    setUse2DFallback(true);
                  }}
                />
              ) : (
                <div className="flex h-full flex-col overflow-y-auto bg-gradient-to-b from-[#040c1e] to-[#020612] p-4 sm:p-6">
                  {!webglSupported && (
                    <div className="mb-4 flex items-center gap-2 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      <span>
                        WebGL is unavailable on this device, so TripSync Multiverse switched to
                        the lightweight 2D destination explorer.
                      </span>
                    </div>
                  )}
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:pr-[360px]">
                    {destinations.map((dest) => {
                      const isActive = selected?.id === dest.id;
                      const viewingPeers = remotePeers.filter(
                        (p) => p.focusedDestinationName === dest.name
                      );
                      return (
                        <button
                          key={dest.id}
                          type="button"
                          onClick={() => handleSelectDestination(dest)}
                          className={cn(
                            'rounded-xl border p-3.5 text-left transition-all',
                            isActive
                              ? 'border-cyan-400/70 bg-cyan-500/15 shadow-[0_0_20px_rgba(34,211,238,0.2)]'
                              : 'border-white/10 bg-white/[0.04] hover:border-cyan-400/40 hover:bg-white/[0.08]'
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-cyan-300">
                              {KIND_LABELS[dest.kind]}
                            </span>
                            <span className="font-mono text-[10px] text-slate-400">
                              {formatCoords(dest.lat, dest.lng)}
                            </span>
                          </div>
                          <p className="mt-1 text-sm font-bold text-white">{dest.name}</p>
                          <p className="mt-0.5 line-clamp-2 text-xs text-slate-300/80">
                            {dest.tagline}
                          </p>
                          {viewingPeers.length > 0 && (
                            <div className="mt-2 flex items-center gap-1.5 text-[10px] text-emerald-300">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                              <span>
                                {viewingPeers.map((p) => p.name.split(' ')[0]).join(', ')}{' '}
                                exploring
                              </span>
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Drop Pin Mode Helper Banner */}
              {dropPinMode && !use2DFallback && (
                <div className="pointer-events-none absolute left-1/2 top-4 z-20 -translate-x-1/2 rounded-full border border-cyan-300/50 bg-[#061226]/90 px-4 py-1.5 text-xs font-medium text-cyan-100 shadow-lg backdrop-blur-xl">
                  Click anywhere on the 3D globe to place a shared pin
                </div>
              )}

              {/* Left Glass Stack: Online Explorers, Shared Pins & Activity Feed */}
              <div className="pointer-events-auto z-20 hidden w-64 space-y-2 lg:absolute lg:left-4 lg:top-4 lg:block">
                <div className="rounded-2xl border border-white/12 bg-[#061124]/85 p-3 backdrop-blur-xl">
                  <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-slate-300">
                    <span className="flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5 text-cyan-400" />
                      Online Explorers ({onlineExplorers.length})
                    </span>
                  </div>
                  <div className="max-h-36 space-y-1.5 overflow-y-auto">
                    {onlineExplorers.map((peer) => (
                      <button
                        key={peer.userId}
                        type="button"
                        onClick={() => {
                          if (!peer.isSelf) {
                            setFocusCoords({
                              lat: peer.lat,
                              lng: peer.lng,
                              nonce: Date.now(),
                            });
                          }
                        }}
                        className={cn(
                          'flex w-full items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-left text-xs transition-colors',
                          peer.isSelf
                            ? 'cursor-default bg-white/[0.05]'
                            : 'bg-white/[0.03] hover:bg-white/[0.1]'
                        )}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <div className="relative shrink-0">
                            <Avatar className="h-6 w-6">
                              <AvatarImage src={peer.avatarUrl ?? undefined} />
                              <AvatarFallback
                                className="text-[10px] font-bold text-slate-950"
                                style={{ backgroundColor: peer.color }}
                              >
                                {getInitials(peer.name)}
                              </AvatarFallback>
                            </Avatar>
                            <span className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border border-[#061124] bg-emerald-400" />
                          </div>
                          <div className="min-w-0">
                            <p className="truncate font-medium text-white">
                              {peer.name.split(' ')[0]}
                              {peer.isSelf ? ' (You)' : ''}
                            </p>
                            {peer.focusedDestinationName && (
                              <p className="truncate text-[10px] text-cyan-300/80">
                                {peer.focusedDestinationName}
                              </p>
                            )}
                          </div>
                        </div>
                        {!peer.isSelf && (
                          <span className="shrink-0 text-[10px] text-cyan-300">Locate</span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Shared Pins quick directory */}
                <div className="rounded-2xl border border-white/12 bg-[#061124]/85 p-3 backdrop-blur-xl">
                  <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-slate-300">
                    <span className="flex items-center gap-1.5">
                      <Pin className="h-3.5 w-3.5 text-cyan-400" />
                      Shared Pins ({pins.length})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        openPinComposer(
                          selected?.lat ?? initialFocus?.lat ?? 17.385,
                          selected?.lng ?? initialFocus?.lng ?? 78.4867,
                          selected?.name ?? initialFocus?.name ?? null
                        )
                      }
                      className="inline-flex items-center gap-0.5 rounded-md border border-cyan-400/35 bg-cyan-400/15 px-1.5 py-0.5 text-[10px] text-cyan-200 hover:bg-cyan-400/25"
                    >
                      <Plus className="h-2.5 w-2.5" /> Add
                    </button>
                  </div>
                  {pins.length === 0 ? (
                    <p className="text-[11px] text-slate-400">
                      No shared pins yet. Drop a pin on the globe or save one inside a
                      destination.
                    </p>
                  ) : (
                    <div className="max-h-36 space-y-1 overflow-y-auto">
                      {pins.map((pin) => (
                        <button
                          key={pin.id}
                          type="button"
                          onClick={() => handleSelectPin(pin)}
                          className={cn(
                            'flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors',
                            selectedPin?.id === pin.id
                              ? 'bg-cyan-500/20 text-white'
                              : 'bg-white/[0.03] text-slate-200 hover:bg-white/[0.08]'
                          )}
                        >
                          <span className="flex min-w-0 items-center gap-1.5">
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: pin.color }}
                            />
                            <span className="truncate font-medium">{pin.title}</span>
                          </span>
                          <span className="shrink-0 text-[10px] text-slate-400">
                            {pin.creatorName?.split(' ')[0]}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {feed.length > 0 && (
                  <div className="space-y-1 rounded-xl border border-white/10 bg-[#061124]/80 px-3 py-2 backdrop-blur-xl">
                    {feed.slice(0, 3).map((ev) => (
                      <div
                        key={ev.id}
                        className="flex items-center gap-2 text-[10px] text-slate-300"
                      >
                        <span
                          className="h-1.5 w-1.5 shrink-0 rounded-full"
                          style={{ backgroundColor: ev.color }}
                        />
                        <span className="truncate">{ev.text}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Selected Pin Details Glass Panel */}
            {selectedPin && (
              <motion.aside
                key={`pin-${selectedPin.id}`}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22 }}
                className="z-20 m-3 rounded-2xl border border-white/15 bg-[#081327]/92 p-4 shadow-2xl backdrop-blur-xl lg:absolute lg:right-4 lg:top-4 lg:m-0 lg:w-[340px]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <Badge
                      className="border-white/20 bg-white/10 text-[10px] text-white"
                      style={{ color: selectedPin.color }}
                    >
                      {PIN_CATEGORY_META[selectedPin.category].label}
                    </Badge>
                    <h2 className="mt-2 text-lg font-bold text-white">{selectedPin.title}</h2>
                    <p className="text-xs text-slate-300/80">
                      Pinned by {selectedPin.creatorName || 'Trip Member'}
                      {selectedPin.destination_name
                        ? ` · ${selectedPin.destination_name}`
                        : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Close pin details"
                    onClick={() => setSelectedPin(null)}
                    className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {selectedPin.description && (
                  <p className="mt-3 text-xs leading-relaxed text-slate-200/90">
                    {selectedPin.description}
                  </p>
                )}

                <div className="mt-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-[11px]">
                  <span className="block text-[10px] text-slate-400">Coordinates</span>
                  <span className="font-mono text-slate-200">
                    {formatCoords(selectedPin.lat, selectedPin.lng)}
                  </span>
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      const matchingDest =
                        destinations.find(
                          (d) =>
                            haversineKm(d.lat, d.lng, selectedPin.lat, selectedPin.lng) < 60
                        ) || {
                          id: `pin-scene-${selectedPin.id}`,
                          name: selectedPin.destination_name || selectedPin.title,
                          region: 'Shared Pin Zone',
                          country: trip.destination,
                          lat: selectedPin.lat,
                          lng: selectedPin.lng,
                          kind: 'curated',
                          tagline: selectedPin.title,
                          description:
                            selectedPin.description ||
                            `Custom area pinned by ${selectedPin.creatorName || 'a trip member'}.`,
                          highlights: [selectedPin.title],
                          bestSeason: `${trip.start_date} – ${trip.end_date}`,
                          accentColor: selectedPin.color,
                        };
                      setExploringDestination(matchingDest);
                    }}
                    className="flex-1 bg-cyan-400 text-xs font-semibold text-slate-950 hover:bg-cyan-300"
                  >
                    <Eye className="h-3.5 w-3.5" /> Explore Scene
                  </Button>

                  {canDeletePin(selectedPin, user?.id, activeMembers) && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={mutating}
                      onClick={() => handleDeleteSelectedPin(selectedPin)}
                      className="border-rose-400/40 bg-rose-500/15 text-xs text-rose-200 hover:bg-rose-500/25"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Remove
                    </Button>
                  )}
                </div>
              </motion.aside>
            )}

            {/* Selected Destination Glass Panel */}
            {selected && !selectedPin && (
              <motion.aside
                key={selected.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22 }}
                className="z-20 m-3 rounded-2xl border border-white/15 bg-[#081327]/90 p-4 shadow-2xl backdrop-blur-xl lg:absolute lg:right-4 lg:top-4 lg:m-0 lg:w-[340px]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <Badge className="border-cyan-400/35 bg-cyan-500/15 text-[10px] text-cyan-300">
                      {KIND_LABELS[selected.kind]}
                    </Badge>
                    <h2 className="mt-2 text-lg font-bold text-white">{selected.name}</h2>
                    <p className="text-xs text-slate-300/80">
                      {selected.region} · {selected.country}
                    </p>
                  </div>
                  <span
                    className="mt-1 h-3 w-3 shrink-0 rounded-full shadow-[0_0_12px_currentColor]"
                    style={{
                      backgroundColor: selected.accentColor,
                      color: selected.accentColor,
                    }}
                  />
                </div>

                <p className="mt-3 text-xs leading-relaxed text-slate-200/90">
                  {selected.description}
                </p>

                <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-2.5 text-[11px]">
                  <div>
                    <span className="block text-[10px] text-slate-400">Coordinates</span>
                    <span className="font-mono text-slate-200">
                      {formatCoords(selected.lat, selected.lng)}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-slate-400">
                      {distanceFromOrigin != null ? 'From Origin' : 'Best Window'}
                    </span>
                    <span className="font-semibold text-cyan-300">
                      {distanceFromOrigin != null
                        ? `${distanceFromOrigin.toLocaleString()} km`
                        : selected.bestSeason}
                    </span>
                  </div>
                </div>

                {selected.highlights.length > 0 && (
                  <div className="mt-3 space-y-1.5">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Highlights
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {selected.highlights.map((h) => (
                        <span
                          key={h}
                          className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[11px] text-slate-200"
                        >
                          {h}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="mt-4 flex flex-col gap-2">
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => setExploringDestination(selected)}
                      className="flex-1 bg-cyan-400 text-xs font-semibold text-slate-950 hover:bg-cyan-300"
                    >
                      <Eye className="h-3.5 w-3.5" /> Enter 3D Scene
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        openPinComposer(
                          selected.lat,
                          selected.lng,
                          selected.name,
                          selected.name
                        )
                      }
                      className="border-cyan-400/35 bg-cyan-500/10 text-xs text-cyan-200 hover:bg-cyan-500/20"
                    >
                      <Pin className="h-3.5 w-3.5" /> Drop Pin
                    </Button>
                  </div>

                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      asChild
                      className="flex-1 border-white/15 bg-white/5 text-xs text-white hover:bg-white/15"
                    >
                      <Link href={`/explore?tripId=${trip.id}`}>
                        <Sparkles className="h-3.5 w-3.5" /> Nearby Places
                      </Link>
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      asChild
                      className="flex-1 border-white/15 bg-white/5 text-xs text-white hover:bg-white/15"
                    >
                      <Link href={`/itinerary?tripId=${trip.id}`}>
                        <Calendar className="h-3.5 w-3.5" /> Itinerary
                      </Link>
                    </Button>
                  </div>
                </div>
              </motion.aside>
            )}

            {/* Bottom Destination & Shared Pins Quick-Jump Rail */}
            <div className="z-20 border-t border-white/10 bg-[#060f22]/85 px-4 py-2.5 backdrop-blur-xl lg:absolute lg:inset-x-0 lg:bottom-0">
              <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                <span className="flex shrink-0 items-center gap-1 text-[11px] font-semibold text-slate-400">
                  <Compass className="h-3.5 w-3.5 text-cyan-400" /> Destinations:
                </span>
                {destinations.map((dest) => {
                  const active = selected?.id === dest.id;
                  return (
                    <button
                      key={dest.id}
                      type="button"
                      onClick={() => handleSelectDestination(dest)}
                      className={cn(
                        'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                        active
                          ? 'border-cyan-400 bg-cyan-400/20 text-white'
                          : 'border-white/10 bg-white/5 text-slate-300 hover:border-cyan-400/40 hover:text-white'
                      )}
                    >
                      {dest.kind === 'trip_destination' ? (
                        <Navigation className="h-3 w-3 text-cyan-300" />
                      ) : (
                        <MapPin className="h-3 w-3 text-slate-400" />
                      )}
                      <span>{dest.name}</span>
                    </button>
                  );
                })}
                {pins.map((pin) => {
                  const active = selectedPin?.id === pin.id;
                  return (
                    <button
                      key={pin.id}
                      type="button"
                      onClick={() => handleSelectPin(pin)}
                      className={cn(
                        'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                        active
                          ? 'border-emerald-400 bg-emerald-400/20 text-white'
                          : 'border-white/10 bg-white/5 text-slate-200 hover:border-cyan-400/40'
                      )}
                    >
                      <Pin className="h-3 w-3" style={{ color: pin.color }} />
                      <span>{pin.title}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Shared Pin Composer Modal */}
      {composerOpen && draftCoords && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Drop Shared Multiverse Pin"
        >
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#08142a] p-5 text-white shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-white">Drop Shared Location Pin</h2>
                <p className="mt-0.5 font-mono text-[11px] text-cyan-300">
                  {formatCoords(draftCoords.lat, draftCoords.lng)}
                  {draftCoords.destinationName ? ` · ${draftCoords.destinationName}` : ''}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close composer"
                onClick={() => setComposerOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreatePinSubmit} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Pin Title *
                </label>
                <Input
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  maxLength={80}
                  placeholder="e.g., Sunset Point Meet-up"
                  required
                  className="border-white/15 bg-white/5 text-sm text-white placeholder:text-slate-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Category
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    Object.keys(PIN_CATEGORY_META) as MultiversePinCategory[]
                  ).map((cat) => {
                    const meta = PIN_CATEGORY_META[cat];
                    const active = draftCategory === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setDraftCategory(cat)}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors',
                          active
                            ? 'border-cyan-400 bg-cyan-500/20 text-white'
                            : 'border-white/10 bg-white/5 text-slate-300 hover:border-white/25'
                        )}
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: meta.color }}
                        />
                        {meta.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Notes for the group
                </label>
                <textarea
                  value={draftDescription}
                  onChange={(e) => setDraftDescription(e.target.value)}
                  maxLength={500}
                  rows={3}
                  placeholder="Why should everyone check this place out?"
                  className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                />
              </div>

              {pinError && (
                <p className="rounded-lg border border-rose-400/35 bg-rose-500/15 px-3 py-1.5 text-xs text-rose-200">
                  {pinError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setComposerOpen(false)}
                  className="border-white/15 bg-white/5 text-xs text-slate-200 hover:bg-white/10"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={mutating}
                  className="bg-cyan-400 text-xs font-semibold text-slate-950 hover:bg-cyan-300"
                >
                  {mutating ? 'Saving...' : 'Save Shared Pin'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Ephemeral Action Toast */}
      {pinToast && (
        <div className="pointer-events-none fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full border border-cyan-400/40 bg-[#07152c]/95 px-4 py-2 text-xs font-medium text-cyan-100 shadow-xl backdrop-blur-xl">
          {pinToast}
        </div>
      )}
    </div>
  );
}
