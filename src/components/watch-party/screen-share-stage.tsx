'use client';

import React, { useEffect, useRef } from 'react';
import { Loader2, MonitorOff, Radio } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

interface ScreenShareStageProps {
  isPresenting: boolean;
  presenterId: string | null;
  presenterName: string | null;
  stream: MediaStream | null;
  onStopSharing: () => void;
}

export function ScreenShareStage({
  isPresenting,
  presenterId,
  presenterName,
  stream,
  onStopSharing,
}: ScreenShareStageProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !stream) return;
    video.srcObject = stream;
    video.play().catch(() => {});
  }, [stream]);

  if (!stream && !presenterId) return null;

  return (
    <Card className="overflow-hidden border-accent/60 shadow-md">
      <div className="relative aspect-video w-full bg-black">
        {stream ? (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted={isPresenting}
            controls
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
        </div>
      </div>
      <CardContent className="flex flex-wrap items-center justify-between gap-3 p-3.5">
        <p className="text-xs font-medium text-muted-foreground">
          {isPresenting
            ? 'You are sharing your screen with everyone in this Watch Party.'
            : `${presenterName || 'Host'} is sharing their screen. Use player controls to unmute or go fullscreen.`}
        </p>
        {isPresenting && (
          <Button size="sm" variant="destructive" onClick={onStopSharing}>
            <MonitorOff className="h-4 w-4" /> Stop Sharing
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
