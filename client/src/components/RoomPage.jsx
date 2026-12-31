import React, { useEffect, useRef, useState, useCallback } from 'react';
import { io } from 'socket.io-client';
import { Volume2 } from 'lucide-react';
import { RTC_CONFIG } from '../utils/iceServers.js';
import { supportsScreenShare, supportsCameraShare } from '../utils/device.js';
import {
  STREAM_QUALITY_PRESETS,
  DEFAULT_QUALITY_ID,
} from '../utils/streamQuality.js';
import TopBar from './TopBar.jsx';
import ScreenShareStage from './ScreenShareStage.jsx';
import WatchPartyStage from './WatchPartyStage.jsx';
import Sidebar from './Sidebar.jsx';
import ControlBar from './ControlBar.jsx';
import ToastContainer from './Toast.jsx';
import VoiceOverlay from './VoiceOverlay.jsx';

const SERVER_URL = import.meta.env.VITE_SERVER_URL || undefined;

function RemoteAudioElement({ stream, deafened, onAutoplayBlocked }) {
  const audioRef = useRef(null);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream || null;
    }
    el.muted = deafened;
    if (stream) {
      el.play().catch(() => {
        onAutoplayBlocked?.();
      });
    }
  }, [stream, deafened, onAutoplayBlocked]);

  return <audio ref={audioRef} autoPlay playsInline className="hidden" />;
}

