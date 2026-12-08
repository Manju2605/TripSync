'use client';

import React, { Component, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Html, OrbitControls, Stars } from '@react-three/drei';
import * as THREE from 'three';
import {
  ArrowLeft,
  BookmarkPlus,
  Compass,
  MapPin,
  Mountain,
  Building2,
  Waves,
  Landmark,
  Check,
} from 'lucide-react';
import type {
  DestinationBiome,
  MultiverseDestination,
  NearbyExplorationSpot,
} from '@/features/multiverse/types';
import { formatCoords } from '@/features/multiverse/utils/geo';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

interface MultiverseDestinationSceneProps {
  destination: MultiverseDestination;
  biome: DestinationBiome;
  nearbySpots: NearbyExplorationSpot[];
  webglSupported: boolean;
  onPinSpot: (spot: NearbyExplorationSpot) => void;
  onPinDestination: () => void;
  onReturnToGlobe: () => void;
  onWebGLError: () => void;
}

class SceneErrorBoundary extends Component<
  { onError: () => void; children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { onError: () => void; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

const BIOME_CONFIG: Record<
  DestinationBiome,
  { label: string; skyAccent: string; floorColor: string }
> = {
  coastal: {
    label: 'Coastal Sanctuary',
    skyAccent: '#22d3ee',
    floorColor: '#072a40',
  },
  alpine: {
    label: 'Alpine Highlands',
    skyAccent: '#38bdf8',
    floorColor: '#0d1b32',
  },
  metropolis: {
    label: 'Future Metropolis',
    skyAccent: '#818cf8',
    floorColor: '#0a1226',
  },
  heritage: {
    label: 'Heritage Citadel',
    skyAccent: '#f59e0b',
    floorColor: '#161428',
  },
};

function BiomeIcon({ biome }: { biome: DestinationBiome }) {
  switch (biome) {
    case 'coastal':
      return <Waves className="h-3.5 w-3.5 text-cyan-300" />;
    case 'alpine':
      return <Mountain className="h-3.5 w-3.5 text-sky-300" />;
    case 'metropolis':
      return <Building2 className="h-3.5 w-3.5 text-indigo-300" />;
    default:
      return <Landmark className="h-3.5 w-3.5 text-amber-300" />;
  }
}

function CoastalDiorama() {
  const waveRef = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    if (waveRef.current) {
      waveRef.current.position.y = -0.05 + Math.sin(clock.getElapsedTime() * 1.4) * 0.03;
    }
  });

  return (
    <group>
      {/* Glowing ocean disc */}
      <mesh ref={waveRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.05, 0]}>
        <circleGeometry args={[6.2, 64]} />
        <meshStandardMaterial
          color="#0a3854"
          emissive="#084c6e"
          emissiveIntensity={0.4}
          roughness={0.22}
          metalness={0.35}
        />
      </mesh>
      {/* Sandy island crescent */}
      <mesh position={[-0.2, 0.04, 0.2]} receiveShadow>
        <cylinderGeometry args={[2.1, 2.5, 0.18, 36]} />
        <meshStandardMaterial color="#c2a376" roughness={0.85} />
      </mesh>
      {/* Tropical lush knoll */}
      <mesh position={[-0.35, 0.2, 0.1]}>
        <cylinderGeometry args={[1.15, 1.55, 0.22, 24]} />
        <meshStandardMaterial color="#155e4b" roughness={0.8} />
      </mesh>
      {/* Lighthouse / coastal beacon */}
      <group position={[1.1, 0.45, -0.4]}>
        <mesh>
          <cylinderGeometry args={[0.1, 0.15, 0.8, 16]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.35} />
        </mesh>
        <mesh position={[0, 0.48, 0]}>
          <sphereGeometry args={[0.1, 16, 16]} />
          <meshStandardMaterial
            color="#ffffff"
            emissive="#22d3ee"
            emissiveIntensity={2.0}
          />
        </mesh>
      </group>
      {/* Procedural palms */}
      {[
        [-0.7, 0.35, 0.55],
        [-0.1, 0.35, -0.5],
        [-1.0, 0.3, -0.2],
      ].map(([px, py, pz], idx) => (
        <group key={idx} position={[px, py, pz]}>
          <mesh position={[0, 0.32, 0]}>
            <cylinderGeometry args={[0.04, 0.06, 0.65, 8]} />
            <meshStandardMaterial color="#784b2a" roughness={0.85} />
          </mesh>
          <mesh position={[0, 0.68, 0]}>
            <coneGeometry args={[0.32, 0.28, 7]} />
            <meshStandardMaterial color="#10b981" roughness={0.7} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function AlpineDiorama() {
  const peaks = [
    { pos: [0, 1.05, -0.4] as [number, number, number], r: 1.15, h: 2.1, cap: 0.72 },
    { pos: [-1.35, 0.72, 0.3] as [number, number, number], r: 0.88, h: 1.45, cap: 0.52 },
    { pos: [1.3, 0.82, 0.2] as [number, number, number], r: 0.95, h: 1.65, cap: 0.58 },
    { pos: [0.35, 0.55, 1.0] as [number, number, number], r: 0.68, h: 1.1, cap: 0.36 },
  ];

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]}>
        <circleGeometry args={[6.2, 64]} />
        <meshStandardMaterial color="#0b182e" roughness={0.85} />
      </mesh>

      {peaks.map((p, idx) => (
        <group key={idx} position={p.pos}>
          <mesh>
            <coneGeometry args={[p.r, p.h, 6]} />
            <meshStandardMaterial color="#2c415e" roughness={0.78} flatShading />
          </mesh>
          <mesh position={[0, p.h * 0.28, 0]}>
            <coneGeometry args={[p.r * 0.48, p.cap, 6]} />
            <meshStandardMaterial
              color="#e0f2fe"
              emissive="#38bdf8"
              emissiveIntensity={0.18}
              roughness={0.4}
              flatShading
            />
          </mesh>
        </group>
      ))}

      {/* Pine ring */}
      {[
        [-1.6, 0.22, -0.8],
        [-0.9, 0.22, 1.4],
        [0.95, 0.22, 1.35],
        [1.7, 0.22, -0.75],
      ].map(([x, y, z], i) => (
        <mesh key={i} position={[x, y, z]}>
          <coneGeometry args={[0.2, 0.55, 7]} />
          <meshStandardMaterial color="#0f766e" roughness={0.75} />
        </mesh>
      ))}
    </group>
  );
}

function MetropolisDiorama() {
  const towers = useMemo(
    () => [
      { x: 0, z: 0, w: 0.48, h: 2.1, accent: '#22d3ee' },
      { x: -0.75, z: -0.45, w: 0.38, h: 1.45, accent: '#818cf8' },
      { x: 0.8, z: -0.35, w: 0.42, h: 1.68, accent: '#38bdf8' },
      { x: -0.55, z: 0.72, w: 0.34, h: 1.2, accent: '#2dd4bf' },
      { x: 0.65, z: 0.68, w: 0.36, h: 1.32, accent: '#a78bfa' },
      { x: 1.35, z: 0.15, w: 0.3, h: 0.92, accent: '#38bdf8' },
      { x: -1.35, z: 0.2, w: 0.32, h: 1.05, accent: '#22d3ee' },
    ],
    []
  );

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]}>
        <circleGeometry args={[6.2, 64]} />
        <meshStandardMaterial color="#081124" roughness={0.55} metalness={0.4} />
      </mesh>
      <gridHelper args={[10, 20, '#1e3a5f', '#0f203b']} position={[0, 0.005, 0]} />

      {towers.map((t, i) => (
        <group key={i} position={[t.x, t.h / 2, t.z]}>
          <mesh>
            <boxGeometry args={[t.w, t.h, t.w]} />
            <meshStandardMaterial
              color="#111d35"
              metalness={0.65}
              roughness={0.22}
            />
          </mesh>
          <mesh position={[0, t.h / 2 + 0.04, 0]}>
            <boxGeometry args={[t.w * 0.72, 0.05, t.w * 0.72]} />
            <meshStandardMaterial
              color={t.accent}
              emissive={t.accent}
              emissiveIntensity={1.6}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function HeritageDiorama() {
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]}>
        <circleGeometry args={[6.2, 64]} />
        <meshStandardMaterial color="#141326" roughness={0.82} />
      </mesh>
      {/* Stepped courtyard plinth */}
      <mesh position={[0, 0.1, 0]}>
        <boxGeometry args={[2.6, 0.2, 2.6]} />
        <meshStandardMaterial color="#a67c52" roughness={0.75} />
      </mesh>
      <mesh position={[0, 0.28, 0]}>
        <boxGeometry args={[1.8, 0.18, 1.8]} />
        <meshStandardMaterial color="#c49a6c" roughness={0.7} />
      </mesh>
      {/* Central dome pavilion */}
      <mesh position={[0, 0.65, 0]}>
        <cylinderGeometry args={[0.52, 0.6, 0.56, 16]} />
        <meshStandardMaterial color="#d4af7a" roughness={0.65} />
      </mesh>
      <mesh position={[0, 1.02, 0]}>
        <sphereGeometry args={[0.5, 20, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial
          color="#f59e0b"
          emissive="#b45309"
          emissiveIntensity={0.35}
          roughness={0.4}
        />
      </mesh>
      {/* Four corner minarets / pillars */}
      {[
        [-0.95, 0.55, -0.95],
        [0.95, 0.55, -0.95],
        [-0.95, 0.55, 0.95],
        [0.95, 0.55, 0.95],
      ].map(([x, y, z], i) => (
        <group key={i} position={[x, y, z]}>
          <mesh>
            <cylinderGeometry args={[0.09, 0.12, 0.72, 12]} />
            <meshStandardMaterial color="#b98b5b" roughness={0.72} />
          </mesh>
          <mesh position={[0, 0.42, 0]}>
            <sphereGeometry args={[0.08, 12, 12]} />
            <meshStandardMaterial
              color="#fde68a"
              emissive="#fbbf24"
              emissiveIntensity={1.6}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function NearbySpotBeacon({
  spot,
  position,
  selected,
  onSelect,
}: {
  spot: NearbyExplorationSpot;
  position: [number, number, number];
  selected: boolean;
  onSelect: () => void;
}) {
  const orbRef = useRef<THREE.Mesh>(null);
  const [hovered, setHovered] = useState(false);

  useFrame(({ clock }) => {
    if (orbRef.current) {
      orbRef.current.position.y =
        0.55 + Math.sin(clock.getElapsedTime() * 2.2 + position[0]) * 0.08;
      orbRef.current.rotation.y = clock.getElapsedTime() * 1.2;
    }
  });

  return (
    <group position={position}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <ringGeometry args={[0.14, 0.22, 24]} />
        <meshBasicMaterial
          color={spot.accentColor}
          transparent
          opacity={selected ? 0.95 : 0.45}
          side={THREE.DoubleSide}
        />
      </mesh>

      <mesh position={[0, 0.26, 0]}>
        <cylinderGeometry args={[0.015, 0.015, 0.5, 8]} />
        <meshBasicMaterial color={spot.accentColor} transparent opacity={0.7} />
      </mesh>

      <mesh
        ref={orbRef}
        position={[0, 0.55, 0]}
        scale={selected ? 1.3 : hovered ? 1.15 : 1}
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          setHovered(false);
          document.body.style.cursor = 'auto';
        }}
      >
        <octahedronGeometry args={[0.16, 0]} />
        <meshStandardMaterial
          color={selected ? '#ffffff' : spot.accentColor}
          emissive={spot.accentColor}
          emissiveIntensity={selected ? 1.9 : 1.0}
          roughness={0.2}
        />
      </mesh>

      <Html position={[0, 0.92, 0]} center style={{ pointerEvents: 'none' }}>
        <div
          className={cn(
            'whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-semibold backdrop-blur-md',
            selected
              ? 'border-cyan-300 bg-cyan-500/35 text-white shadow-lg'
              : 'border-white/20 bg-[#050e20]/85 text-slate-200'
          )}
        >
          {spot.name}
        </div>
      </Html>
    </group>
  );
}

const SOURCE_LABELS: Record<NearbyExplorationSpot['source'], string> = {
  pin: 'Shared Pin',
  itinerary: 'Itinerary Stop',
  suggestion: 'Saved Place',
  highlight: 'Highlight',
};

export function MultiverseDestinationScene({
  destination,
  biome,
  nearbySpots,
  webglSupported,
  onPinSpot,
  onPinDestination,
  onReturnToGlobe,
  onWebGLError,
}: MultiverseDestinationSceneProps) {
  const [selectedSpotId, setSelectedSpotId] = useState<string | null>(
    nearbySpots[0]?.id ?? null
  );
  const [pinnedIds, setPinnedIds] = useState<Record<string, boolean>>({});
  const glCleanup = useMemo(() => {
    const holder: { renderer: THREE.WebGLRenderer | null } = { renderer: null };
    return {
      set: (r: THREE.WebGLRenderer) => {
        holder.renderer = r;
      },
      dispose: () => {
        try {
          holder.renderer?.dispose();
        } catch {
          // Ignore disposal errors
        }
        holder.renderer = null;
      },
    };
  }, []);

  useEffect(() => {
    return () => {
      glCleanup.dispose();
      document.body.style.cursor = 'auto';
    };
  }, [glCleanup]);

  const spotPositions = useMemo(() => {
    return nearbySpots.map((spot, idx): [number, number, number] => {
      const angle = (idx / Math.max(1, nearbySpots.length)) * Math.PI * 2 + 0.4;
      const radius = 2.6 + (idx % 3) * 0.65;
      return [Math.cos(angle) * radius, 0, Math.sin(angle) * radius];
    });
  }, [nearbySpots]);

  const selectedSpot =
    nearbySpots.find((s) => s.id === selectedSpotId) || nearbySpots[0] || null;
  const biomeMeta = BIOME_CONFIG[biome];

  return (
    <div className="relative flex h-full min-h-[500px] w-full flex-col bg-[#030816] lg:block">
      {/* 3D Procedural Destination Viewport or 2D Fallback */}
      <div className="relative h-[380px] w-full sm:h-[460px] lg:h-[calc(100vh-12rem)]">
        {webglSupported ? (
          <SceneErrorBoundary onError={onWebGLError}>
            <Canvas
              dpr={[1, 2]}
              camera={{ position: [4.2, 3.2, 5.2], fov: 45 }}
              gl={{ antialias: true, powerPreference: 'high-performance' }}
              onCreated={({ gl }) => glCleanup.set(gl)}
              className="h-full w-full"
            >
              <color attach="background" args={['#030816']} />
              <fog attach="fog" args={['#030816', 9, 20]} />
              <ambientLight intensity={0.7} color="#cfe4ff" />
              <directionalLight position={[5, 7, 4]} intensity={1.35} color="#ffffff" />
              <pointLight
                position={[-4, 3, -4]}
                intensity={1.1}
                color={biomeMeta.skyAccent}
              />

              <Stars radius={40} depth={25} count={1100} factor={2.8} fade speed={0.3} />

              {biome === 'coastal' && <CoastalDiorama />}
              {biome === 'alpine' && <AlpineDiorama />}
              {biome === 'metropolis' && <MetropolisDiorama />}
              {biome === 'heritage' && <HeritageDiorama />}

              {/* Outer glowing explorer boundary ring */}
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
                <ringGeometry args={[4.6, 4.65, 96]} />
                <meshBasicMaterial
                  color={biomeMeta.skyAccent}
                  transparent
                  opacity={0.35}
                  side={THREE.DoubleSide}
                />
              </mesh>

              {nearbySpots.map((spot, idx) => (
                <NearbySpotBeacon
                  key={spot.id}
                  spot={spot}
                  position={spotPositions[idx]}
                  selected={selectedSpot?.id === spot.id}
                  onSelect={() => setSelectedSpotId(spot.id)}
                />
              ))}

              <OrbitControls
                enablePan={false}
                minDistance={3.2}
                maxDistance={9.5}
                maxPolarAngle={Math.PI / 2.15}
                autoRotate={!selectedSpot}
                autoRotateSpeed={0.35}
              />
            </Canvas>
          </SceneErrorBoundary>
        ) : (
          <div className="flex h-full items-center justify-center bg-gradient-to-b from-[#061124] to-[#030816] p-6 text-center">
            <div className="max-w-md space-y-2">
              <BiomeIcon biome={biome} />
              <h3 className="text-lg font-bold text-white">{destination.name}</h3>
              <p className="text-xs text-slate-300">{destination.description}</p>
            </div>
          </div>
        )}

        {/* Top-left Return to Globe & Biome Header */}
        <div className="pointer-events-auto absolute left-4 top-4 z-20 flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            onClick={onReturnToGlobe}
            className="border border-cyan-400/40 bg-[#061226]/90 text-xs font-semibold text-white backdrop-blur-xl hover:bg-cyan-500/20"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-cyan-300" /> Return to 3D Globe
          </Button>
          <Badge className="gap-1.5 border-white/15 bg-[#061226]/85 px-2.5 py-1 text-[11px] text-slate-200 backdrop-blur-xl">
            <BiomeIcon biome={biome} />
            {biomeMeta.label}
          </Badge>
        </div>
      </div>

      {/* Right Glass Exploration Sidebar: Nearby Saved Locations & Quick Pin */}
      <aside className="z-20 m-3 flex max-h-[430px] flex-col rounded-2xl border border-white/15 bg-[#081327]/92 p-4 shadow-2xl backdrop-blur-xl lg:absolute lg:bottom-4 lg:right-4 lg:top-4 lg:m-0 lg:max-h-none lg:w-[360px]">
        <div className="flex items-start justify-between gap-2 border-b border-white/10 pb-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
              Destination Explorer
            </p>
            <h2 className="text-lg font-bold text-white">{destination.name}</h2>
            <p className="text-[11px] text-slate-400">
              {destination.region} · {formatCoords(destination.lat, destination.lng)}
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={onPinDestination}
            className="shrink-0 bg-cyan-400 text-[11px] font-semibold text-slate-950 hover:bg-cyan-300"
          >
            <BookmarkPlus className="h-3.5 w-3.5" /> Save Pin
          </Button>
        </div>

        <p className="mt-2.5 text-xs leading-relaxed text-slate-300">
          {destination.description}
        </p>

        <div className="mt-3 flex items-center justify-between text-[11px] font-semibold text-slate-300">
          <span className="flex items-center gap-1.5">
            <Compass className="h-3.5 w-3.5 text-cyan-400" />
            Nearby Saved & Curated Spots ({nearbySpots.length})
          </span>
        </div>

        <div className="mt-2 flex-1 space-y-2 overflow-y-auto pr-1">
          {nearbySpots.map((spot) => {
            const isSelected = selectedSpot?.id === spot.id;
            const isPinnedHere = spot.source === 'pin' || Boolean(pinnedIds[spot.id]);
            return (
              <div
                key={spot.id}
                onClick={() => setSelectedSpotId(spot.id)}
                className={cn(
                  'cursor-pointer rounded-xl border p-2.5 transition-all',
                  isSelected
                    ? 'border-cyan-400/65 bg-cyan-500/15'
                    : 'border-white/10 bg-white/[0.03] hover:border-white/25 hover:bg-white/[0.06]'
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: spot.accentColor }}
                      />
                      <span className="truncate text-xs font-semibold text-white">
                        {spot.name}
                      </span>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-400">
                      {spot.subtitle}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[9px] text-slate-300">
                    {SOURCE_LABELS[spot.source]}
                  </span>
                </div>

                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1 font-mono text-[10px] text-slate-400">
                    <MapPin className="h-2.5 w-2.5 text-cyan-300" />
                    {spot.distanceKm} km away
                  </span>

                  {!isPinnedHere ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPinnedIds((prev) => ({ ...prev, [spot.id]: true }));
                        onPinSpot(spot);
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-cyan-400/35 bg-cyan-400/15 px-2 py-0.5 text-[10px] font-semibold text-cyan-200 hover:bg-cyan-400/25"
                    >
                      <BookmarkPlus className="h-3 w-3" /> Pin to Shared
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-300">
                      <Check className="h-3 w-3" /> In Shared Pins
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </aside>
    </div>
  );
}
