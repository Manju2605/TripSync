'use client';

import React, { Component, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, Line, OrbitControls, Stars } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { MultiverseDestination } from '@/features/multiverse/types';
import { buildGreatCircleArc, latLngToCartesian } from '@/features/multiverse/utils/geo';
import { createMultiverseEarthTexture } from '@/features/multiverse/utils/globe-texture';

const GLOBE_RADIUS = 1.72;

interface MultiverseGlobeCanvasProps {
  destinations: MultiverseDestination[];
  selectedDestination: MultiverseDestination | null;
  originDestination?: MultiverseDestination;
  primaryDestination?: MultiverseDestination;
  cameraResetNonce: number;
  onSelectDestination: (dest: MultiverseDestination) => void;
  onWebGLError: () => void;
}

class WebGLErrorBoundary extends Component<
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

function AtmosphereHalo() {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          glowColor: { value: new THREE.Color('#22d3ee') },
        },
        vertexShader: `
          varying vec3 vNormal;
          void main() {
            vNormal = normalize(normalMatrix * normal);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 glowColor;
          varying vec3 vNormal;
          void main() {
            float intensity = pow(0.68 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 3.2);
            gl_FragColor = vec4(glowColor, 1.0) * intensity * 0.65;
          }
        `,
        blending: THREE.AdditiveBlending,
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
      }),
    []
  );

  useEffect(() => {
    return () => material.dispose();
  }, [material]);

  return (
    <mesh scale={[1.13, 1.13, 1.13]}>
      <sphereGeometry args={[GLOBE_RADIUS, 48, 48]} />
      <primitive object={material} attach="material" />
    </mesh>
  );
}

