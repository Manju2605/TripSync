'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { toast } from 'sonner';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { isCapacitorAndroid } from '@/lib/native/platform';
import {
  startNativeAndroidScreenShare,
  type NativeScreenShareSession,
} from '@/lib/native/screen-share';

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ],
};

interface UseScreenShareOptions {
  roomId: string | undefined;
  userId: string | undefined;
  userName: string;
}

export function useScreenShare({ roomId, userId, userName }: UseScreenShareOptions) {
  const [isPresenting, setIsPresenting] = useState(false);
  const [presenterId, setPresenterId] = useState<string | null>(null);
  const [presenterName, setPresenterName] = useState<string | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [fallbackFrameUrl, setFallbackFrameUrl] = useState<string | null>(null);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const channelRef = useRef<any>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const isPresentingRef = useRef(false);
  const presenterIdRef = useRef<string | null>(null);
  const presenterPeersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const viewerPeerRef = useRef<RTCPeerConnection | null>(null);
  const pendingViewerIceRef = useRef<RTCIceCandidateInit[]>([]);
  const pendingPresenterIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const nativeSessionRef = useRef<NativeScreenShareSession | null>(null);
  const fallbackTimerRef = useRef<number | null>(null);

  const cleanupViewerPeer = useCallback(() => {
    try {
      viewerPeerRef.current?.close();
    } catch {
      // Ignore close errors
    }
    viewerPeerRef.current = null;
    pendingViewerIceRef.current = [];
    setRemoteStream(null);
    setFallbackFrameUrl(null);
  }, []);

  const stopScreenShare = useCallback(
    (notify = true) => {
      if (fallbackTimerRef.current !== null) {
        window.clearInterval(fallbackTimerRef.current);
        fallbackTimerRef.current = null;
      }
      if (nativeSessionRef.current) {
        const session = nativeSessionRef.current;
        nativeSessionRef.current = null;
        void session.stop();
      }
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
      }
      presenterPeersRef.current.forEach((pc) => {
        try {
          pc.close();
        } catch {
          // Ignore close errors
        }
      });
      presenterPeersRef.current.clear();
      pendingPresenterIceRef.current.clear();

      isPresentingRef.current = false;
      setIsPresenting(false);
      setLocalStream(null);

      if (presenterIdRef.current === userId) {
        presenterIdRef.current = null;
        setPresenterId(null);
        setPresenterName(null);
      }

      if (notify && channelRef.current && userId) {
        channelRef.current.send({
          type: 'broadcast',
          event: 'presenter-stopped',
          payload: { presenterId: userId },
        });
      }
    },
    [userId]
  );

  const createOfferForViewer = useCallback(
    async (viewerId: string) => {
      const stream = localStreamRef.current;
      const channel = channelRef.current;
      if (!stream || !channel || !userId) return;

      const existing = presenterPeersRef.current.get(viewerId);
      if (existing) {
        try {
          existing.close();
        } catch {
          // Ignore
        }
      }

      const pc = new RTCPeerConnection(ICE_SERVERS);
      presenterPeersRef.current.set(viewerId, pc);
      pendingPresenterIceRef.current.set(viewerId, []);

      stream.getTracks().forEach((track) => {
        pc.addTrack(track, stream);
      });

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          channel.send({
            type: 'broadcast',
            event: 'ice-candidate',
            payload: { from: userId, to: viewerId, candidate: event.candidate.toJSON() },
          });
        }
      };

      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        channel.send({
          type: 'broadcast',
          event: 'webrtc-offer',
          payload: { from: userId, to: viewerId, sdp: offer },
        });
      } catch {
        // Ignore transient offer failure
      }
    },
    [userId]
  );

  const startScreenShare = useCallback(async () => {
    if (!roomId || !userId) return;
    const isAndroidApp = isCapacitorAndroid();
    if (!isAndroidApp && !navigator.mediaDevices?.getDisplayMedia) {
      toast.error('Screen sharing is not supported on this browser.');
      return;
    }

    try {
      let stream: MediaStream;
      if (isAndroidApp) {
        const nativeSession = await startNativeAndroidScreenShare(() => {
          stopScreenShare(true);
          toast.info('Screen sharing stopped.');
        });
        if (!nativeSession) {
          toast.error('Could not start Android screen sharing.');
          return;
        }
        nativeSessionRef.current = nativeSession;
        stream = nativeSession.stream;
      } else {
        stream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: { ideal: 30 } },
          audio: true,
        });
      }

      cleanupViewerPeer();

      localStreamRef.current = stream;
      isPresentingRef.current = true;
      presenterIdRef.current = userId;
      setLocalStream(stream);
      setIsPresenting(true);
      setPresenterId(userId);
      setPresenterName(userName);

      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          stopScreenShare(true);
          toast.info('Screen sharing stopped.');
        };
      }

      channelRef.current?.send({
        type: 'broadcast',
        event: 'presenter-started',
        payload: { presenterId: userId, presenterName: userName },
      });

      // Start lightweight frame-relay broadcaster so viewers behind strict mobile NATs never see a black screen
      if (fallbackTimerRef.current !== null) {
        window.clearInterval(fallbackTimerRef.current);
      }
      const snapVideo = document.createElement('video');
      snapVideo.muted = true;
      snapVideo.playsInline = true;
      snapVideo.srcObject = stream;
      void snapVideo.play().catch(() => {});
      const snapCanvas = document.createElement('canvas');
      const snapCtx = snapCanvas.getContext('2d');
      fallbackTimerRef.current = window.setInterval(() => {
        if (!isPresentingRef.current || !snapCtx || snapVideo.videoWidth === 0) return;
        const targetW = Math.min(640, snapVideo.videoWidth);
        const targetH = Math.max(
          180,
          Math.round((snapVideo.videoHeight / snapVideo.videoWidth) * targetW)
        );
        if (snapCanvas.width !== targetW || snapCanvas.height !== targetH) {
          snapCanvas.width = targetW;
          snapCanvas.height = targetH;
        }
        snapCtx.drawImage(snapVideo, 0, 0, targetW, targetH);
        const dataUrl = snapCanvas.toDataURL('image/jpeg', 0.52);
        channelRef.current?.send({
          type: 'broadcast',
          event: 'screen-frame',
          payload: { presenterId: userId, dataUrl },
        });
      }, 650);

      toast.success('Screen sharing is live for everyone in the room!');
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'NotAllowedError') {
        toast.info('Screen share cancelled.');
      } else {
        toast.error('Could not start screen sharing.');
      }
    }
  }, [roomId, userId, userName, cleanupViewerPeer, stopScreenShare]);

  useEffect(() => {
    if (!roomId || !userId || !isSupabaseConfigured()) return;

    const supabase = createClient();
    const channel = supabase.channel(`screen-share:${roomId}`, {
      config: { broadcast: { self: false } },
    });
    channelRef.current = channel;

    channel
      .on('broadcast', { event: 'presenter-started' }, ({ payload }) => {
        if (!payload?.presenterId || payload.presenterId === userId) return;
        presenterIdRef.current = payload.presenterId;
        setPresenterId(payload.presenterId);
        setPresenterName(payload.presenterName || 'Room Member');
        toast.info(`${payload.presenterName || 'Someone'} started sharing their screen.`);
        channel.send({
          type: 'broadcast',
          event: 'viewer-ready',
          payload: { viewerId: userId },
        });
      })
      .on('broadcast', { event: 'presenter-stopped' }, ({ payload }) => {
        if (payload?.presenterId) {
          cleanupViewerPeer();
          presenterIdRef.current = null;
          setPresenterId(null);
          setPresenterName(null);
        }
      })
      .on('broadcast', { event: 'viewer-ready' }, ({ payload }) => {
        if (isPresentingRef.current && payload?.viewerId && payload.viewerId !== userId) {
          createOfferForViewer(payload.viewerId);
        }
      })
      .on('broadcast', { event: 'webrtc-offer' }, async ({ payload }) => {
        if (!payload || payload.to !== userId) return;
        cleanupViewerPeer();

        const pc = new RTCPeerConnection(ICE_SERVERS);
        viewerPeerRef.current = pc;
        const inboundStream = new MediaStream();

        pc.ontrack = (event) => {
          if (event.track) {
            const existing = inboundStream.getTracks().some((t) => t.id === event.track.id);
            if (!existing) {
              inboundStream.addTrack(event.track);
            }
          }
          if (event.streams && event.streams[0]) {
            for (const t of event.streams[0].getTracks()) {
              if (!inboundStream.getTracks().some((et) => et.id === t.id)) {
                inboundStream.addTrack(t);
              }
            }
          }
          setRemoteStream(new MediaStream(inboundStream.getTracks()));
        };

        pc.onicecandidate = (event) => {
          if (event.candidate) {
            channel.send({
              type: 'broadcast',
              event: 'ice-candidate',
              payload: { from: userId, to: payload.from, candidate: event.candidate.toJSON() },
            });
          }
        };

        try {
          await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
          for (const cand of pendingViewerIceRef.current) {
            await pc.addIceCandidate(new RTCIceCandidate(cand));
          }
          pendingViewerIceRef.current = [];

          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          channel.send({
            type: 'broadcast',
            event: 'webrtc-answer',
            payload: { from: userId, to: payload.from, sdp: answer },
          });
        } catch {
          // Ignore SDP negotiation errors
        }
      })
      .on('broadcast', { event: 'webrtc-answer' }, async ({ payload }) => {
        if (!payload || payload.to !== userId) return;
        const pc = presenterPeersRef.current.get(payload.from);
        if (pc) {
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
            const queued = pendingPresenterIceRef.current.get(payload.from) || [];
            for (const cand of queued) {
              await pc.addIceCandidate(new RTCIceCandidate(cand));
            }
            pendingPresenterIceRef.current.set(payload.from, []);
          } catch {
            // Ignore
          }
        }
      })
      .on('broadcast', { event: 'ice-candidate' }, async ({ payload }) => {
        if (!payload || payload.to !== userId || !payload.candidate) return;
        if (isPresentingRef.current) {
          const pc = presenterPeersRef.current.get(payload.from);
          if (pc && pc.remoteDescription) {
            try {
              await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
            } catch {
              // Ignore
            }
          } else {
            const q = pendingPresenterIceRef.current.get(payload.from) || [];
            q.push(payload.candidate);
            pendingPresenterIceRef.current.set(payload.from, q);
          }
        } else {
          const pc = viewerPeerRef.current;
          if (pc && pc.remoteDescription) {
            try {
              await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
            } catch {
              // Ignore
            }
          } else {
            pendingViewerIceRef.current.push(payload.candidate);
          }
        }
      })
      .on('broadcast', { event: 'screen-frame' }, ({ payload }) => {
        if (!isPresentingRef.current && payload?.dataUrl) {
          setFallbackFrameUrl(payload.dataUrl);
        }
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          channel.send({
            type: 'broadcast',
            event: 'viewer-ready',
            payload: { viewerId: userId },
          });
        }
      });

    return () => {
      stopScreenShare(false);
      cleanupViewerPeer();
      supabase.removeChannel(channel);
      channelRef.current = null;
    };
  }, [roomId, userId, createOfferForViewer, cleanupViewerPeer, stopScreenShare]);

  const resyncScreenShare = useCallback(() => {
    if (!channelRef.current || !userId || isPresentingRef.current) return;
    channelRef.current.send({
      type: 'broadcast',
      event: 'viewer-ready',
      payload: { viewerId: userId },
    });
  }, [userId]);

  return {
    isPresenting,
    presenterId,
    presenterName,
    localStream,
    remoteStream,
    fallbackFrameUrl: isPresenting ? null : fallbackFrameUrl,
    startScreenShare,
    stopScreenShare,
    resyncScreenShare,
  };
}
