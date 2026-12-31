import React, { useEffect, useRef, useState } from 'react';
import {
  MonitorUp,
  MonitorOff,
  Maximize2,
  Minimize2,
  RectangleHorizontal,
  Volume2,
  VolumeX,
  Users,
  Radio,
  Film,
  Loader2,
} from 'lucide-react';

export default function ScreenShareStage({
  sharerIds,
  selectedSharerId,
  onSelectSharer,
  localStream,
  remoteStreams,
  participants,
  selfId,
  deafened,
  theaterMode,
  isFullscreen,
  onToggleTheater,
  onToggleFullscreen,
  onStartShare,
  onStopShare,
  onSwitchToWatch,
}) {
  const videoRef = useRef(null);
  const [streamVolume, setStreamVolume] = useState(0.85);
  const [streamMuted, setStreamMuted] = useState(false);
  const [stats, setStats] = useState(null);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);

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
  const hasAudioTrack = Boolean(activeStream?.getAudioTracks?.().length);

  // Bind MediaStream to <video> element
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.srcObject !== activeStream) {
      el.srcObject = activeStream || null;
    }
    if (activeStream) {
      const playPromise = el.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => setAutoplayBlocked(false))
          .catch(() => setAutoplayBlocked(true));
      }
    }
  }, [activeStream]);

  // Apply volume & mute state (local preview is always muted to prevent echo)
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.volume = streamVolume;
    el.muted = isLocal || deafened || streamMuted;
  }, [isLocal, deafened, streamMuted, streamVolume, activeStream]);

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
  }, [activeStream]);

  const handleUnblockPlay = () => {
    const el = videoRef.current;
    if (!el) return;
    el.play()
      .then(() => setAutoplayBlocked(false))
      .catch(() => {});
  };

  // Empty state when no one is sharing
  if (!activeId) {
    return (
      <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden rounded-2xl border border-white/[0.06] bg-[#1e1f22] p-6 text-center">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(88,101,242,0.12)_0%,transparent_65%)]" />

        <div className="relative z-10 flex max-w-md flex-col items-center">
          <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-white/10 bg-[#2b2d31] shadow-xl">
            <MonitorUp className="h-8 w-8 text-[#5865f2]" />
          </div>
          <h2 className="text-xl font-bold text-white">No one is sharing right now</h2>
          <p className="mt-2 text-sm leading-relaxed text-[#949ba4]">
            Share your game, browser tab, or movie player at up to 60 FPS with system audio — or
            switch to Watch Party mode to sync a YouTube or MP4 link.
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onStartShare}
              className="flex items-center gap-2 rounded-xl bg-[#5865f2] px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-[#5865f2]/25 transition hover:bg-[#4752c4] active:scale-95"
            >
              <MonitorUp className="h-4 w-4" />
              Share Screen
            </button>
            <button
              type="button"
              onClick={onSwitchToWatch}
              className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#2b2d31] px-5 py-2.5 text-sm font-semibold text-[#dbdee1] transition hover:bg-[#3f4147] hover:text-white active:scale-95"
            >
              <Film className="h-4 w-4" />
              Watch Party
            </button>
          </div>

          <div className="mt-8 flex items-center gap-2 rounded-full border border-white/[0.06] bg-[#2b2d31]/80 px-3.5 py-1.5 text-xs text-[#949ba4]">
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
                {id === selfId ? 'Your Screen' : p?.name || 'Stream'}
              </button>
            );
          })}
        </div>
      )}

      {/* Top-left LIVE info badge */}
      <div className="pointer-events-none absolute left-3 top-3 z-10 flex items-center gap-2">
        <span className="flex items-center gap-1.5 rounded-md bg-[#da373c] px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white shadow-lg">
          <Radio className="h-3 w-3 animate-pulse" />
          Live
        </span>
        <span className="rounded-md bg-black/65 px-2.5 py-0.5 text-xs font-semibold text-white backdrop-blur">
          {isLocal ? 'You are sharing' : activeSharer?.name || 'Streamer'}
        </span>
        {stats && (
          <span className="hidden rounded-md bg-black/65 px-2 py-0.5 font-mono text-[11px] text-[#dbdee1] backdrop-blur sm:inline">
            {stats.width}×{stats.height}
            {stats.fps ? ` • ${stats.fps} FPS` : ''}
          </span>
        )}
      </div>

      {/* Video canvas */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center bg-black">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={isLocal || deafened || streamMuted}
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

        {/* Autoplay blocked overlay */}
        {autoplayBlocked && activeStream && (
          <button
            type="button"
            onClick={handleUnblockPlay}
            className="absolute inset-0 flex items-center justify-center bg-black/60 text-sm font-semibold text-white backdrop-blur-sm"
          >
            Click to play stream
          </button>
        )}
      </div>

      {/* Hover overlay controls (bottom bar inside stage) */}
      <div className="absolute bottom-3 left-3 right-3 z-10 flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#1e1f22]/85 px-3 py-2 opacity-100 backdrop-blur-md transition sm:opacity-0 sm:group-hover:opacity-100">
        <div className="flex items-center gap-2.5">
          {isLocal ? (
            <button
              type="button"
              onClick={onStopShare}
              className="flex items-center gap-1.5 rounded-lg bg-[#da373c] px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-[#c03034]"
            >
              <MonitorOff className="h-3.5 w-3.5" />
              Stop Sharing
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setStreamMuted((m) => !m)}
                className="rounded-lg p-1 text-[#dbdee1] transition hover:bg-white/10 hover:text-white"
                title={streamMuted ? 'Unmute stream audio' : 'Mute stream audio'}
              >
                {streamMuted || deafened || streamVolume === 0 ? (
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
                value={streamMuted || deafened ? 0 : streamVolume}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  setStreamVolume(v);
                  if (v > 0 && streamMuted) setStreamMuted(false);
                }}
                className="discord-slider w-20"
                aria-label="Stream volume"
              />
              {!hasAudioTrack && (
                <span className="hidden text-[11px] text-[#949ba4] md:inline">No stream audio</span>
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
