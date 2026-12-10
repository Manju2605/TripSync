'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Loader2, MonitorOff, Radio, RefreshCw, Volume2 } from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

interface ScreenShareStageProps {
  isPresenting: boolean;
  presenterId: string | null;
  presenterName: string | null;
  stream: MediaStream | null;
  fallbackFrameUrl?: string | null;
  onStopSharing: () => void;
  onResyncStream?: () => void;
}

export function ScreenShareStage({
  isPresenting,
  presenterId,
  presenterName,
  stream,
  fallbackFrameUrl,
  onStopSharing,
  onResyncStream,
}: ScreenShareStageProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [viewerPaused, setViewerPaused] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [hasVideoFrame, setHasVideoFrame] = useState(false);
  const [needsUnmute, setNeedsUnmute] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !stream) {
      setHasVideoFrame(false);
      return;
    }
    video.srcObject = stream;
    setViewerPaused(false);
    setNeedsUnmute(false);
    video.muted = isPresenting;
    video.play().catch(() => {
      // Mobile browsers / Android WebView block unmuted autoplay — retry muted and offer Unmute button
      video.muted = true;
      setNeedsUnmute(true);
      video.play().catch(() => {});
    });
  }, [stream, isPresenting]);

  if (!stream && !presenterId && !fallbackFrameUrl) return null;

  const handleSyncToLive = async () => {
    setSyncing(true);
    try {
      const video = videoRef.current;
      const hasLiveTrack =
        Boolean(stream) && stream!.getTracks().some((t) => t.readyState === 'live');

      if (video && stream && hasLiveTrack) {
        // Re-binding srcObject discards any paused frame buffer and jumps to the live edge.
        video.srcObject = null;
        video.srcObject = stream;
        await video.play().catch(() => {});
        setViewerPaused(false);
        toast.success('Synced to live screen share!');
      } else {
        onResyncStream?.();
        toast.info('Reconnecting to live screen share...');
      }
    } finally {
      setTimeout(() => setSyncing(false), 400);
    }
  };

  return (
    <Card className="overflow-hidden border-accent/60 shadow-md">
      <div className="relative aspect-video w-full bg-black">
        {stream ? (
          <>
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted={isPresenting || needsUnmute}
              controls
              onLoadedData={() => {
                if ((videoRef.current?.videoWidth || 0) > 0) setHasVideoFrame(true);
              }}
              onResize={() => {
                if ((videoRef.current?.videoWidth || 0) > 0) setHasVideoFrame(true);
              }}
              onPause={() => {
                if (!isPresenting) setViewerPaused(true);
              }}
              onPlay={() => setViewerPaused(false)}
              className="h-full w-full object-contain"
            />
            {!isPresenting && !hasVideoFrame && fallbackFrameUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={fallbackFrameUrl}
                alt="Live shared screen"
                className="pointer-events-none absolute inset-0 h-full w-full object-contain"
              />
            )}
          </>
        ) : fallbackFrameUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={fallbackFrameUrl}
            alt="Live shared screen"
            className="h-full w-full object-contain"
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-white/80">
            <Loader2 className="h-8 w-8 animate-spin text-sky" />
            <p className="text-sm font-medium">
              Connecting to {presenterName || 'presenter'}&apos;s screen...
            </p>
          </div>
        )}
        <div className="absolute left-3 top-3 flex items-center gap-2">
          <Badge variant="destructive" className="gap-1.5 shadow-sm">
            <Radio className="h-3 w-3 animate-pulse" /> LIVE SCREEN SHARE
          </Badge>
          {!isPresenting && viewerPaused && (
            <Badge variant="secondary" className="bg-amber-500/90 text-slate-950 shadow-sm">
              Paused locally
            </Badge>
          )}
        </div>
      </div>
      <CardContent className="flex flex-wrap items-center justify-between gap-3 p-3.5">
        <p className="text-xs font-medium text-muted-foreground">
          {isPresenting
            ? 'You are sharing your screen with everyone in this Watch Party.'
            : viewerPaused
              ? 'Playback is paused on your screen. Click Sync to Live to catch up.'
              : `${presenterName || 'Host'} is sharing their screen. Use player controls to unmute or go fullscreen.`}
        </p>
        <div className="flex items-center gap-2">
          {!isPresenting && needsUnmute && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                if (videoRef.current) {
                  videoRef.current.muted = false;
                  void videoRef.current.play().catch(() => {});
                }
                setNeedsUnmute(false);
              }}
            >
              <Volume2 className="h-4 w-4" /> Unmute Audio
            </Button>
          )}
          {!isPresenting && (
            <Button
              size="sm"
              variant={viewerPaused ? 'accent' : 'outline'}
              disabled={syncing}
              onClick={handleSyncToLive}
            >
              <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
              Sync to Live
            </Button>
          )}
          {isPresenting && (
            <Button size="sm" variant="destructive" onClick={onStopSharing}>
              <MonitorOff className="h-4 w-4" /> Stop Sharing
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
