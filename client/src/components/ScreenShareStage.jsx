import React, { useEffect, useRef, useState } from 'react';
import {
  MonitorUp,
  MonitorOff,
  Camera,
  SwitchCamera,
  Maximize2,
  Minimize2,
  RectangleHorizontal,
  Volume2,
  VolumeX,
  Users,
  Radio,
  Film,
  Loader2,
  AlertTriangle,
  Smartphone,
  Gauge,
} from 'lucide-react';
import { STREAM_QUALITY_LIST } from '../utils/streamQuality.js';

export default function ScreenShareStage({
  sharerIds,
  selectedSharerId,
  onSelectSharer,
  localStream,
  localShareKind,
  streamQuality,
  onChangeQuality,
  remoteStreams,
  remoteStreamVersion,
  participants,
  selfId,
  deafened,
  canScreenShare,
  canCameraShare,
  theaterMode,
  isFullscreen,
  onToggleTheater,
  onToggleFullscreen,
  onStartShare,
  onStartCameraShare,
  onFlipCamera,
  onStopShare,
  onSwitchToWatch,
}) {
  const videoRef = useRef(null);
  const [streamVolume, setStreamVolume] = useState(0.85);
  const [streamMuted, setStreamMuted] = useState(false);
  const [stats, setStats] = useState(null);
  const [hasAudioTrack, setHasAudioTrack] = useState(false);
  const [audioAutoplayBlocked, setAudioAutoplayBlocked] = useState(false);
  const [videoPlayBlocked, setVideoPlayBlocked] = useState(false);

  const participantMap = new Map(participants.map((p) => [p.id, p]));
  const activeId =
    selectedSharerId && sharerIds.includes(selectedSharerId)
      ? selectedSharerId
      : sharerIds[0] || null;
  const isLocal = activeId === selfId;
  const activeStream = activeId
    ? isLocal
      ? localStream
      : remoteStreams[activeId] || null
    : null;
  const activeSharer = activeId ? participantMap.get(activeId) : null;

  // Accurately detect audio tracks even when audio arrives after video via WebRTC
  useEffect(() => {
    if (!activeStream) {
      setHasAudioTrack(false);
      return;
    }

    const syncAudioFlag = () => {
      const tracks = activeStream.getAudioTracks?.() || [];
      setHasAudioTrack(tracks.some((t) => t.readyState !== 'ended'));
    };

    syncAudioFlag();
    activeStream.addEventListener?.('addtrack', syncAudioFlag);
    activeStream.addEventListener?.('removetrack', syncAudioFlag);
    const interval = setInterval(syncAudioFlag, 1000);

    return () => {
      activeStream.removeEventListener?.('addtrack', syncAudioFlag);
      activeStream.removeEventListener?.('removetrack', syncAudioFlag);
      clearInterval(interval);
    };
  }, [activeStream, remoteStreamVersion]);

  // Bind MediaStream to <video> and handle unmuted autoplay gracefully
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;

    if (el.srcObject !== activeStream) {
      el.srcObject = activeStream || null;
    }

    if (!activeStream) {
      setAudioAutoplayBlocked(false);
      setVideoPlayBlocked(false);
      return;
    }

    const wantMuted = isLocal || deafened || streamMuted;
    el.volume = streamVolume;
    el.muted = wantMuted;

    const attemptPlay = async () => {
      try {
        await el.play();
        setVideoPlayBlocked(false);
        if (!wantMuted) setAudioAutoplayBlocked(false);
      } catch {
        // Browsers often block unmuted autoplay — start video muted immediately and
        // show a prominent button so the viewer can unlock stream audio with one tap!
        if (!wantMuted) {
          el.muted = true;
          try {
            await el.play();
            setVideoPlayBlocked(false);
            setAudioAutoplayBlocked(true);
          } catch {
            setVideoPlayBlocked(true);
          }
        } else {
          setVideoPlayBlocked(true);
        }
      }
    };

    attemptPlay();
  }, [activeStream, remoteStreamVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  // Apply volume & mute state updates
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.volume = streamVolume;
    if (audioAutoplayBlocked && !isLocal && !deafened && !streamMuted) {
      el.muted = true;
    } else {
      el.muted = isLocal || deafened || streamMuted;
    }
  }, [isLocal, deafened, streamMuted, streamVolume, audioAutoplayBlocked]);

  // Track video resolution/fps metadata for display badge
  useEffect(() => {
    if (!activeStream) {
      setStats(null);
      return;
    }

    const updateStats = () => {
      const el = videoRef.current;
      const track = activeStream.getVideoTracks()[0];
      const settings = track?.getSettings?.() || {};
      const width = el?.videoWidth || settings.width || 0;
      const height = el?.videoHeight || settings.height || 0;
      const fps = settings.frameRate ? Math.round(settings.frameRate) : null;
      if (width && height) {
        setStats({ width, height, fps });
      }
    };

    updateStats();
    const id = setInterval(updateStats, 2000);
    return () => clearInterval(id);
  }, [activeStream, remoteStreamVersion]);

  const handleUnlockStreamAudio = () => {
    const el = videoRef.current;
    if (!el) return;
    setStreamMuted(false);
    setAudioAutoplayBlocked(false);
    setVideoPlayBlocked(false);
    el.muted = isLocal || deafened;
    el.volume = streamVolume > 0 ? streamVolume : 0.85;
    if (streamVolume === 0) setStreamVolume(0.85);
    el.play().catch(() => {});
  };

  // Empty state when no one is sharing
  if (!activeId) {
    return (
      <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden rounded-2xl border border-white/[0.06] bg-[#1e1f22] p-6 text-center">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(88,101,242,0.12)_0%,transparent_65%)]" />

        <div className="relative z-10 flex max-w-md flex-col items-center">
          <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-white/10 bg-[#2b2d31] shadow-xl">
            {canScreenShare ? (
              <MonitorUp className="h-8 w-8 text-[#5865f2]" />
            ) : (
              <Smartphone className="h-8 w-8 text-[#5865f2]" />
            )}
          </div>
          <h2 className="text-xl font-bold text-white">No one is sharing right now</h2>
          <p className="mt-2 text-sm leading-relaxed text-[#949ba4]">
            {canScreenShare
              ? 'Share your game, browser tab, or movie player at up to 60 FPS with system audio — or switch to Watch Party to upload a video file or sync a link.'
              : 'Mobile browsers block screen capture, but you can watch desktop streams, share your camera live with audio, or upload a video file in Watch Party mode!'}
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {canScreenShare ? (
              <button
                type="button"
                onClick={onStartShare}
                className="flex items-center gap-2 rounded-xl bg-[#5865f2] px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-[#5865f2]/25 transition hover:bg-[#4752c4] active:scale-95"
              >
                <MonitorUp className="h-4 w-4" />
                Share Screen
              </button>
            ) : (
              canCameraShare && (
                <button
                  type="button"
                  onClick={onStartCameraShare}
                  className="flex items-center gap-2 rounded-xl bg-[#5865f2] px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-[#5865f2]/25 transition hover:bg-[#4752c4] active:scale-95"
                >
                  <Camera className="h-4 w-4" />
                  Share Camera
                </button>
              )
            )}

            <button
              type="button"
              onClick={onSwitchToWatch}
              className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#2b2d31] px-5 py-2.5 text-sm font-semibold text-[#dbdee1] transition hover:bg-[#3f4147] hover:text-white active:scale-95"
            >
              <Film className="h-4 w-4" />
              Watch Party
            </button>
          </div>

          {canScreenShare && canCameraShare && (
            <button
              type="button"
              onClick={onStartCameraShare}
              className="mt-3 flex items-center gap-1.5 text-xs font-medium text-[#949ba4] transition hover:text-white"
            >
              <Camera className="h-3.5 w-3.5" />
              Or share your camera instead
            </button>
          )}

          <div className="mt-7 flex items-center gap-2 rounded-full border border-white/[0.06] bg-[#2b2d31]/80 px-3.5 py-1.5 text-xs text-[#949ba4]">
            <Users className="h-3.5 w-3.5 text-[#23a559]" />
            <span>
              {participants.length} {participants.length === 1 ? 'person' : 'people'} in this room
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="group relative flex h-full w-full flex-col overflow-hidden rounded-2xl border border-white/[0.07] bg-black shadow-2xl">
      {/* Top stream selector pill bar when multiple people share */}
      {sharerIds.length > 1 && (
        <div className="absolute left-1/2 top-3 z-20 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-white/10 bg-[#1e1f22]/90 p-1 backdrop-blur-md">
          {sharerIds.map((id) => {
            const p = participantMap.get(id);
            const selected = id === activeId;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectSharer(id)}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition ${
                  selected
                    ? 'bg-[#5865f2] text-white'
                    : 'text-[#b5bac1] hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#f23f43]" />
                {id === selfId ? 'Your Stream' : p?.name || 'Stream'}
              </button>
            );
          })}
        </div>
      )}

      {/* Top-left LIVE info badge */}
      <div className="pointer-events-none absolute left-3 top-3 z-10 flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1.5 rounded-md bg-[#da373c] px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white shadow-lg">
          <Radio className="h-3 w-3 animate-pulse" />
          Live
        </span>
        <span className="rounded-md bg-black/65 px-2.5 py-0.5 text-xs font-semibold text-white backdrop-blur">
          {isLocal
            ? localShareKind === 'camera'
              ? 'You are sharing camera'
              : 'You are sharing'
            : activeSharer?.name || 'Streamer'}
        </span>
        {stats && (
          <span className="hidden rounded-md bg-black/65 px-2 py-0.5 font-mono text-[11px] text-[#dbdee1] backdrop-blur sm:inline">
            {stats.width}×{stats.height}
            {stats.fps ? ` • ${stats.fps} FPS` : ''}
          </span>
        )}
        {!isLocal && activeStream && (
          <span
            className={`hidden items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium backdrop-blur sm:inline-flex ${
              hasAudioTrack
                ? streamMuted || deafened || audioAutoplayBlocked
                  ? 'bg-[#f0b232]/20 text-[#f0b232]'
                  : 'bg-[#23a559]/25 text-[#57f287]'
                : 'bg-black/65 text-[#949ba4]'
            }`}
          >
            {hasAudioTrack ? (
              <>
                <Volume2 className="h-3 w-3" />
                {audioAutoplayBlocked
                  ? 'Tap to unmute'
                  : streamMuted || deafened
                  ? 'Audio muted'
                  : 'Audio live'}
              </>
            ) : (
              <>
                <VolumeX className="h-3 w-3" />
                No audio
              </>
            )}
          </span>
        )}
      </div>

      {/* Helpful persistent banner when sharer forgot to tick "Share audio" */}
      {isLocal && localShareKind === 'screen' && !hasAudioTrack && (
        <div className="absolute left-3 right-3 top-12 z-20 mx-auto flex max-w-xl items-center gap-2 rounded-xl border border-[#f0b232]/40 bg-[#1e1f22]/95 px-3 py-2 text-xs text-[#f8d58c] shadow-xl backdrop-blur-md">
          <AlertTriangle className="h-4 w-4 shrink-0 text-[#f0b232]" />
          <span className="leading-snug">
            <strong>No audio captured.</strong> To share sound, stop and re-share a{' '}
            <strong>Chrome Tab</strong> or <strong>Entire Screen</strong> with{' '}
            <strong>&ldquo;Also share audio&rdquo;</strong> checked.
          </span>
        </div>
      )}

      {/* Video canvas */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center bg-black">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={isLocal || deafened || streamMuted || audioAutoplayBlocked}
          className="h-full w-full object-contain"
        />

        {/* Waiting for remote WebRTC track */}
        {!activeStream && !isLocal && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#1e1f22]/90">
            <Loader2 className="h-8 w-8 animate-spin text-[#5865f2]" />
            <p className="text-sm font-medium text-[#dbdee1]">
              Connecting to {activeSharer?.name || 'stream'}...
            </p>
            <p className="text-xs text-[#949ba4]">Establishing peer-to-peer WebRTC stream</p>
          </div>
        )}

        {/* Prominent button when browser autoplay blocks unmuted stream audio */}
        {!isLocal && hasAudioTrack && audioAutoplayBlocked && !videoPlayBlocked && !deafened && (
          <button
            type="button"
            onClick={handleUnlockStreamAudio}
            className="absolute bottom-20 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-white/20 bg-[#5865f2] px-5 py-2.5 text-sm font-semibold text-white shadow-2xl shadow-[#5865f2]/40 transition hover:bg-[#4752c4] active:scale-95"
          >
            <Volume2 className="h-4 w-4 animate-pulse" />
            Tap to Unmute Stream Audio
          </button>
        )}

        {/* Full video autoplay blocked overlay */}
        {videoPlayBlocked && activeStream && (
          <button
            type="button"
            onClick={handleUnlockStreamAudio}
            className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-black/70 text-sm font-semibold text-white backdrop-blur-sm"
          >
            <Volume2 className="h-8 w-8 text-[#5865f2]" />
            Tap to play stream &amp; audio
          </button>
        )}
      </div>

      {/* Hover overlay controls (bottom bar inside stage) */}
      <div className="absolute bottom-3 left-3 right-3 z-10 flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#1e1f22]/90 px-3 py-2 opacity-100 backdrop-blur-md transition sm:opacity-0 sm:group-hover:opacity-100">
        <div className="flex items-center gap-2">
          {isLocal ? (
            <>
              <button
                type="button"
                onClick={onStopShare}
                className="flex items-center gap-1.5 rounded-lg bg-[#da373c] px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-[#c03034]"
              >
                <MonitorOff className="h-3.5 w-3.5" />
                Stop Sharing
              </button>
              {localShareKind === 'camera' && (
                <button
                  type="button"
                  onClick={onFlipCamera}
                  className="flex items-center gap-1.5 rounded-lg bg-[#313338] px-2.5 py-1 text-xs font-semibold text-[#dbdee1] transition hover:bg-[#3f4147] hover:text-white"
                  title="Switch front/back camera"
                >
                  <SwitchCamera className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Flip</span>
                </button>
              )}
              {onChangeQuality && (
                <div className="hidden items-center gap-0.5 rounded-lg border border-white/[0.08] bg-[#2b2d31] p-0.5 md:flex">
                  <Gauge className="mx-1 h-3.5 w-3.5 text-[#949ba4]" />
                  {STREAM_QUALITY_LIST.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onChangeQuality(preset.id)}
                      title={preset.desc}
                      className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition ${
                        streamQuality === preset.id
                          ? 'bg-[#5865f2] text-white'
                          : 'text-[#949ba4] hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      {preset.shortLabel}
                    </button>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (audioAutoplayBlocked) {
                    handleUnlockStreamAudio();
                  } else {
                    setStreamMuted((m) => !m);
                  }
                }}
                className="rounded-lg p-1 text-[#dbdee1] transition hover:bg-white/10 hover:text-white"
                title={streamMuted || audioAutoplayBlocked ? 'Unmute stream audio' : 'Mute stream audio'}
              >
                {streamMuted || deafened || streamVolume === 0 || audioAutoplayBlocked ? (
                  <VolumeX className="h-4 w-4 text-[#f23f43]" />
                ) : (
                  <Volume2 className="h-4 w-4" />
                )}
              </button>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={streamMuted || deafened || audioAutoplayBlocked ? 0 : streamVolume}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  setStreamVolume(v);
                  if (v > 0) {
                    setStreamMuted(false);
                    setAudioAutoplayBlocked(false);
                    if (videoRef.current) {
                      videoRef.current.muted = deafened;
                      videoRef.current.play().catch(() => {});
                    }
                  }
                }}
                className="discord-slider w-20"
                aria-label="Stream volume"
              />
              {!hasAudioTrack && (
                <span className="hidden text-[11px] text-[#949ba4] md:inline">
                  Sharer has no audio track
                </span>
              )}
              {deafened && (
                <span className="hidden text-[11px] text-[#f23f43] md:inline">Deafened</span>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleTheater}
            title={theaterMode ? 'Exit Theater Mode' : 'Theater Mode'}
            className={`flex h-8 w-8 items-center justify-center rounded-lg transition ${
              theaterMode
                ? 'bg-[#5865f2] text-white'
                : 'text-[#dbdee1] hover:bg-white/10 hover:text-white'
            }`}
          >
            <RectangleHorizontal className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onToggleFullscreen}
            title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#dbdee1] transition hover:bg-white/10 hover:text-white"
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
  );
}
