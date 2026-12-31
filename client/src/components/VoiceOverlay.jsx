import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Mic,
  MicOff,
  HeadphoneOff,
  Eye,
  EyeOff,
  Users,
  GripVertical,
} from 'lucide-react';

const MODE_STORAGE_KEY = 'syncstream:voiceOverlayMode';
const POS_STORAGE_KEY = 'syncstream:voiceOverlayPos';

const MODES = [
  { id: 'speaking', label: 'Speaking only' },
  { id: 'all', label: 'All in voice' },
  { id: 'hidden', label: 'Hidden' },
];

export default function VoiceOverlay({
  participants,
  selfId,
  mode,
  isFullscreen,
  containerRef,
}) {
  const [overlayMode, setOverlayMode] = useState(() => {
    try {
      const saved = localStorage.getItem(MODE_STORAGE_KEY);
      if (saved === 'speaking' || saved === 'all' || saved === 'hidden') return saved;
    } catch {
      // ignore
    }
    return 'speaking';
  });

  const [hovered, setHovered] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [position, setPosition] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(POS_STORAGE_KEY) || 'null');
      if (saved && typeof saved.x === 'number' && typeof saved.y === 'number') {
        return saved;
      }
    } catch {
      // ignore
    }
    return null; // null = default top-right anchor
  });

  const overlayRef = useRef(null);
  const dragOffsetRef = useRef({ x: 0, y: 0 });

  // Persist user preferences
  useEffect(() => {
    try {
      localStorage.setItem(MODE_STORAGE_KEY, overlayMode);
    } catch {
      // ignore
    }
  }, [overlayMode]);

  useEffect(() => {
    if (!position) return;
    try {
      localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(position));
    } catch {
      // ignore
    }
  }, [position]);

  // Keep dragged overlay inside bounds if window resizes or fullscreen toggles
  useEffect(() => {
    if (!position) return;
    const clamp = () => {
      const parent = containerRef?.current;
      const el = overlayRef.current;
      if (!parent || !el) return;
      const pRect = parent.getBoundingClientRect();
      const eRect = el.getBoundingClientRect();
      const maxX = Math.max(8, pRect.width - eRect.width - 8);
      const maxY = Math.max(8, pRect.height - eRect.height - 8);
      setPosition((prev) => {
        if (!prev) return null;
        const nx = Math.min(Math.max(8, prev.x), maxX);
        const ny = Math.min(Math.max(8, prev.y), maxY);
        if (nx === prev.x && ny === prev.y) return prev;
        return { x: nx, y: ny };
      });
    };
    window.addEventListener('resize', clamp);
    return () => window.removeEventListener('resize', clamp);
  }, [position, containerRef, isFullscreen]);

  // Pointer drag handlers for PC users
  const handlePointerDown = useCallback((e) => {
    if (e.button !== 0) return;
    const parent = containerRef?.current;
    const el = overlayRef.current;
    if (!parent || !el) return;

    const eRect = el.getBoundingClientRect();
    dragOffsetRef.current = {
      x: e.clientX - eRect.left,
      y: e.clientY - eRect.top,
    };
    setDragging(true);
    e.currentTarget.setPointerCapture?.(e.pointerId);
    e.preventDefault();
  }, [containerRef]);

  useEffect(() => {
    if (!dragging) return;

    const onMove = (e) => {
      const parent = containerRef?.current;
      const el = overlayRef.current;
      if (!parent || !el) return;
      const pRect = parent.getBoundingClientRect();
      const eRect = el.getBoundingClientRect();
      const rawX = e.clientX - pRect.left - dragOffsetRef.current.x;
      const rawY = e.clientY - pRect.top - dragOffsetRef.current.y;
      const maxX = Math.max(8, pRect.width - eRect.width - 8);
      const maxY = Math.max(8, pRect.height - eRect.height - 8);
      setPosition({
        x: Math.min(Math.max(8, rawX), maxX),
        y: Math.min(Math.max(8, rawY), maxY),
      });
    };

    const onUp = () => setDragging(false);

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [dragging, containerRef]);

  const cycleMode = useCallback(() => {
    setOverlayMode((prev) => {
      const idx = MODES.findIndex((m) => m.id === prev);
      return MODES[(idx + 1) % MODES.length].id;
    });
  }, []);

  const voiceParticipants = participants.filter((p) => p.voiceJoined);
  const activeSpeakers = voiceParticipants.filter(
    (p) => p.speaking && !p.muted && !p.deafened
  );

  // Only show on desktop/PC screens when at least one person is in voice
  if (voiceParticipants.length === 0) return null;

  const visibleList =
    overlayMode === 'hidden'
      ? []
      : overlayMode === 'speaking'
      ? hovered
        ? voiceParticipants
        : activeSpeakers
      : voiceParticipants;

  const defaultTopClass = isFullscreen
    ? 'top-4'
    : mode === 'watch'
    ? 'top-[76px]'
    : 'top-14';

  const positionStyle = position
    ? { left: `${position.x}px`, top: `${position.y}px` }
    : undefined;

  const currentModeInfo = MODES.find((m) => m.id === overlayMode) || MODES[0];

  return (
    <div
      ref={overlayRef}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={positionStyle}
      className={`pointer-events-none absolute z-30 hidden select-none flex-col items-end gap-1.5 sm:flex ${
        position ? '' : `${defaultTopClass} right-5`
      } ${dragging ? 'cursor-grabbing' : ''}`}
    >
      {/* Tiny semi-hidden control pill (auto-dims when idle, brightens on hover) */}
      <div
        className={`pointer-events-auto flex items-center gap-1 rounded-full border border-white/10 bg-[#1e1f22]/75 px-1.5 py-1 text-[10px] font-semibold text-[#dbdee1] backdrop-blur-md transition-all duration-200 ${
          hovered || dragging
            ? 'opacity-100 shadow-lg'
            : overlayMode === 'hidden'
            ? 'opacity-25 hover:opacity-100'
            : activeSpeakers.length > 0
            ? 'opacity-65'
            : 'opacity-30'
        }`}
      >
        <button
          type="button"
          onPointerDown={handlePointerDown}
          title="Drag overlay anywhere on the video"
          className="flex cursor-grab items-center rounded p-0.5 text-[#949ba4] transition hover:bg-white/10 hover:text-white active:cursor-grabbing"
          aria-label="Drag voice overlay"
        >
          <GripVertical className="h-3 w-3" />
        </button>

        <button
          type="button"
          onClick={cycleMode}
          title={`Voice overlay: ${currentModeInfo.label} (click to switch)`}
          className="flex items-center gap-1 rounded-full px-1.5 py-0.5 transition hover:bg-white/10 hover:text-white"
        >
          {overlayMode === 'hidden' ? (
            <EyeOff className="h-3 w-3 text-[#949ba4]" />
          ) : overlayMode === 'all' ? (
            <Users className="h-3 w-3 text-[#5865f2]" />
          ) : (
            <Eye className="h-3 w-3 text-[#23a559]" />
          )}
          <span className="flex items-center gap-1">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                activeSpeakers.length > 0
                  ? 'animate-pulse bg-[#23a559]'
                  : 'bg-[#80848e]'
              }`}
            />
            {hovered || dragging ? currentModeInfo.label : voiceParticipants.length}
          </span>
        </button>
      </div>

      {/* Discord-style speaking pills */}
      {visibleList.length > 0 && (
        <div className="flex flex-col items-end gap-1.5">
          {visibleList.map((p) => {
            const isSpeaking = p.speaking && !p.muted && !p.deafened;
            const isSelf = p.id === selfId;
            const initial = (p.name || '?').slice(0, 1).toUpperCase();

            return (
              <div
                key={p.id}
                className={`flex items-center gap-2 rounded-full border py-1 pl-1 pr-2.5 backdrop-blur-md transition-all duration-150 animate-fade-in ${
                  isSpeaking
                    ? 'border-[#23a559]/70 bg-[#1e1f22]/85 opacity-100 shadow-lg shadow-[#23a559]/20'
                    : hovered
                    ? 'border-white/10 bg-[#1e1f22]/75 opacity-90'
                    : 'border-white/[0.06] bg-[#1e1f22]/55 opacity-70'
                }`}
              >
                {/* Avatar with glowing green Discord speaking ring */}
                <div
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white transition-all duration-150 ${
                    isSpeaking
                      ? 'ring-2 ring-[#23a559] ring-offset-1 ring-offset-[#1e1f22]'
                      : 'opacity-85'
                  }`}
                  style={{ backgroundColor: p.color || '#5865f2' }}
                >
                  {initial}
                </div>

                {/* Name */}
                <span
                  className={`max-w-[120px] truncate text-xs font-semibold leading-none ${
                    isSpeaking ? 'text-white' : 'text-[#dbdee1]'
                  }`}
                >
                  {p.name}
                  {isSelf && (
                    <span className="ml-1 text-[10px] font-normal text-[#949ba4]">(you)</span>
                  )}
                </span>

                {/* Speaking wave / mute / deafen icon */}
                {isSpeaking ? (
                  <span className="flex h-3 items-end gap-[2px]" aria-label="Speaking">
                    <span className="h-2 w-[2px] animate-pulse rounded-full bg-[#23a559]" />
                    <span
                      className="h-3 w-[2px] animate-pulse rounded-full bg-[#57f287]"
                      style={{ animationDelay: '120ms' }}
                    />
                    <span
                      className="h-1.5 w-[2px] animate-pulse rounded-full bg-[#23a559]"
                      style={{ animationDelay: '240ms' }}
                    />
                  </span>
                ) : p.deafened ? (
                  <HeadphoneOff className="h-3 w-3 shrink-0 text-[#f23f43]" />
                ) : p.muted ? (
                  <MicOff className="h-3 w-3 shrink-0 text-[#f23f43]" />
                ) : (
                  <Mic className="h-3 w-3 shrink-0 text-[#949ba4]" />
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