export default function RoomPage({ roomId, displayName, onLeave }) {
  // Core room state
  const [connected, setConnected] = useState(false);
  const [selfId, setSelfId] = useState(null);
  const [hostId, setHostId] = useState(null);
  const [mode, setMode] = useState('screen'); // 'screen' | 'watch'
  const [participants, setParticipants] = useState([]);
  const [messages, setMessages] = useState([]);
  const [sharerIds, setSharerIds] = useState([]);
  const [selectedSharerId, setSelectedSharerId] = useState(null);

  // Watch Party state
  const [watchState, setWatchState] = useState({
    url: '',
    type: null,
    title: '',
    playing: false,
    currentTime: 0,
    serverTime: Date.now(),
    updatedById: null,
    updatedByName: null,
    hostOnly: false,
    playbackRate: 1,
    lastAction: null,
    syncNonce: 0,
  });

  // Local media & UI state
  const [voiceJoined, setVoiceJoined] = useState(false);
  const [muted, setMuted] = useState(true);
  const [deafened, setDeafened] = useState(false);
  const [localScreenStream, setLocalScreenStream] = useState(null);
  const [localShareKind, setLocalShareKind] = useState(null); // 'screen' | 'camera' | null
  const [streamQuality, setStreamQuality] = useState(DEFAULT_QUALITY_ID);
  const [cameraFacing, setCameraFacing] = useState('environment');
  const [remoteScreenStreams, setRemoteScreenStreams] = useState({}); // { [sharerId]: MediaStream }
  const [remoteStreamVersion, setRemoteStreamVersion] = useState(0);
  const [remoteVoiceStreams, setRemoteVoiceStreams] = useState({}); // { [peerId]: MediaStream }
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);

  const streamQualityRef = useRef(DEFAULT_QUALITY_ID);
  streamQualityRef.current = streamQuality;

  const canScreenShare = supportsScreenShare();
  const canCameraShare = supportsCameraShare();

  // Layout state
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarTab, setSidebarTab] = useState('chat');
  const [unreadCount, setUnreadCount] = useState(0);
  const [theaterMode, setTheaterMode] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [toasts, setToasts] = useState([]);

  // Refs for WebRTC & Socket lifecycle (never stale in callbacks)
  const socketRef = useRef(null);
  const stageContainerRef = useRef(null);
  const participantsRef = useRef([]);
  const selfIdRef = useRef(null);
  const localVoiceStreamRef = useRef(null);
  const localScreenStreamRef = useRef(null);
  const mutedBeforeDeafenRef = useRef(false);
  const voiceStateRef = useRef({ voiceJoined: false, muted: true, deafened: false });
  const sidebarOpenRef = useRef(true);
  const sidebarTabRef = useRef('chat');
  const theaterModeRef = useRef(false);

  // Separate glare-free PeerConnection maps + ICE candidate queues
  const voicePeersRef = useRef(new Map()); // peerId -> RTCPeerConnection
  const voiceIceQueuesRef = useRef(new Map()); // peerId -> RTCIceCandidateInit[]
  const screenSendPeersRef = useRef(new Map()); // viewerId -> RTCPeerConnection
  const screenSendIceRef = useRef(new Map()); // viewerId -> RTCIceCandidateInit[]
  const screenRecvPeersRef = useRef(new Map()); // sharerId -> RTCPeerConnection
  const screenRecvIceRef = useRef(new Map()); // sharerId -> RTCIceCandidateInit[]
  const remoteScreenStreamObjsRef = useRef(new Map()); // sharerId -> persistent MediaStream (merges video + audio cleanly)

  // Speaking detection refs
  const audioCtxRef = useRef(null);
  const localVadTimerRef = useRef(null);
  const lastSpeakingRef = useRef(false);

  // Sync refs
  participantsRef.current = participants;
  selfIdRef.current = selfId;
  voiceStateRef.current = { voiceJoined, muted, deafened };
  sidebarOpenRef.current = sidebarOpen;
  sidebarTabRef.current = sidebarTab;
  theaterModeRef.current = theaterMode;

  const isHost = Boolean(selfId && hostId && selfId === hostId);
  const isSharing = Boolean(localScreenStream);
  const hostParticipant = participants.find((p) => p.id === hostId);

  // Toast helper
  const pushToast = useCallback((message, type = 'info', duration = 3500) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, duration);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Flush queued ICE candidates once remote description is set
  const flushIceQueue = useCallback(async (pc, queueMap, key) => {
    const queue = queueMap.get(key);
    if (!queue || !queue.length) return;
    queueMap.delete(key);
    for (const candidate of queue) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // ignore stale candidate
      }
    }
  }, []);

  // Close & cleanup individual peer connections
  const closeVoicePeer = useCallback((peerId) => {
    const pc = voicePeersRef.current.get(peerId);
    if (pc) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.close();
      voicePeersRef.current.delete(peerId);
    }
    voiceIceQueuesRef.current.delete(peerId);
    setRemoteVoiceStreams((prev) => {
      if (!(peerId in prev)) return prev;
      const next = { ...prev };
      delete next[peerId];
      return next;
    });
  }, []);

  const closeScreenSendPeer = useCallback((viewerId) => {
    const pc = screenSendPeersRef.current.get(viewerId);
    if (pc) {
      pc.onicecandidate = null;
      pc.close();
      screenSendPeersRef.current.delete(viewerId);
    }
    screenSendIceRef.current.delete(viewerId);
  }, []);

  const closeScreenRecvPeer = useCallback((sharerId) => {
    const pc = screenRecvPeersRef.current.get(sharerId);
    if (pc) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.close();
      screenRecvPeersRef.current.delete(sharerId);
    }
    screenRecvIceRef.current.delete(sharerId);
    remoteScreenStreamObjsRef.current.delete(sharerId);
    setRemoteScreenStreams((prev) => {
      if (!(sharerId in prev)) return prev;
      const next = { ...prev };
      delete next[sharerId];
      return next;
    });
    setRemoteStreamVersion((v) => v + 1);
  }, []);

  // Helper to get or create audio transceiver sender on a voice PC
  const attachLocalVoiceTrack = useCallback((pc, track) => {
    const audioTransceiver = pc
      .getTransceivers()
      .find((t) => t.receiver?.track?.kind === 'audio' || t.sender?.track?.kind === 'audio');
    if (audioTransceiver) {
      audioTransceiver.sender.replaceTrack(track).catch(() => {});
      return;
    }
    const audioSender = pc.getSenders().find((s) => s.track?.kind === 'audio');
    if (audioSender) {
      audioSender.replaceTrack(track).catch(() => {});
      return;
    }
    pc.addTransceiver(track || 'audio', { direction: 'sendrecv' });
  }, []);

  // Create a voice PeerConnection with a peer (always initiated by existing peer)
  const ensureVoicePeer = useCallback(
    async (peerId, shouldOffer) => {
      let pc = voicePeersRef.current.get(peerId);
      if (pc) return pc;

      pc = new RTCPeerConnection(RTC_CONFIG);
      voicePeersRef.current.set(peerId, pc);

      // Ensure a bidirectional audio transceiver is present (no renegotiation needed later!)
      const localTrack = localVoiceStreamRef.current?.getAudioTracks?.()[0] || null;
      if (shouldOffer) {
        if (localTrack) {
          pc.addTransceiver(localTrack, { direction: 'sendrecv' });
        } else {
          pc.addTransceiver('audio', { direction: 'sendrecv' });
        }
      }

      pc.onicecandidate = (event) => {
        if (event.candidate && socketRef.current) {
          socketRef.current.emit('webrtc:signal', {
            to: peerId,
            kind: 'voice',
            data: { type: 'candidate', candidate: event.candidate },
          });
        }
      };

      pc.ontrack = (event) => {
        const stream = event.streams?.[0] || new MediaStream([event.track]);
        setRemoteVoiceStreams((prev) => ({ ...prev, [peerId]: stream }));
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          if (voicePeersRef.current.get(peerId) === pc) {
            closeVoicePeer(peerId);
          }
        }
      };

      if (shouldOffer) {
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          socketRef.current?.emit('webrtc:signal', {
            to: peerId,
            kind: 'voice',
            data: { type: 'offer', sdp: pc.localDescription },
          });
        } catch (err) {
          console.error('[SyncStream] Voice offer failed:', err);
        }
      }

      return pc;
    },
    [closeVoicePeer]
  );

  // Apply adaptive WebRTC bitrate/FPS/scale settings to a sender peer connection
  const applyQualityToSenderPC = useCallback((pc, qualityId) => {
    const preset = STREAM_QUALITY_PRESETS[qualityId] || STREAM_QUALITY_PRESETS[DEFAULT_QUALITY_ID];
    const viewerCount = Math.max(1, screenSendPeersRef.current.size);
    // Gently share upload bandwidth when multiple friends watch simultaneously
    const multiViewerFactor = viewerCount >= 4 ? 0.65 : viewerCount >= 3 ? 0.8 : 1.0;
    const effectiveBitrate = Math.round(preset.maxBitrate * multiViewerFactor);

    pc.getSenders().forEach((sender) => {
      if (typeof sender.getParameters !== 'function') return;
      try {
        const params = sender.getParameters();
        if (sender.track?.kind === 'video') {
          params.degradationPreference = preset.degradationPreference;
          if (params.encodings && params.encodings[0]) {
            params.encodings[0].maxFramerate = preset.maxFramerate;
            params.encodings[0].maxBitrate = effectiveBitrate;
            params.encodings[0].scaleResolutionDownBy = preset.scaleResolutionDownBy || 1.0;
          }
        } else if (sender.track?.kind === 'audio') {
          if (params.encodings && params.encodings[0]) {
            params.encodings[0].maxBitrate = 96_000;
          }
        }
        sender.setParameters(params).catch(() => {});
      } catch {
        // browser may not support all parameters
      }
    });
  }, []);

  // Create an outgoing screen-share PeerConnection (sharer -> viewer)
  const sendScreenOfferTo = useCallback(
    async (viewerId) => {
      const stream = localScreenStreamRef.current;
      const myId = selfIdRef.current;
      if (!stream || !myId || viewerId === myId) return;

      // Replace any previous outgoing PC to this viewer
      closeScreenSendPeer(viewerId);

      const pc = new RTCPeerConnection(RTC_CONFIG);
      screenSendPeersRef.current.set(viewerId, pc);

      stream.getTracks().forEach((track) => {
        pc.addTrack(track, stream);
      });

      // Prefer hardware-friendly H.264 / VP8 codecs for lower CPU & smoother recovery
      try {
        const transceivers = pc.getTransceivers();
        const videoTransceiver = transceivers.find((t) => t.sender?.track?.kind === 'video');
        if (videoTransceiver && typeof videoTransceiver.setCodecPreferences === 'function' && RTCRtpSender.getCapabilities) {
          const caps = RTCRtpSender.getCapabilities('video');
          if (caps?.codecs?.length) {
            const preferred = [...caps.codecs].sort((a, b) => {
              const rank = (c) => {
                const m = (c.mimeType || '').toLowerCase();
                if (m.includes('h264')) return 0;
                if (m.includes('vp8')) return 1;
                if (m.includes('vp9')) return 2;
                return 3;
              };
              return rank(a) - rank(b);
            });
            videoTransceiver.setCodecPreferences(preferred);
          }
        }
      } catch {
        // ignore if unsupported
      }

      // Apply selected adaptive quality preset (default: balanced 720p30 @ 1.5 Mbps)
      applyQualityToSenderPC(pc, streamQualityRef.current);
      // Re-balance existing peers when viewer count grows
      screenSendPeersRef.current.forEach((otherPc) => {
        if (otherPc !== pc) applyQualityToSenderPC(otherPc, streamQualityRef.current);
      });

      pc.onicecandidate = (event) => {
        if (event.candidate && socketRef.current) {
          socketRef.current.emit('webrtc:signal', {
            to: viewerId,
            kind: 'screen',
            sharerId: myId,
            viewerId,
            data: { type: 'candidate', candidate: event.candidate },
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          if (screenSendPeersRef.current.get(viewerId) === pc) {
            closeScreenSendPeer(viewerId);
          }
        }
      };

      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socketRef.current?.emit('webrtc:signal', {
          to: viewerId,
          kind: 'screen',
          sharerId: myId,
          viewerId,
          data: { type: 'offer', sdp: pc.localDescription },
        });
      } catch (err) {
        console.error('[SyncStream] Screen share offer failed:', err);
      }
    },
    [closeScreenSendPeer, applyQualityToSenderPC]
  );

  // Live quality switch (instant — zero stream restart!)
  const handleChangeStreamQuality = useCallback(
    (qualityId) => {
      const preset = STREAM_QUALITY_PRESETS[qualityId];
      if (!preset) return;
      setStreamQuality(qualityId);
      streamQualityRef.current = qualityId;

      // Apply live to local capture track constraints (best effort)
      const videoTrack = localScreenStreamRef.current?.getVideoTracks?.()[0];
      if (videoTrack && typeof videoTrack.applyConstraints === 'function') {
        videoTrack
          .applyConstraints({
            width: { max: preset.maxWidth },
            height: { max: preset.maxHeight },
            frameRate: { max: preset.maxFramerate },
          })
          .catch(() => {});
      }

      // Apply live to all outgoing viewer PeerConnections
      screenSendPeersRef.current.forEach((pc) => {
        applyQualityToSenderPC(pc, qualityId);
      });

      pushToast(`Stream quality set to ${preset.label}`, 'info', 2200);
    },
    [applyQualityToSenderPC, pushToast]
  );

  // Stop local screen sharing & tear down all outgoing screen PCs
  const stopScreenShare = useCallback(
    (emitEvent = true) => {
      const stream = localScreenStreamRef.current;
      if (stream) {
        stream.getTracks().forEach((track) => {
          track.onended = null;
          track.stop();
        });
        localScreenStreamRef.current = null;
      }
      setLocalScreenStream(null);
      setLocalShareKind(null);

      Array.from(screenSendPeersRef.current.keys()).forEach((viewerId) => {
        closeScreenSendPeer(viewerId);
      });

      if (emitEvent && socketRef.current?.connected) {
        socketRef.current.emit('screen:stop');
      }
    },
    [closeScreenSendPeer]
  );

  // Stop local voice track & speaking detector
  const stopVoiceCapture = useCallback(() => {
    if (localVadTimerRef.current) {
      clearInterval(localVadTimerRef.current);
      localVadTimerRef.current = null;
    }
    if (localVoiceStreamRef.current) {
      localVoiceStreamRef.current.getTracks().forEach((t) => t.stop());
      localVoiceStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    lastSpeakingRef.current = false;
  }, []);

  // Full resource cleanup helper
  const cleanupAllMedia = useCallback(() => {
    stopScreenShare(false);
    stopVoiceCapture();
    Array.from(voicePeersRef.current.keys()).forEach((id) => closeVoicePeer(id));
    Array.from(screenRecvPeersRef.current.keys()).forEach((id) => closeScreenRecvPeer(id));
  }, [stopScreenShare, stopVoiceCapture, closeVoicePeer, closeScreenRecvPeer]);

  // Start local speaking detection via Web Audio API AnalyserNode
  const startLocalSpeakingDetection = useCallback((stream) => {
    if (localVadTimerRef.current) clearInterval(localVadTimerRef.current);
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = audioCtxRef.current || new AudioCtx();
      audioCtxRef.current = ctx;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});

      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.6;
      source.connect(analyser);

      const data = new Uint8Array(analyser.frequencyBinCount);
      localVadTimerRef.current = setInterval(() => {
        const { muted: isMuted, deafened: isDeaf, voiceJoined: joined } = voiceStateRef.current;
        let speaking = false;
        if (joined && !isMuted && !isDeaf) {
          analyser.getByteFrequencyData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) sum += data[i];
          const avg = sum / data.length;
          speaking = avg > 16;
        }
        if (speaking !== lastSpeakingRef.current) {
          lastSpeakingRef.current = speaking;
          socketRef.current?.emit('voice:state', { speaking });
        }
      }, 150);
    } catch {
      // speaking indicator is optional if AudioContext fails
    }
  }, []);

  // Connect Socket.io & register all room / WebRTC / Watch Party listeners
  useEffect(() => {
    const socket = io(SERVER_URL, {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
    });
    socketRef.current = socket;

    const handleConnect = () => {
      setConnected(true);
      socket.emit('room:join', { roomId, name: displayName }, (res) => {
        if (!res?.ok) {
          pushToast(res?.error || 'Could not join room.', 'error');
        }
      });
    };

    const handleDisconnect = () => {
      setConnected(false);
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);

    socket.on('room:state', (state) => {
      setSelfId(state.selfId);
      selfIdRef.current = state.selfId;
      setHostId(state.hostId);
      setMode(state.mode || 'screen');
      setParticipants(state.participants || []);
      setMessages(state.messages || []);
      setSharerIds(state.sharerIds || []);
      if (state.sharerIds?.length) {
        setSelectedSharerId((prev) =>
          prev && state.sharerIds.includes(prev) ? prev : state.sharerIds[0]
        );
      }
      if (state.watchParty) {
        setWatchState((prev) => ({
          ...state.watchParty,
          lastAction: 'resync',
          syncNonce: prev.syncNonce + 1,
        }));
      }
    });

    socket.on('room:user-joined', ({ participant }) => {
      setParticipants((prev) => {
        if (prev.some((p) => p.id === participant.id)) return prev;
        return [...prev, participant];
      });
      pushToast(`${participant.name} joined the room`, 'info', 2500);

      // Existing peer initiates voice offer to new joiner (glare-free!)
      ensureVoicePeer(participant.id, true);

      // If we're currently sharing our screen, immediately stream it to the newcomer
      if (localScreenStreamRef.current) {
        sendScreenOfferTo(participant.id);
      }
    });

    socket.on('room:user-left', ({ userId, name }) => {
      setParticipants((prev) => prev.filter((p) => p.id !== userId));
      closeVoicePeer(userId);
      closeScreenSendPeer(userId);
      closeScreenRecvPeer(userId);
      if (name) pushToast(`${name} left the room`, 'info', 2500);
    });

    socket.on('room:host-changed', ({ hostId: newHostId, hostName }) => {
      setHostId(newHostId);
      if (newHostId === selfIdRef.current) {
        pushToast('You are now the room host!', 'info', 3000);
      } else if (hostName) {
        pushToast(`${hostName} is now the room host`, 'info', 2500);
      }
    });

    socket.on('room:mode-change', ({ mode: newMode, byId, byName }) => {
      setMode(newMode);
      if (byId !== selfIdRef.current && byName) {
        pushToast(
          `${byName} switched to ${newMode === 'watch' ? 'Watch Party' : 'Screen Share'} mode`,
          'info',
          2500
        );
      }
    });

    socket.on('room:error', ({ message }) => {
      if (message) pushToast(message, 'error');
    });

    socket.on('chat:message', (msg) => {
      setMessages((prev) => [...prev.slice(-199), msg]);
      const isViewingChat =
        sidebarOpenRef.current && sidebarTabRef.current === 'chat' && !theaterModeRef.current;
      if (!isViewingChat && msg.type === 'user' && msg.senderId !== selfIdRef.current) {
        setUnreadCount((c) => c + 1);
      }
    });

    socket.on('voice:state', ({ userId, voiceJoined: vj, muted: m, deafened: d, speaking: sp }) => {
      setParticipants((prev) =>
        prev.map((p) =>
          p.id === userId ? { ...p, voiceJoined: vj, muted: m, deafened: d, speaking: sp } : p
        )
      );
    });

    socket.on('screen:sharers', ({ sharerIds: ids }) => {
      setSharerIds(ids);
      setParticipants((prev) =>
        prev.map((p) => ({ ...p, sharingScreen: ids.includes(p.id) }))
      );
      setSelectedSharerId((prev) => {
        if (prev && ids.includes(prev)) return prev;
        return ids[0] || null;
      });
    });

    socket.on('screen:stopped', ({ sharerId }) => {
      closeScreenRecvPeer(sharerId);
    });

    // Unified WebRTC signaling handler
    socket.on('webrtc:signal', async ({ from, kind, sharerId, data }) => {
      if (!from || !data) return;

      if (kind === 'voice') {
        if (data.type === 'offer') {
          const pc = await ensureVoicePeer(from, false);
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
            // Always negotiate audio transceiver as sendrecv before createAnswer so
            // calling sender.replaceTrack() later transmits immediately with zero renegotiation.
            const audioTransceiver = pc
              .getTransceivers()
              .find((t) => t.receiver?.track?.kind === 'audio' || t.sender?.track?.kind === 'audio');
            if (audioTransceiver) {
              audioTransceiver.direction = 'sendrecv';
            }
            // Attach local mic track if user already joined voice
            const localTrack = localVoiceStreamRef.current?.getAudioTracks?.()[0] || null;
            if (localTrack) {
              attachLocalVoiceTrack(pc, localTrack);
            }
            await flushIceQueue(pc, voiceIceQueuesRef.current, from);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            socket.emit('webrtc:signal', {
              to: from,
              kind: 'voice',
              data: { type: 'answer', sdp: pc.localDescription },
            });
          } catch (err) {
            console.error('[SyncStream] Voice answer failed:', err);
          }
        } else if (data.type === 'answer') {
          const pc = voicePeersRef.current.get(from);
          if (!pc) return;
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
            await flushIceQueue(pc, voiceIceQueuesRef.current, from);
          } catch (err) {
            console.error('[SyncStream] Voice setRemoteDescription(answer) failed:', err);
          }
        } else if (data.type === 'candidate' && data.candidate) {
          const pc = voicePeersRef.current.get(from);
          if (pc && pc.remoteDescription) {
            try {
              await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
            } catch {
              // ignore stale candidate
            }
          } else {
            const q = voiceIceQueuesRef.current.get(from) || [];
            q.push(data.candidate);
            voiceIceQueuesRef.current.set(from, q);
          }
        }
        return;
      }

      if (kind === 'screen') {
        const myId = selfIdRef.current;
        const isIncomingViewer = sharerId !== myId;

        if (data.type === 'offer' && isIncomingViewer) {
          // Close old viewer PC for this sharer if any
          closeScreenRecvPeer(from);

          const pc = new RTCPeerConnection(RTC_CONFIG);
          screenRecvPeersRef.current.set(from, pc);

          pc.onicecandidate = (event) => {
            if (event.candidate) {
              socket.emit('webrtc:signal', {
                to: from,
                kind: 'screen',
                sharerId: from,
                viewerId: myId,
                data: { type: 'candidate', candidate: event.candidate },
              });
            }
          };

          pc.ontrack = (event) => {
            // Always merge video & audio tracks into one persistent MediaStream per sharer
            // so arriving audio never overwrites video (or fails to trigger a React update).
            let merged = remoteScreenStreamObjsRef.current.get(from);
            if (!merged) {
              merged = new MediaStream();
              remoteScreenStreamObjsRef.current.set(from, merged);
            }
            const track = event.track;
            const alreadyAdded = merged.getTracks().some((t) => t.id === track.id);
            if (!alreadyAdded) {
              merged
                .getTracks()
                .filter((t) => t.kind === track.kind && t.readyState === 'ended')
                .forEach((t) => merged.removeTrack(t));
              merged.addTrack(track);
            }
            // Ensure late-arriving audio tracks trigger UI re-render in ScreenShareStage
            setRemoteScreenStreams((prev) => ({ ...prev, [from]: merged }));
            setRemoteStreamVersion((v) => v + 1);
          };

          pc.onconnectionstatechange = () => {
            if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
              if (screenRecvPeersRef.current.get(from) === pc) {
                closeScreenRecvPeer(from);
              }
            }
          };

          try {
            await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
            await flushIceQueue(pc, screenRecvIceRef.current, from);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            socket.emit('webrtc:signal', {
              to: from,
              kind: 'screen',
              sharerId: from,
              viewerId: myId,
              data: { type: 'answer', sdp: pc.localDescription },
            });
          } catch (err) {
            console.error('[SyncStream] Screen answer failed:', err);
          }
        } else if (data.type === 'answer' && !isIncomingViewer) {
          const pc = screenSendPeersRef.current.get(from);
          if (!pc) return;
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
            await flushIceQueue(pc, screenSendIceRef.current, from);
          } catch (err) {
            console.error('[SyncStream] Screen setRemoteDescription(answer) failed:', err);
          }
        } else if (data.type === 'candidate' && data.candidate) {
          const pcMap = isIncomingViewer ? screenRecvPeersRef.current : screenSendPeersRef.current;
          const qMap = isIncomingViewer ? screenRecvIceRef.current : screenSendIceRef.current;
          const pc = pcMap.get(from);
          if (pc && pc.remoteDescription) {
            try {
              await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
            } catch {
              // ignore stale candidate
            }
          } else {
            const q = qMap.get(from) || [];
            q.push(data.candidate);
            qMap.set(from, q);
          }
        }
      }
    });

    // Watch Party events
    socket.on('watch:state', (state) => {
      setWatchState((prev) => ({
        ...prev,
        ...state,
        lastAction: state.action || 'sync',
        syncNonce: prev.syncNonce + 1,
      }));
    });

    socket.on('watch:host-only', ({ hostOnly }) => {
      setWatchState((prev) => ({ ...prev, hostOnly }));
    });

    socket.on('watch:heartbeat', ({ currentTime, playing, serverTime, playbackRate }) => {
      setWatchState((prev) => ({
        ...prev,
        currentTime,
        playing,
        serverTime,
        playbackRate: playbackRate || prev.playbackRate,
        lastAction: 'heartbeat',
        syncNonce: prev.syncNonce + 1,
      }));
    });

    return () => {
      cleanupAllMedia();
      socket.emit('room:leave');
      socket.disconnect();
      socketRef.current = null;
    };
  }, [
    roomId,
    displayName,
    attachLocalVoiceTrack,
    cleanupAllMedia,
    closeScreenRecvPeer,
    closeScreenSendPeer,
    closeVoicePeer,
    ensureVoicePeer,
    flushIceQueue,
    pushToast,
    sendScreenOfferTo,
  ]);

  // Keep fullscreen state synced with browser native Fullscreen API
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Clear unread count when opening chat tab
  useEffect(() => {
    if (sidebarOpen && sidebarTab === 'chat' && !theaterMode) {
      setUnreadCount(0);
    }
  }, [sidebarOpen, sidebarTab, theaterMode]);

  // User Actions
  const handleToggleMic = useCallback(async () => {
    // First click joins voice channel and requests microphone permission
    if (!voiceJoined) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });
        localVoiceStreamRef.current = stream;
        const audioTrack = stream.getAudioTracks()[0];
        if (deafened) {
          audioTrack.enabled = false;
        }

        // Replace track on every existing voice PeerConnection (no renegotiation!)
        voicePeersRef.current.forEach((pc) => {
          attachLocalVoiceTrack(pc, audioTrack);
        });

        setVoiceJoined(true);
        setMuted(deafened ? true : false);
        startLocalSpeakingDetection(stream);
        socketRef.current?.emit('voice:state', {
          voiceJoined: true,
          muted: deafened ? true : false,
          deafened,
        });
        pushToast('Joined voice chat', 'success', 2000);
      } catch (err) {
        console.error('[SyncStream] Microphone access denied:', err);
        pushToast('Microphone permission denied. Allow mic access to talk.', 'error');
      }
      return;
    }

    // Subsequent clicks toggle mute / unmute
    const nextMuted = !muted;
    const track = localVoiceStreamRef.current?.getAudioTracks?.()[0];
    if (track) track.enabled = !nextMuted;

    setMuted(nextMuted);
    let nextDeafened = deafened;
    if (!nextMuted && deafened) {
      nextDeafened = false;
      setDeafened(false);
    }
    socketRef.current?.emit('voice:state', {
      muted: nextMuted,
      deafened: nextDeafened,
      speaking: false,
    });
  }, [voiceJoined, muted, deafened, attachLocalVoiceTrack, startLocalSpeakingDetection, pushToast]);

  const handleToggleDeafen = useCallback(() => {
    const nextDeafened = !deafened;
    setDeafened(nextDeafened);

    let nextMuted = muted;
    if (nextDeafened) {
      mutedBeforeDeafenRef.current = muted;
      if (voiceJoined && !muted) {
        nextMuted = true;
        setMuted(true);
        const track = localVoiceStreamRef.current?.getAudioTracks?.()[0];
        if (track) track.enabled = false;
      }
    } else if (voiceJoined && !mutedBeforeDeafenRef.current) {
      nextMuted = false;
      setMuted(false);
      const track = localVoiceStreamRef.current?.getAudioTracks?.()[0];
      if (track) track.enabled = true;
    }

    socketRef.current?.emit('voice:state', {
      deafened: nextDeafened,
      muted: nextMuted,
      speaking: false,
    });
  }, [deafened, muted, voiceJoined]);

  const publishLocalBroadcastStream = useCallback(
    (stream, kind) => {
      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        try {
          videoTrack.contentHint = kind === 'screen' ? 'motion' : 'detail';
        } catch {
          // ignore
        }
        videoTrack.onended = () => {
          stopScreenShare(true);
          pushToast(kind === 'camera' ? 'Camera sharing ended' : 'Screen sharing ended', 'info', 2000);
        };
      }

      localScreenStreamRef.current = stream;
      setLocalScreenStream(stream);
      setLocalShareKind(kind);
      setSelectedSharerId(selfIdRef.current);

      // Switch room to Screen Share mode so everyone sees it
      if (mode !== 'screen') {
        setMode('screen');
        socketRef.current?.emit('room:mode-change', { mode: 'screen' });
      }

      socketRef.current?.emit('screen:start');

      // Send WebRTC offers to all peers currently in the room
      participantsRef.current.forEach((p) => {
        if (p.id !== selfIdRef.current) {
          sendScreenOfferTo(p.id);
        }
      });
    },
    [mode, stopScreenShare, sendScreenOfferTo, pushToast]
  );

  const handleStartCameraShare = useCallback(
    async (facingOverride) => {
      if (localScreenStreamRef.current) {
        stopScreenShare(true);
        pushToast('Stopped sharing', 'info', 2000);
        return;
      }

      if (!canCameraShare) {
        pushToast('Camera sharing is not supported in this browser.', 'error');
        return;
      }

      const desiredFacing = facingOverride || cameraFacing;
      try {
        let stream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: desiredFacing },
              width: { ideal: 1280 },
              height: { ideal: 720 },
              frameRate: { ideal: 30, max: 60 },
            },
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        }

        publishLocalBroadcastStream(stream, 'camera');
        pushToast('Sharing live camera stream with audio!', 'success', 2500);
      } catch (err) {
        if (err?.name !== 'NotAllowedError') {
          console.error('[SyncStream] Camera share failed:', err);
          pushToast('Could not access camera. Check camera permissions.', 'error');
        }
      }
    },
    [canCameraShare, cameraFacing, publishLocalBroadcastStream, stopScreenShare, pushToast]
  );

  const handleFlipCamera = useCallback(async () => {
    if (localShareKind !== 'camera' || !localScreenStreamRef.current) return;
    const nextFacing = cameraFacing === 'environment' ? 'user' : 'environment';
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: nextFacing }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      const newVideoTrack = newStream.getVideoTracks()[0];
      if (!newVideoTrack) return;

      const oldStream = localScreenStreamRef.current;
      const oldVideoTrack = oldStream.getVideoTracks()[0];
      if (oldVideoTrack) {
        oldVideoTrack.onended = null;
        oldVideoTrack.stop();
        oldStream.removeTrack(oldVideoTrack);
      }
      oldStream.addTrack(newVideoTrack);
      newVideoTrack.onended = () => {
        stopScreenShare(true);
        pushToast('Camera sharing ended', 'info', 2000);
      };

      // Hot-swap video track on every active viewer PeerConnection (zero renegotiation!)
      screenSendPeersRef.current.forEach((pc) => {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) sender.replaceTrack(newVideoTrack).catch(() => {});
      });

      setCameraFacing(nextFacing);
      setLocalScreenStream(new MediaStream(oldStream.getTracks()));
    } catch {
      pushToast('Could not switch camera on this device.', 'error', 2500);
    }
  }, [localShareKind, cameraFacing, stopScreenShare, pushToast]);

  const handleToggleScreenShare = useCallback(async () => {
    if (localScreenStreamRef.current) {
      stopScreenShare(true);
      pushToast('Stopped sharing', 'info', 2000);
      return;
    }

    // Mobile browsers don't support getDisplayMedia — use Camera Share instead!
    if (!canScreenShare) {
      pushToast(
        'Mobile browsers block screen capture. Starting Camera Share instead — or use Watch Party to upload a video!',
        'info',
        4500
      );
      await handleStartCameraShare();
      return;
    }

    try {
      const preset =
        STREAM_QUALITY_PRESETS[streamQualityRef.current] ||
        STREAM_QUALITY_PRESETS[DEFAULT_QUALITY_ID];
      let stream;
      try {
        stream = await navigator.mediaDevices.getDisplayMedia({
          video: {
            width: { ideal: preset.maxWidth, max: 1920 },
            height: { ideal: preset.maxHeight, max: 1080 },
            frameRate: { ideal: preset.maxFramerate, max: preset.maxFramerate },
          },
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
            channelCount: 2,
          },
          systemAudio: 'include',
        });
      } catch (constraintErr) {
        if (constraintErr?.name === 'NotAllowedError') throw constraintErr;
        // Fallback for browsers that reject advanced display audio constraints
        stream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: { ideal: preset.maxFramerate } },
          audio: true,
        });
      }

      publishLocalBroadcastStream(stream, 'screen');

      const hasAudio = stream.getAudioTracks().length > 0;
      pushToast(
        hasAudio
          ? `Sharing at ${preset.label} with audio!`
          : 'No audio captured! Re-share a Chrome Tab or Entire Screen and check "Also share audio".',
        hasAudio ? 'success' : 'info',
        hasAudio ? 3000 : 5500
      );
    } catch (err) {
      if (err?.name !== 'NotAllowedError') {
        console.error('[SyncStream] Screen share failed:', err);
        pushToast('Failed to start screen sharing on this browser.', 'error');
      }
    }
  }, [canScreenShare, handleStartCameraShare, publishLocalBroadcastStream, stopScreenShare, pushToast]);

  const handleSwitchMode = useCallback((nextMode) => {
    if (nextMode !== 'screen' && nextMode !== 'watch') return;
    setMode(nextMode);
    socketRef.current?.emit('room:mode-change', { mode: nextMode });
  }, []);

  const handleWatchSharer = useCallback(
    (sharerId) => {
      setSelectedSharerId(sharerId);
      if (mode !== 'screen') {
        setMode('screen');
        socketRef.current?.emit('room:mode-change', { mode: 'screen' });
      }
    },
    [mode]
  );

  const handleSendMessage = useCallback((text) => {
    socketRef.current?.emit('chat:send', { text });
  }, []);

  const handleCopyInvite = useCallback(async () => {
    const inviteUrl = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(
      roomId
    )}`;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      pushToast('Invite link copied to clipboard!', 'success', 2200);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback prompt
      window.prompt('Copy this invite link:', inviteUrl);
    }
  }, [roomId, pushToast]);

  const handleToggleTheater = useCallback(() => {
    setTheaterMode((prev) => !prev);
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    const el = stageContainerRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await el.requestFullscreen();
      }
    } catch {
      pushToast('Fullscreen is blocked by your browser.', 'error', 2500);
    }
  }, [pushToast]);

  const handleToggleSidebar = useCallback(() => {
    if (theaterMode) {
      setTheaterMode(false);
      setSidebarOpen(true);
    } else {
      setSidebarOpen((prev) => !prev);
    }
  }, [theaterMode]);

  const handleLeaveRoom = useCallback(() => {
    cleanupAllMedia();
    socketRef.current?.emit('room:leave');
    onLeave();
  }, [cleanupAllMedia, onLeave]);

  // Watch Party callbacks
  const handleLoadVideo = useCallback((parsed) => {
    socketRef.current?.emit('watch:load', {
      url: parsed.url,
      type: parsed.type,
      title: parsed.title,
    });
  }, []);

  const handleSyncAction = useCallback((action, currentTime, playbackRate) => {
    socketRef.current?.emit('watch:sync', { action, currentTime, playbackRate });
  }, []);

  const handleToggleHostOnly = useCallback((hostOnly) => {
    socketRef.current?.emit('watch:host-only', { hostOnly });
  }, []);

  const handleRequestResync = useCallback(() => {
    socketRef.current?.emit('watch:request-state');
    pushToast('Resynced playback with room', 'info', 1800);
  }, [pushToast]);

  const handleHostHeartbeat = useCallback((currentTime, playing) => {
    socketRef.current?.emit('watch:heartbeat', { currentTime, playing });
  }, []);

  const handleUnlockAudio = useCallback(() => {
    setAutoplayBlocked(false);
    document.querySelectorAll('audio').forEach((el) => {
      el.play().catch(() => {});
    });
  }, []);

  const showSidebar = sidebarOpen && !theaterMode;

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#313338] text-[#dbdee1]">
      {/* Hidden remote voice audio elements */}
      {Object.entries(remoteVoiceStreams).map(([peerId, stream]) => (
        <RemoteAudioElement
          key={peerId}
          stream={stream}
          deafened={deafened}
          onAutoplayBlocked={() => setAutoplayBlocked(true)}
        />
      ))}

      {/* Toast notifications */}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />

      {/* Top Header */}
      {!isFullscreen && (
        <TopBar
          roomId={roomId}
          mode={mode}
          participantCount={participants.length}
          activeSharersCount={sharerIds.length}
          isHost={isHost}
          connected={connected}
          sidebarOpen={sidebarOpen}
          theaterMode={theaterMode}
          unreadCount={unreadCount}
          copied={copied}
          onCopyInvite={handleCopyInvite}
          onToggleSidebar={handleToggleSidebar}
          onSwitchMode={handleSwitchMode}
        />
      )}

      {/* Main Content Area: Stage + Collapsible Sidebar */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Central Video / Stream Stage */}
        <main
          ref={stageContainerRef}
          className={`relative flex min-w-0 flex-1 flex-col bg-[#313338] ${
            isFullscreen ? 'p-0' : theaterMode ? 'p-2 pb-20' : 'p-3 pb-20 sm:p-4 sm:pb-20'
          }`}
        >
          {autoplayBlocked && (
            <button
              type="button"
              onClick={handleUnlockAudio}
              className="mb-2 flex items-center justify-center gap-2 rounded-xl border border-[#5865f2]/40 bg-[#5865f2]/20 px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#5865f2]/35"
            >
              <Volume2 className="h-4 w-4" />
              Click here to enable voice chat audio
            </button>
          )}

          {mode === 'screen' ? (
            <ScreenShareStage
              sharerIds={sharerIds}
              selectedSharerId={selectedSharerId}
              onSelectSharer={setSelectedSharerId}
              localStream={localScreenStream}
              localShareKind={localShareKind}
              streamQuality={streamQuality}
              onChangeQuality={handleChangeStreamQuality}
              remoteStreams={remoteScreenStreams}
              remoteStreamVersion={remoteStreamVersion}
              participants={participants}
              selfId={selfId}
              deafened={deafened}
              canScreenShare={canScreenShare}
              canCameraShare={canCameraShare}
              theaterMode={theaterMode}
              isFullscreen={isFullscreen}
              onToggleTheater={handleToggleTheater}
              onToggleFullscreen={handleToggleFullscreen}
              onStartShare={handleToggleScreenShare}
              onStartCameraShare={() => handleStartCameraShare()}
              onFlipCamera={handleFlipCamera}
              onStopShare={() => stopScreenShare(true)}
              onSwitchToWatch={() => handleSwitchMode('watch')}
            />
          ) : (
            <WatchPartyStage
              roomId={roomId}
              watchState={watchState}
              isHost={isHost}
              hostName={hostParticipant?.name}
              deafened={deafened}
              theaterMode={theaterMode}
              isFullscreen={isFullscreen}
              onToggleTheater={handleToggleTheater}
              onToggleFullscreen={handleToggleFullscreen}
              onLoadVideo={handleLoadVideo}
              onSyncAction={handleSyncAction}
              onToggleHostOnly={handleToggleHostOnly}
              onRequestResync={handleRequestResync}
              onHostHeartbeat={handleHostHeartbeat}
              onNotify={pushToast}
            />
          )}

          {/* Semi-hidden Discord-style PC voice overlay (stays visible in Fullscreen & Theater mode!) */}
          <VoiceOverlay
            participants={participants}
            selfId={selfId}
            mode={mode}
            isFullscreen={isFullscreen}
            containerRef={stageContainerRef}
          />
        </main>

        {/* Collapsible Right Sidebar */}
        {!isFullscreen && (
          <div
            className={`${
              showSidebar
                ? 'fixed inset-y-14 right-0 z-20 flex w-full sm:static sm:inset-auto sm:w-auto'
                : 'hidden'
            }`}
          >
            <Sidebar
              open={showSidebar}
              activeTab={sidebarTab}
              onTabChange={setSidebarTab}
              messages={messages}
              unreadCount={unreadCount}
              participants={participants}
              selfId={selfId}
              hostId={hostId}
              sharerIds={sharerIds}
              roomId={roomId}
              onSendMessage={handleSendMessage}
              onWatchSharer={handleWatchSharer}
            />
          </div>
        )}
      </div>

      {/* Sleek Floating Bottom Control Bar */}
      {!isFullscreen && (
        <ControlBar
          voiceJoined={voiceJoined}
          muted={muted}
          deafened={deafened}
          isSharing={isSharing}
          canScreenShare={canScreenShare}
          shareKind={localShareKind}
          mode={mode}
          activeSharersCount={sharerIds.length}
          theaterMode={theaterMode}
          copied={copied}
          onToggleMic={handleToggleMic}
          onToggleDeafen={handleToggleDeafen}
          onToggleScreenShare={handleToggleScreenShare}
          onSwitchMode={handleSwitchMode}
          onToggleTheater={handleToggleTheater}
          onCopyInvite={handleCopyInvite}
          onLeaveRoom={handleLeaveRoom}
        />
      )}
    </div>
  );
}
