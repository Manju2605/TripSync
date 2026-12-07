'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  RotateCcw,
  X,
  Loader2,
  AlertCircle,
  Sparkles,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

export interface VideoChapter {
  number: string;
  title: string;
  time: number;
  endTime: number;
}

/**
 * Exact storyboard chapter timestamps derived from /public/videos/how-tripsync-works.mp4 (24fps, 10.0s).
 */
export const HOW_IT_WORKS_CHAPTERS: VideoChapter[] = [
  { number: '01', title: 'Create Your Trip', time: 1.1, endTime: 2.4 },
  { number: '02', title: 'Explore Destinations', time: 2.4, endTime: 3.5 },
  { number: '03', title: 'Plan Together', time: 3.5, endTime: 4.9 },
  { number: '04', title: 'Split Expenses', time: 4.9, endTime: 7.7 },
  { number: '05', title: 'Share Memories', time: 7.7, endTime: 10.0 },
];

interface HowItWorksModalProps {
  open: boolean;
  onClose: () => void;
}

function formatSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function HowItWorksModal({ open, onClose }: HowItWorksModalProps) {
  const prefersReduced = useReducedMotion();
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isEnded, setIsEnded] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(10);
  const [bufferedPct, setBufferedPct] = useState(0);
  const [volume, setVolume] = useState(0.9);
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Lock background scroll while modal is open
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  // Start playback on open (triggered directly by user CTA click) and clean up on close
  useEffect(() => {
    const video = videoRef.current;
    if (!open) {
      if (video) {
        video.pause();
        video.currentTime = 0;
      }
      setIsPlaying(false);
      setIsEnded(false);
      setCurrentTime(0);
      setIsBuffering(false);
      return;
    }

    setHasError(false);
    setIsEnded(false);
    closeButtonRef.current?.focus();

    if (video) {
      video.currentTime = 0;
      video.volume = volume;
      video.muted = muted;
      const playPromise = video.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          // If browser blocks unmuted playback, pause cleanly rather than forcing sound errors
          setIsPlaying(false);
        });
      }
    }
    // Intentionally run only when `open` toggles
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Track fullscreen changes
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video || hasError) return;
    if (video.ended || isEnded) {
      video.currentTime = 0;
      setIsEnded(false);
      video.play().catch(() => {});
      return;
    }
    if (video.paused) {
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  }, [hasError, isEnded]);

  const handleReplay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    setHasError(false);
    setIsEnded(false);
    video.currentTime = 0;
    video.play().catch(() => {});
  }, []);

  const handleSeek = useCallback((targetTime: number) => {
    const video = videoRef.current;
    if (!video) return;
    const clamped = Math.max(0, Math.min(duration || 10, targetTime));
    video.currentTime = clamped;
    setCurrentTime(clamped);
    setIsEnded(false);
  }, [duration]);

  const handleChapterClick = useCallback(
    (chapter: VideoChapter) => {
      const video = videoRef.current;
      if (!video) return;
      const target = Math.min(chapter.time, Math.max(0, (duration || 10) - 0.1));
      video.currentTime = target;
      setCurrentTime(target);
      setIsEnded(false);
      video.play().catch(() => {});
    },
    [duration]
  );

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    const nextMuted = !muted;
    setMuted(nextMuted);
    if (video) video.muted = nextMuted;
  }, [muted]);

  const handleVolumeChange = useCallback((nextVal: number) => {
    const video = videoRef.current;
    const clamped = Math.max(0, Math.min(1, nextVal));
    setVolume(clamped);
    const shouldMute = clamped === 0;
    setMuted(shouldMute);
    if (video) {
      video.volume = clamped;
      video.muted = shouldMute;
    }
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const target = containerRef.current;
    if (!target) return;
    try {
      if (!document.fullscreenElement) {
        await target.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fallback to native video fullscreen if container request fails
      try {
        await videoRef.current?.requestFullscreen?.();
      } catch {
        // Ignore if unsupported
      }
    }
  }, []);

  // Keyboard shortcuts while modal is open
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (document.fullscreenElement) return;
        e.preventDefault();
        onClose();
      } else if (e.key === ' ' || e.key.toLowerCase() === 'k') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'BUTTON') return;
        e.preventDefault();
        togglePlay();
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        toggleMute();
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key === 'ArrowLeft') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT') return;
        e.preventDefault();
        handleSeek(currentTime - 1.5);
      } else if (e.key === 'ArrowRight') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT') return;
        e.preventDefault();
        handleSeek(currentTime + 1.5);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, togglePlay, toggleMute, toggleFullscreen, handleSeek, currentTime]);

  const activeChapterIndex = useMemo(() => {
    if (currentTime < HOW_IT_WORKS_CHAPTERS[0].time) return -1;
    for (let i = HOW_IT_WORKS_CHAPTERS.length - 1; i >= 0; i--) {
      if (currentTime >= HOW_IT_WORKS_CHAPTERS[i].time - 0.08) {
        return i;
      }
    }
    return 0;
  }, [currentTime]);

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby="how-tripsync-works-title"
          initial={prefersReduced ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={prefersReduced ? undefined : { opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#030916]/85 p-3 backdrop-blur-md sm:p-6"
        >
          <motion.div
            initial={prefersReduced ? false : { opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={prefersReduced ? undefined : { opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            onClick={(e) => e.stopPropagation()}
            className="relative flex max-h-[92vh] w-full max-w-5xl flex-col overflow-y-auto rounded-2xl border border-white/15 bg-[#081326]/95 text-white shadow-[0_24px_80px_rgba(0,0,0,0.75)]"
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3.5 sm:px-6">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-400/30">
                  <Sparkles className="h-4 w-4" />
                </span>
                <div>
                  <h2 id="how-tripsync-works-title" className="text-sm font-bold sm:text-base">
                    How TripSync Works
                  </h2>
                  <p className="text-[11px] text-slate-300/80">
                    Plan trips, track shared expenses, and stay in sync in seconds
                  </p>
                </div>
              </div>

              <button
                ref={closeButtonRef}
                type="button"
                onClick={onClose}
                aria-label="Close How TripSync Works modal"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/5 text-slate-200 transition-colors hover:bg-white/15 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Video Player Stage */}
            <div className="p-3 sm:p-5">
              <div
                ref={containerRef}
                className="group relative overflow-hidden rounded-xl border border-white/10 bg-black shadow-xl"
              >
                <div className="relative aspect-video w-full bg-black">
                  <video
                    ref={videoRef}
                    src="/videos/how-tripsync-works.mp4"
                    poster="/videos/how-tripsync-works-poster.jpg"
                    preload="metadata"
                    playsInline
                    onClick={togglePlay}
                    onLoadStart={() => setIsBuffering(true)}
                    onCanPlay={() => setIsBuffering(false)}
                    onWaiting={() => setIsBuffering(true)}
                    onPlaying={() => {
                      setIsPlaying(true);
                      setIsEnded(false);
                      setIsBuffering(false);
                    }}
                    onPause={() => setIsPlaying(false)}
                    onEnded={() => {
                      setIsPlaying(false);
                      setIsEnded(true);
                    }}
                    onLoadedMetadata={(e) => {
                      const vid = e.currentTarget;
                      if (vid.duration && Number.isFinite(vid.duration)) {
                        setDuration(vid.duration);
                      }
                    }}
                    onTimeUpdate={(e) => {
                      const vid = e.currentTarget;
                      setCurrentTime(vid.currentTime);
                      if (vid.buffered.length > 0 && vid.duration > 0) {
                        const end = vid.buffered.end(vid.buffered.length - 1);
                        setBufferedPct(Math.min(100, (end / vid.duration) * 100));
                      }
                    }}
                    onError={() => {
                      setIsBuffering(false);
                      setHasError(true);
                    }}
                    className="h-full w-full cursor-pointer object-contain"
                  />

                  {/* Loading Spinner */}
                  {isBuffering && !hasError && (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/35">
                      <Loader2 className="h-10 w-10 animate-spin text-cyan-300" />
                    </div>
                  )}

                  {/* Error State */}
                  {hasError && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#071122]/95 p-6 text-center">
                      <AlertCircle className="h-9 w-9 text-rose-400" />
                      <div>
                        <p className="text-sm font-semibold">Unable to load explainer video</p>
                        <p className="mt-1 text-xs text-slate-300/80">
                          Please check your connection and try again.
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => {
                          setHasError(false);
                          videoRef.current?.load();
                          handleReplay();
                        }}
                        className="rounded-full bg-cyan-400 text-slate-950 hover:bg-cyan-300"
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Retry
                      </Button>
                    </div>
                  )}

                  {/* Center Play / Replay Overlay */}
                  {!hasError && !isPlaying && !isBuffering && (
                    <button
                      type="button"
                      onClick={togglePlay}
                      aria-label={isEnded ? 'Replay video' : 'Play video'}
                      className="absolute inset-0 flex items-center justify-center bg-black/30 transition-opacity hover:bg-black/20"
                    >
                      <span className="flex h-16 w-16 items-center justify-center rounded-full border border-cyan-300/50 bg-cyan-400/90 text-slate-950 shadow-[0_0_32px_rgba(34,211,238,0.55)] transition-transform hover:scale-105">
                        {isEnded ? (
                          <RotateCcw className="h-7 w-7" />
                        ) : (
                          <Play className="ml-0.5 h-7 w-7 fill-current" />
                        )}
                      </span>
                    </button>
                  )}
                </div>

                {/* Custom Controls Bar */}
                <div className="space-y-2 border-t border-white/10 bg-[#071122]/95 px-3.5 py-2.5 sm:px-4">
                  {/* Seek Bar with Chapter Markers */}
                  <div className="relative flex h-5 items-center">
                    <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                      <div
                        className="absolute inset-y-0 left-0 bg-white/25 transition-all"
                        style={{ width: `${bufferedPct}%` }}
                      />
                      <div
                        className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-cyan-400 to-teal-300"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                    {HOW_IT_WORKS_CHAPTERS.map((ch) => (
                      <span
                        key={ch.number}
                        style={{ left: `${(ch.time / (duration || 10)) * 100}%` }}
                        className="pointer-events-none absolute top-1/2 h-2.5 w-0.5 -translate-y-1/2 rounded-full bg-white/60"
                        aria-hidden="true"
                      />
                    ))}
                    <input
                      type="range"
                      min={0}
                      max={duration || 10}
                      step={0.05}
                      value={currentTime}
                      onChange={(e) => handleSeek(parseFloat(e.target.value))}
                      aria-label="Seek video timeline"
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    />
                  </div>

                  {/* Control Buttons Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 sm:gap-3">
                      <button
                        type="button"
                        onClick={togglePlay}
                        aria-label={isPlaying ? 'Pause' : 'Play'}
                        className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-white transition-colors hover:bg-cyan-400 hover:text-slate-950"
                      >
                        {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                      </button>

                      <button
                        type="button"
                        onClick={handleReplay}
                        aria-label="Replay video"
                        title="Replay"
                        className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/5 text-slate-200 transition-colors hover:bg-white/15 hover:text-white"
                      >
                        <RotateCcw className="h-4 w-4" />
                      </button>

                      {/* Volume */}
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={toggleMute}
                          aria-label={muted ? 'Unmute' : 'Mute'}
                          className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/5 text-slate-200 transition-colors hover:bg-white/15 hover:text-white"
                        >
                          {muted || volume === 0 ? (
                            <VolumeX className="h-4 w-4" />
                          ) : (
                            <Volume2 className="h-4 w-4" />
                          )}
                        </button>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={muted ? 0 : volume}
                          onChange={(e) => handleVolumeChange(parseFloat(e.target.value))}
                          aria-label="Volume"
                          className="hidden h-1 w-20 cursor-pointer accent-cyan-400 sm:block"
                        />
                      </div>

                      <span className="font-mono text-xs text-slate-300">
                        {formatSeconds(currentTime)} / {formatSeconds(duration)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      {activeChapterIndex >= 0 && (
                        <span className="hidden rounded-full bg-cyan-500/15 px-2.5 py-0.5 text-[11px] font-medium text-cyan-300 ring-1 ring-cyan-400/30 md:inline-block">
                          {HOW_IT_WORKS_CHAPTERS[activeChapterIndex].number} –{' '}
                          {HOW_IT_WORKS_CHAPTERS[activeChapterIndex].title}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={toggleFullscreen}
                        aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                        className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/5 text-slate-200 transition-colors hover:bg-white/15 hover:text-white"
                      >
                        {isFullscreen ? (
                          <Minimize2 className="h-4 w-4" />
                        ) : (
                          <Maximize2 className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Interactive Chapter Markers */}
              <div className="mt-4 space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Chapters
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
                  {HOW_IT_WORKS_CHAPTERS.map((ch, idx) => {
                    const isActive = idx === activeChapterIndex;
                    return (
                      <button
                        key={ch.number}
                        type="button"
                        onClick={() => handleChapterClick(ch)}
                        className={cn(
                          'flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition-all',
                          isActive
                            ? 'border-cyan-400/70 bg-cyan-400/15 text-white shadow-[0_0_18px_rgba(34,211,238,0.22)]'
                            : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-cyan-400/40 hover:bg-white/[0.07] hover:text-white'
                        )}
                      >
                        <div className="min-w-0">
                          <span
                            className={cn(
                              'block text-[10px] font-bold tracking-wider',
                              isActive ? 'text-cyan-300' : 'text-slate-400'
                            )}
                          >
                            {ch.number}
                          </span>
                          <span className="block truncate text-xs font-semibold">{ch.title}</span>
                        </div>
                        <span className="shrink-0 font-mono text-[10px] text-slate-400">
                          {ch.time.toFixed(1)}s
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
