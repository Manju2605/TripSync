'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { toast } from 'sonner';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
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

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const channelRef = useRef<any>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const isPresentingRef = useRef(false);
  const presenterPeersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const viewerPeerRef = useRef<RTCPeerConnection | null>(null);

  const cleanupViewerPeer = useCallback(() => {
    try {
      viewerPeerRef.current?.close();
    } catch {
      // Ignore close errors
    }
    viewerPeerRef.current = null;
    setRemoteStream(null);
  }, []);

  const stopScreenShare = useCallback(
    (notify = true) => {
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

      isPresentingRef.current = false;
      setIsPresenting(false);
      setLocalStream(null);
      setPresenterId((prev) => (prev === userId ? null : prev));
      setPresenterName((prev) => (presenterId === userId ? null : prev));

      if (notify && channelRef.current && userId) {
        channelRef.current.send({
          type: 'broadcast',
          event: 'presenter-stopped',
          payload: { presenterId: userId },
        });
      }
    },
    [userId, presenterId]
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
    if (!navigator.mediaDevices?.getDisplayMedia) {
      toast.error('Screen sharing is not supported on this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 30 } },
        audio: true,
      });

      // Clean up any viewer connection if user starts presenting
      cleanupViewerPeer();

      localStreamRef.current = stream;
      isPresentingRef.current = true;
      setLocalStream(stream);
      setIsPresenting(true);
      setPresenterId(userId);
      setPresenterName(userName);

      // Handle native browser "Stop sharing" button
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

        pc.ontrack = (event) => {
          const [stream] = event.streams;
          if (stream) {
            setRemoteStream(stream);
          }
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
          } catch {
            // Ignore
          }
        }
      })
      .on('broadcast', { event: 'ice-candidate' }, async ({ payload }) => {
        if (!payload || payload.to !== userId || !payload.candidate) return;
        const targetPc = isPresentingRef.current
          ? presenterPeersRef.current.get(payload.from)
          : viewerPeerRef.current;
        if (targetPc) {
          try {
            await targetPc.addIceCandidate(new RTCIceCandidate(payload.candidate));
          } catch {
            // Ignore late ICE candidates
          }
        }
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          // Announce readiness in case a presenter is already sharing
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

  return {
    isPresenting,
    presenterId,
    presenterName,
    localStream,
    remoteStream,
    startScreenShare,
    stopScreenShare,
  };
}
