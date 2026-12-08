'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { motion } from 'framer-motion';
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
} from 'lucide-react';
import { useAuth } from '@/components/providers';
import { useMultiverseMultiplayer } from '@/features/multiverse/hooks/useMultiverseMultiplayer';
import type {
  MultiverseActiveMember,
  MultiverseBuildResult,
  MultiverseDestination,
} from '@/features/multiverse/types';
import { formatCoords, haversineKm } from '@/features/multiverse/utils/geo';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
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
  const { trip, destinations, originDestination, primaryDestination } = data;

  const initialFocus = primaryDestination || destinations[0] || null;
  const [selected, setSelected] = useState<MultiverseDestination | null>(initialFocus);
  const [focusCoords, setFocusCoords] = useState<{
    lat: number;
    lng: number;
    nonce: number;
  } | null>(null);
  const [cameraResetNonce, setCameraResetNonce] = useState(0);
  const [webglSupported, setWebglSupported] = useState(true);
  const [use2DFallback, setUse2DFallback] = useState(false);

  useEffect(() => {
    const supported = detectWebGLSupport();
    setWebglSupported(supported);
    if (!supported) setUse2DFallback(true);
  }, []);

  const { status, remotePeers, selfPeer, feed, publishMove } = useMultiverseMultiplayer({
    tripId: trip.id,
    userId: user?.id,
    userName: profile?.full_name || user?.email?.split('@')[0] || 'Traveler',
    avatarUrl: profile?.avatar_url,
    activeMembers,
    initialLat: initialFocus?.lat ?? 17.385,
    initialLng: initialFocus?.lng ?? 78.4867,
    initialDestinationName: initialFocus?.name ?? null,
    enabled: Boolean(user?.id),
  });

  const handleSelectDestination = useCallback(
    (dest: MultiverseDestination) => {
      setSelected(dest);
      publishMove(dest.lat, dest.lng, dest.name);
    },
    [publishMove]
  );

  const handleCameraMove = useCallback(
    (lat: number, lng: number) => {
      publishMove(lat, lng, selected?.name ?? null);
    },
    [publishMove, selected?.name]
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
                TRIPSYNC MULTIVERSE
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
            </div>
            <p className="truncate text-[11px] text-slate-300/80">
              Explore the world together, even before the journey begins. ·{' '}
              <span className="text-cyan-200">{trip.name}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="border-white/15 bg-white/5 text-slate-200">
            <Users className="mr-1 h-3 w-3 text-cyan-300" />
            {activeMembers.length} trip member{activeMembers.length === 1 ? '' : 's'}
          </Badge>

          {webglSupported && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setUse2DFallback((v) => !v)}
              className="border-white/15 bg-white/5 text-xs text-slate-200 hover:bg-white/15 hover:text-white"
            >
              {use2DFallback ? 'Switch to 3D Globe' : '2D List Mode'}
            </Button>
          )}

          {!use2DFallback && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setSelected(null);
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

      {/* Main Stage */}
      <div className="relative flex flex-1 flex-col lg:block">
        {/* 3D Globe OR Accessible 2D Fallback */}
        <div className="relative h-[420px] w-full sm:h-[520px] lg:h-[calc(100vh-12rem)]">
          {!use2DFallback ? (
            <MultiverseGlobeCanvas
              destinations={destinations}
              selectedDestination={selected}
              originDestination={originDestination}
              primaryDestination={primaryDestination}
              peers={remotePeers}
              focusCoords={focusCoords}
              cameraResetNonce={cameraResetNonce}
              onSelectDestination={handleSelectDestination}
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
                    WebGL is unavailable on this device, so TripSync Multiverse switched to the
                    lightweight 2D destination explorer.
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
                            {viewingPeers.map((p) => p.name.split(' ')[0]).join(', ')} exploring
                          </span>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Online Explorers + Activity Feed Panel */}
          <div className="pointer-events-auto z-20 hidden w-64 space-y-2 lg:absolute lg:left-4 lg:top-4 lg:block">
            <div className="rounded-2xl border border-white/12 bg-[#061124]/85 p-3 backdrop-blur-xl">
              <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-slate-300">
                <span className="flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5 text-cyan-400" />
                  Online Explorers ({onlineExplorers.length})
                </span>
              </div>
              <div className="max-h-40 space-y-1.5 overflow-y-auto">
                {onlineExplorers.map((peer) => (
                  <button
                    key={peer.userId}
                    type="button"
                    onClick={() => {
                      if (!peer.isSelf) {
                        setFocusCoords({ lat: peer.lat, lng: peer.lng, nonce: Date.now() });
                      }
                    }}
                    className={cn(
                      'flex w-full items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-left text-xs transition-colors',
                      peer.isSelf
                        ? 'bg-white/[0.05] cursor-default'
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
                        <span
                          className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border border-[#061124] bg-emerald-400"
                        />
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

            {feed.length > 0 && (
              <div className="space-y-1 rounded-xl border border-white/10 bg-[#061124]/80 px-3 py-2 backdrop-blur-xl">
                {feed.slice(0, 2).map((ev) => (
                  <div key={ev.id} className="flex items-center gap-2 text-[10px] text-slate-300">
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

        {/* Selected Destination Glass Panel */}
        {selected && (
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
                style={{ backgroundColor: selected.accentColor, color: selected.accentColor }}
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

            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                size="sm"
                asChild
                className="flex-1 bg-cyan-400 text-xs font-semibold text-slate-950 hover:bg-cyan-300"
              >
                <Link href={`/explore?tripId=${trip.id}`}>
                  <Sparkles className="h-3.5 w-3.5" /> Explore Nearby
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
          </motion.aside>
        )}

        {/* Bottom Destination Quick-Jump Rail */}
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
          </div>
        </div>
      </div>
    </div>
  );
}