function DestinationMarker({
  dest,
  selected,
  onSelect,
}: {
  dest: MultiverseDestination;
  selected: boolean;
  onSelect: (d: MultiverseDestination) => void;
}) {
  const [hovered, setHovered] = useState(false);
  const ringRef = useRef<THREE.Mesh>(null);

  const surfacePos = useMemo(
    () => latLngToCartesian(dest.lat, dest.lng, GLOBE_RADIUS + 0.025),
    [dest.lat, dest.lng]
  );

  const quaternion = useMemo(() => {
    const normal = new THREE.Vector3(...surfacePos).normalize();
    const q = new THREE.Quaternion();
    q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    return q;
  }, [surfacePos]);

  useFrame(({ clock }) => {
    if (!ringRef.current) return;
    const t = clock.getElapsedTime();
    const base = selected ? 1.35 : 1.0;
    const pulse = base + Math.sin(t * 2.8 + dest.lat) * 0.22;
    ringRef.current.scale.set(pulse, pulse, 1);
  });

  const isTripAnchor = dest.kind === 'trip_destination' || dest.kind === 'trip_origin';
  const dotSize = selected ? 0.055 : isTripAnchor ? 0.048 : 0.036;

  return (
    <group position={surfacePos}>
      {/* Pulse Ring aligned to surface tangent */}
      <mesh ref={ringRef} quaternion={quaternion}>
        <ringGeometry args={[dotSize * 1.25, dotSize * 1.95, 24]} />
        <meshBasicMaterial
          color={dest.accentColor}
          transparent
          opacity={selected ? 0.9 : 0.45}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Beacon Core */}
      <mesh
        onClick={(e) => {
          e.stopPropagation();
          onSelect(dest);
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
        <sphereGeometry args={[dotSize, 16, 16]} />
        <meshStandardMaterial
          color={selected ? '#ffffff' : dest.accentColor}
          emissive={dest.accentColor}
          emissiveIntensity={selected ? 2.1 : isTripAnchor ? 1.4 : 0.9}
          roughness={0.2}
          metalness={0.1}
        />
      </mesh>

      {(hovered || selected || isTripAnchor) && (
        <Html
          distanceFactor={5.2}
          position={[0, dotSize * 2.1, 0]}
          center
          style={{ pointerEvents: 'none' }}
        >
          <div
            className={`whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-semibold backdrop-blur-md transition-all ${
              selected
                ? 'border-cyan-300 bg-cyan-500/30 text-white shadow-[0_0_14px_rgba(34,211,238,0.5)]'
                : isTripAnchor
                  ? 'border-sky-300/60 bg-[#071326]/90 text-sky-200'
                  : 'border-white/20 bg-[#071326]/85 text-slate-200'
            }`}
          >
            {dest.name}
          </div>
        </Html>
      )}
    </group>
  );
}

function CameraTransitionRig({
  selectedDestination,
  cameraResetNonce,
  isUserDragging,
  controlsRef,
}: {
  selectedDestination: MultiverseDestination | null;
  cameraResetNonce: number;
  isUserDragging: boolean;
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
}) {
  const { camera } = useThree();
  const targetCamPos = useRef<THREE.Vector3 | null>(null);

  useEffect(() => {
    if (!selectedDestination) return;
    const distance =
      selectedDestination.kind === 'trip_destination' ||
      selectedDestination.kind === 'trip_origin'
        ? 3.7
        : 3.9;
    const [x, y, z] = latLngToCartesian(
      selectedDestination.lat,
      selectedDestination.lng,
      distance
    );
    targetCamPos.current = new THREE.Vector3(x, y, z);
  }, [selectedDestination]);

  useEffect(() => {
    if (cameraResetNonce === 0) return;
    targetCamPos.current = new THREE.Vector3(0.4, 1.35, 4.9);
  }, [cameraResetNonce]);

  useFrame((_, delta) => {
    if (isUserDragging) {
      targetCamPos.current = null;
      return;
    }
    if (!targetCamPos.current) return;

    const alpha = Math.min(1, delta * 3.4);
    camera.position.lerp(targetCamPos.current, alpha);
    controlsRef.current?.update();

    if (camera.position.distanceTo(targetCamPos.current) < 0.03) {
      targetCamPos.current = null;
    }
  });

  return null;
}

function MultiverseScene({
  destinations,
  selectedDestination,
  originDestination,
  primaryDestination,
  cameraResetNonce,
  onSelectDestination,
}: Omit<MultiverseGlobeCanvasProps, 'onWebGLError'>) {
  const earthTexture = useMemo(() => createMultiverseEarthTexture(), []);
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    return () => {
      earthTexture.dispose();
    };
  }, [earthTexture]);

  const routeArc = useMemo(() => {
    if (!originDestination || !primaryDestination) return null;
    return buildGreatCircleArc(
      originDestination.lat,
      originDestination.lng,
      primaryDestination.lat,
      primaryDestination.lng,
      GLOBE_RADIUS + 0.02,
      0.24,
      56
    );
  }, [originDestination, primaryDestination]);

  return (
    <>
      <color attach="background" args={['#030816']} />
      <ambientLight intensity={0.75} color="#b9d9ff" />
      <directionalLight position={[6, 4, 5]} intensity={1.45} color="#ffffff" />
      <pointLight position={[-6, -3, -5]} intensity={0.7} color="#22d3ee" />

      <Stars radius={55} depth={35} count={1800} factor={3.2} saturation={0.2} fade speed={0.4} />

      <group>
        {/* Earth Sphere */}
        <mesh>
          <sphereGeometry args={[GLOBE_RADIUS, 64, 64]} />
          <meshStandardMaterial
            map={earthTexture}
            roughness={0.78}
            metalness={0.14}
            emissive="#071a33"
            emissiveIntensity={0.35}
          />
        </mesh>

        {/* Subtle Orbital Halo Ring */}
        <mesh rotation={[Math.PI / 2.35, 0.18, 0]}>
          <ringGeometry args={[GLOBE_RADIUS + 0.42, GLOBE_RADIUS + 0.435, 96]} />
          <meshBasicMaterial
            color="#38bdf8"
            transparent
            opacity={0.16}
            side={THREE.DoubleSide}
          />
        </mesh>

        <AtmosphereHalo />

        {/* Great-Circle Route Arc between Origin and Trip Destination */}
        {routeArc && (
          <Line
            points={routeArc}
            color="#22d3ee"
            lineWidth={2}
            transparent
            opacity={0.85}
          />
        )}

        {/* Destination Markers */}
        {destinations.map((dest) => (
          <DestinationMarker
            key={dest.id}
            dest={dest}
            selected={selectedDestination?.id === dest.id}
            onSelect={onSelectDestination}
          />
        ))}
      </group>

      <OrbitControls
        ref={controlsRef}
        enablePan={false}
        enableDamping
        dampingFactor={0.07}
        minDistance={2.55}
        maxDistance={7.5}
        rotateSpeed={0.65}
        zoomSpeed={0.8}
        autoRotate={!selectedDestination && !isDragging}
        autoRotateSpeed={0.35}
        onStart={() => setIsDragging(true)}
        onEnd={() => setIsDragging(false)}
      />

      <CameraTransitionRig
        selectedDestination={selectedDestination}
        cameraResetNonce={cameraResetNonce}
        isUserDragging={isDragging}
        controlsRef={controlsRef}
      />
    </>
  );
}

export function MultiverseGlobeCanvas(props: MultiverseGlobeCanvasProps) {
  const { glCleanup } = useMemo(() => {
    const holder: { renderer: THREE.WebGLRenderer | null } = { renderer: null };
    return {
      glCleanup: {
        set: (r: THREE.WebGLRenderer) => {
          holder.renderer = r;
        },
        dispose: () => {
          try {
            holder.renderer?.dispose();
          } catch {
            // Ignore disposal issues
          }
          holder.renderer = null;
        },
      },
    };
  }, []);

  useEffect(() => {
    return () => {
      glCleanup.dispose();
      document.body.style.cursor = 'auto';
    };
  }, [glCleanup]);

  return (
    <WebGLErrorBoundary onError={props.onWebGLError}>
      <Canvas
        dpr={[1, 2]}
        camera={{ position: [0.4, 1.35, 4.9], fov: 42 }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
        onCreated={({ gl }) => {
          glCleanup.set(gl);
        }}
        className="h-full w-full"
      >
        <MultiverseScene
          destinations={props.destinations}
          selectedDestination={props.selectedDestination}
          originDestination={props.originDestination}
          primaryDestination={props.primaryDestination}
          cameraResetNonce={props.cameraResetNonce}
          onSelectDestination={props.onSelectDestination}
        />
      </Canvas>
    </WebGLErrorBoundary>
  );
}
