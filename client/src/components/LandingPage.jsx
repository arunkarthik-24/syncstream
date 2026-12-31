import React, { useState, useEffect } from 'react';
import {
  Tv2,
  MonitorUp,
  Headphones,
  Play,
  ArrowRight,
  Plus,
  Loader2,
  Users,
  Sparkles,
  ShieldCheck,
} from 'lucide-react';

export default function LandingPage({ defaultName, defaultRoomId, onEnterRoom }) {
  const [name, setName] = useState(defaultName || '');
  const [roomId, setRoomId] = useState(defaultRoomId || '');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [roomInfo, setRoomInfo] = useState(null);

  useEffect(() => {
    if (defaultRoomId) {
      setRoomId(defaultRoomId);
    }
  }, [defaultRoomId]);

  // Check invite room status if user arrived via a shareable link
  useEffect(() => {
    const cleaned = roomId.trim().toUpperCase();
    if (cleaned.length < 3) {
      setRoomInfo(null);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/rooms/${encodeURIComponent(cleaned)}`);
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) {
          setRoomInfo(data.exists ? data : null);
        }
      } catch {
        if (!cancelled) setRoomInfo(null);
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [roomId]);

  const validateName = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Please enter a Display Name first.');
      return null;
    }
    setError('');
    return trimmed;
  };

  const handleCreateRoom = async () => {
    const trimmedName = validateName();
    if (!trimmedName) return;

    setCreating(true);
    try {
      const res = await fetch('/api/rooms', { method: 'POST' });
      if (!res.ok) throw new Error('Failed to create room');
      const data = await res.json();
      onEnterRoom(data.roomId, trimmedName);
    } catch {
      // Fallback to client-generated ID if REST unreachable (socket creates on join)
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      let id = '';
      for (let i = 0; i < 8; i++) {
        if (i === 4) id += '-';
        id += chars[Math.floor(Math.random() * chars.length)];
      }
      onEnterRoom(id, trimmedName);
    } finally {
      setCreating(false);
    }
  };

  const handleJoinRoom = (e) => {
    e.preventDefault();
    const trimmedName = validateName();
    if (!trimmedName) return;

    const cleanedRoom = roomId.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
    if (cleanedRoom.length < 3) {
      setError('Please enter a valid Room ID to join (e.g. ABCD-1234).');
      return;
    }
    onEnterRoom(cleanedRoom, trimmedName);
  };

  return (
    <div className="bg-discord-grid relative flex min-h-screen flex-col overflow-hidden bg-[#1e1f22] text-[#dbdee1]">
      {/* Header */}
      <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#5865f2] shadow-lg shadow-[#5865f2]/30">
            <Tv2 className="h-5 w-5 text-white" />
          </div>
          <div>
            <span className="text-lg font-extrabold tracking-tight text-white">SyncStream</span>
            <span className="ml-2 rounded-full bg-[#5865f2]/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#9aa3ff]">
              Beta
            </span>
          </div>
        </div>

        <div className="hidden items-center gap-5 text-xs font-medium text-[#949ba4] sm:flex">
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#23a559]" />
            WebRTC P2P Low Latency
          </span>
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-[#5865f2]" />
            No Account Required
          </span>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col items-center justify-center gap-12 px-6 pb-16 pt-6 lg:flex-row lg:gap-16">
        {/* Left Hero */}
        <div className="max-w-xl text-center lg:text-left">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#2b2d31]/80 px-3.5 py-1.5 text-xs font-medium text-[#dbdee1] backdrop-blur">
            <Sparkles className="h-3.5 w-3.5 text-[#5865f2]" />
            Discord Screen Share + Teleparty Sync in One Room
          </div>

          <h1 className="text-4xl font-extrabold leading-tight tracking-tight text-white sm:text-5xl lg:text-[54px]">
            Stream games &amp; watch{' '}
            <span className="bg-gradient-to-r from-[#7289da] via-[#5865f2] to-[#23a559] bg-clip-text text-transparent">
              in perfect sync.
            </span>
          </h1>

          <p className="mt-5 text-base leading-relaxed text-[#949ba4] sm:text-lg">
            Spin up a private room in seconds. Share your screen at 60 FPS with system audio,
            watch YouTube or MP4 links frame-synced with friends, and hang out with live voice and
            text chat.
          </p>

          <div className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[
              {
                icon: MonitorUp,
                title: '60 FPS Screen Share',
                desc: 'Share games, tabs, or movies with audio',
                accent: 'text-[#5865f2]',
              },
              {
                icon: Play,
                title: 'Synced Watch Party',
                desc: 'YouTube & MP4 play, pause, seek in sync',
                accent: 'text-[#23a559]',
              },
              {
                icon: Headphones,
                title: 'Live Voice & Chat',
                desc: 'Mute, deafen & speaking rings built in',
                accent: 'text-[#f0b232]',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-xl border border-white/[0.06] bg-[#2b2d31]/70 p-3.5 text-left backdrop-blur"
                >
                  <Icon className={`mb-2 h-5 w-5 ${item.accent}`} />
                  <h3 className="text-sm font-semibold text-[#f2f3f5]">{item.title}</h3>
                  <p className="mt-0.5 text-xs text-[#949ba4]">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Join/Create Card */}
        <div className="w-full max-w-md rounded-2xl border border-white/[0.08] bg-[#2b2d31]/95 p-6 shadow-2xl shadow-black/40 backdrop-blur-xl sm:p-7">
          <div className="mb-5">
            <h2 className="text-xl font-bold text-white">
              {defaultRoomId ? 'Join Invite Room' : 'Jump into a Room'}
            </h2>
            <p className="mt-1 text-sm text-[#949ba4]">
              {defaultRoomId
                ? `You've been invited to room ${defaultRoomId}.`
                : 'Pick a display name to create or join a watch party.'}
            </p>
          </div>

          {error && (
            <div className="mb-4 rounded-lg border border-[#da373c]/40 bg-[#da373c]/15 px-3.5 py-2.5 text-sm text-[#ffb4b6]">
              {error}
            </div>
          )}

          {/* Display Name */}
          <div className="mb-5">
            <label
              htmlFor="display-name"
              className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[#b5bac1]"
            >
              Display Name
            </label>
            <input
              id="display-name"
              type="text"
              maxLength={28}
              placeholder="e.g. Alex, PixelNinja..."
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !roomId.trim()) {
                  handleCreateRoom();
                }
              }}
              className="w-full rounded-lg border border-transparent bg-[#1e1f22] px-3.5 py-3 text-sm text-white placeholder-[#6d6f78] outline-none transition focus:border-[#5865f2] focus:ring-2 focus:ring-[#5865f2]/30"
              autoFocus
            />
          </div>

          {/* Create Room Button */}
          <button
            type="button"
            onClick={handleCreateRoom}
            disabled={creating}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#5865f2] px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-[#5865f2]/25 transition hover:bg-[#4752c4] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {creating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Creating Room...
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" />
                Create New Room
              </>
            )}
          </button>

          {/* Divider */}
          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-white/[0.08]" />
            <span className="text-[11px] font-semibold uppercase tracking-widest text-[#949ba4]">
              or join existing
            </span>
            <div className="h-px flex-1 bg-white/[0.08]" />
          </div>

          {/* Join Room Form */}
          <form onSubmit={handleJoinRoom} className="space-y-3">
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label
                  htmlFor="room-id"
                  className="text-xs font-bold uppercase tracking-wider text-[#b5bac1]"
                >
                  Room ID
                </label>
                {roomInfo && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#23a559]/20 px-2 py-0.5 text-[11px] font-medium text-[#57f287]">
                    <Users className="h-3 w-3" />
                    {roomInfo.participantCount} online
                  </span>
                )}
              </div>
              <input
                id="room-id"
                type="text"
                maxLength={24}
                placeholder="ABCD-1234"
                value={roomId}
                onChange={(e) => {
                  setRoomId(e.target.value.toUpperCase());
                  if (error) setError('');
                }}
                className="w-full rounded-lg border border-transparent bg-[#1e1f22] px-3.5 py-3 font-mono text-sm uppercase tracking-wider text-white placeholder-[#6d6f78] outline-none transition focus:border-[#5865f2] focus:ring-2 focus:ring-[#5865f2]/30"
              />
            </div>

            <button
              type="submit"
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/10 bg-[#313338] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#3f4147] active:scale-[0.99]"
            >
              Join Room
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-[#949ba4]">
            Rooms live in memory — share your room link to invite friends instantly.
          </p>
        </div>
      </main>
    </div>
  );
}
