import express from 'express';
import http from 'http';
import cors from 'cors';
import { Server } from 'socket.io';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3001;
const CLIENT_DIST = path.resolve(__dirname, '../client/dist');

const app = express();
app.use(cors({ origin: true, credentials: true }));
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: true,
    methods: ['GET', 'POST'],
    credentials: true,
  },
  pingInterval: 10000,
  pingTimeout: 20000,
});

// In-memory store for active rooms
/** @type {Map<string, any>} */
const rooms = new Map();

const AVATAR_COLORS = [
  '#5865f2',
  '#eb459e',
  '#23a559',
  '#f0b232',
  '#00a8fc',
  '#f23f43',
  '#9b59b6',
  '#1abc9c',
  '#e67e22',
  '#57f287',
];

const ROOM_ID_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_MESSAGES = 200;
const MAX_MESSAGE_LENGTH = 1000;
const MAX_NAME_LENGTH = 28;

function generateRoomId() {
  for (let attempt = 0; attempt < 20; attempt++) {
    let partA = '';
    let partB = '';
    const bytes = crypto.randomBytes(8);
    for (let i = 0; i < 4; i++) {
      partA += ROOM_ID_CHARS[bytes[i] % ROOM_ID_CHARS.length];
      partB += ROOM_ID_CHARS[bytes[i + 4] % ROOM_ID_CHARS.length];
    }
    const id = `${partA}-${partB}`;
    if (!rooms.has(id)) return id;
  }
  return crypto.randomUUID().slice(0, 8).toUpperCase();
}

function normalizeRoomId(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 24);
}

function sanitizeName(raw) {
  if (typeof raw !== 'string') return 'Guest';
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, MAX_NAME_LENGTH);
  return cleaned || 'Guest';
}

function isSafeHttpUrl(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function createRoom(roomId) {
  const room = {
    id: roomId,
    createdAt: Date.now(),
    hostId: null,
    mode: 'screen', // 'screen' | 'watch'
    participants: new Map(),
    screenSharers: new Set(),
    messages: [],
    watchParty: {
      url: '',
      type: null, // 'youtube' | 'video' | null
      title: '',
      playing: false,
      currentTime: 0,
      updatedAt: Date.now(),
      updatedById: null,
      updatedByName: null,
      hostOnly: false,
      playbackRate: 1,
    },
  };
  rooms.set(roomId, room);
  return room;
}

function getOrCreateRoom(roomId) {
  return rooms.get(roomId) || createRoom(roomId);
}

function serializeParticipants(room) {
  return Array.from(room.participants.values());
}

function computeLiveWatchState(room) {
  const wp = room.watchParty;
  const elapsed = wp.playing ? (Date.now() - wp.updatedAt) / 1000 : 0;
  return {
    ...wp,
    currentTime: Math.max(0, wp.currentTime + elapsed * (wp.playbackRate || 1)),
    serverTime: Date.now(),
  };
}

function pushSystemMessage(room, text) {
  const msg = {
    id: crypto.randomUUID(),
    type: 'system',
    text,
    timestamp: Date.now(),
  };
  room.messages.push(msg);
  if (room.messages.length > MAX_MESSAGES) {
    room.messages.splice(0, room.messages.length - MAX_MESSAGES);
  }
  io.to(room.id).emit('chat:message', msg);
}

function pickColor(room) {
  const used = new Set(Array.from(room.participants.values()).map((p) => p.color));
  const available = AVATAR_COLORS.find((c) => !used.has(c));
  return available || AVATAR_COLORS[room.participants.size % AVATAR_COLORS.length];
}

function handleUserLeave(socket) {
  const roomId = socket.data.roomId;
  if (!roomId) return;
  const room = rooms.get(roomId);
  socket.data.roomId = null;
  socket.leave(roomId);

  if (!room) return;
  const participant = room.participants.get(socket.id);
  if (!participant) return;

  const wasSharing = room.screenSharers.delete(socket.id);
  room.participants.delete(socket.id);

  socket.to(roomId).emit('room:user-left', {
    userId: socket.id,
    name: participant.name,
  });

  if (wasSharing) {
    io.to(roomId).emit('screen:sharers', {
      sharerIds: Array.from(room.screenSharers),
    });
  }

  pushSystemMessage(room, `${participant.name} left the room`);

  if (room.participants.size === 0) {
    rooms.delete(roomId);
    return;
  }

  if (room.hostId === socket.id) {
    const nextHost = room.participants.values().next().value;
    room.hostId = nextHost.id;
    io.to(roomId).emit('room:host-changed', {
      hostId: nextHost.id,
      hostName: nextHost.name,
    });
    pushSystemMessage(room, `${nextHost.name} is now the room host`);
  }
}

// REST Endpoints
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    activeRooms: rooms.size,
    uptime: Math.floor(process.uptime()),
  });
});

app.post('/api/rooms', (_req, res) => {
  const roomId = generateRoomId();
  createRoom(roomId);
  res.status(201).json({ roomId });
});

app.get('/api/rooms/:roomId', (req, res) => {
  const roomId = normalizeRoomId(req.params.roomId);
  if (!roomId) {
    return res.status(400).json({ exists: false, error: 'Invalid room ID' });
  }
  const room = rooms.get(roomId);
  if (!room) {
    return res.json({ exists: false, roomId, participantCount: 0 });
  }
  return res.json({
    exists: true,
    roomId: room.id,
    participantCount: room.participants.size,
    mode: room.mode,
    activeSharers: room.screenSharers.size,
  });
});

// Socket.io Real-time Handling
io.on('connection', (socket) => {
  socket.data.roomId = null;

  socket.on('room:join', ({ roomId: rawRoomId, name: rawName } = {}, callback) => {
    const roomId = normalizeRoomId(rawRoomId);
    if (!roomId || roomId.length < 3) {
      const err = 'Please enter a valid Room ID (at least 3 characters).';
      if (typeof callback === 'function') callback({ ok: false, error: err });
      else socket.emit('room:error', { message: err });
      return;
    }

    // Leave any previous room this socket was in
    if (socket.data.roomId) {
      handleUserLeave(socket);
    }

    const room = getOrCreateRoom(roomId);
    const name = sanitizeName(rawName);
    const participant = {
      id: socket.id,
      name,
      color: pickColor(room),
      joinedAt: Date.now(),
      voiceJoined: false,
      muted: true,
      deafened: false,
      speaking: false,
      sharingScreen: false,
    };

    const existingParticipants = serializeParticipants(room);
    room.participants.set(socket.id, participant);
    if (!room.hostId || !room.participants.has(room.hostId)) {
      room.hostId = socket.id;
    }

    socket.data.roomId = roomId;
    socket.join(roomId);

    // Send full initial state to joining socket
    const initialState = {
      roomId: room.id,
      selfId: socket.id,
      hostId: room.hostId,
      mode: room.mode,
      participants: serializeParticipants(room),
      sharerIds: Array.from(room.screenSharers),
      messages: room.messages,
      watchParty: computeLiveWatchState(room),
    };

    socket.emit('room:state', initialState);
    if (typeof callback === 'function') callback({ ok: true, state: initialState });

    // Notify existing peers so they create WebRTC offers to this new user
    socket.to(roomId).emit('room:user-joined', {
      participant,
      existingCount: existingParticipants.length,
    });

    pushSystemMessage(room, `${name} joined the room`);
  });

  socket.on('room:leave', () => {
    handleUserLeave(socket);
  });

  socket.on('disconnect', () => {
    handleUserLeave(socket);
  });

  // Switch between Screen Share & Watch Party mode
  socket.on('room:mode-change', ({ mode } = {}) => {
    const roomId = socket.data.roomId;
    if (!roomId) return;
    const room = rooms.get(roomId);
    if (!room) return;
    const participant = room.participants.get(socket.id);
    if (!participant) return;
    if (mode !== 'screen' && mode !== 'watch') return;
    if (room.mode === mode) return;

    room.mode = mode;
    io.to(roomId).emit('room:mode-change', {
      mode,
      byId: socket.id,
      byName: participant.name,
    });

    const label = mode === 'watch' ? 'Watch Party' : 'Screen Share';
    pushSystemMessage(room, `${participant.name} switched to ${label} mode`);
  });

  // Text Chat
  socket.on('chat:send', ({ text } = {}) => {
    const roomId = socket.data.roomId;
    if (!roomId) return;
    const room = rooms.get(roomId);
    if (!room) return;
    const participant = room.participants.get(socket.id);
    if (!participant) return;

    if (typeof text !== 'string') return;
    const trimmed = text.trim().slice(0, MAX_MESSAGE_LENGTH);
    if (!trimmed) return;

    const msg = {
      id: crypto.randomUUID(),
      type: 'user',
      senderId: socket.id,
      senderName: participant.name,
      senderColor: participant.color,
      text: trimmed,
      timestamp: Date.now(),
    };

    room.messages.push(msg);
    if (room.messages.length > MAX_MESSAGES) {
      room.messages.splice(0, room.messages.length - MAX_MESSAGES);
    }
    io.to(roomId).emit('chat:message', msg);
  });

  // Voice status updates (joined, muted, deafened, speaking)
  socket.on('voice:state', (patch = {}) => {
    const roomId = socket.data.roomId;
    if (!roomId) return;
    const room = rooms.get(roomId);
    if (!room) return;
    const participant = room.participants.get(socket.id);
    if (!participant) return;

    const prevVoiceJoined = participant.voiceJoined;
    if (typeof patch.voiceJoined === 'boolean') participant.voiceJoined = patch.voiceJoined;
    if (typeof patch.muted === 'boolean') participant.muted = patch.muted;
    if (typeof patch.deafened === 'boolean') participant.deafened = patch.deafened;
    if (typeof patch.speaking === 'boolean') participant.speaking = patch.speaking;

    io.to(roomId).emit('voice:state', {
      userId: socket.id,
      voiceJoined: participant.voiceJoined,
      muted: participant.muted,
      deafened: participant.deafened,
      speaking: participant.speaking,
    });

    if (prevVoiceJoined !== participant.voiceJoined) {
      pushSystemMessage(
        room,
        participant.voiceJoined
          ? `${participant.name} joined voice chat`
          : `${participant.name} left voice chat`
      );
    }
  });

  // Screen Sharing lifecycle
  socket.on('screen:start', () => {
    const roomId = socket.data.roomId;
    if (!roomId) return;
    const room = rooms.get(roomId);
    if (!room) return;
    const participant = room.participants.get(socket.id);
    if (!participant) return;

    const alreadySharing = room.screenSharers.has(socket.id);
    room.screenSharers.add(socket.id);
    participant.sharingScreen = true;

    io.to(roomId).emit('screen:sharers', {
      sharerIds: Array.from(room.screenSharers),
    });

    if (!alreadySharing) {
      pushSystemMessage(room, `${participant.name} started sharing their screen`);
    }
  });

  socket.on('screen:stop', () => {
    const roomId = socket.data.roomId;
    if (!roomId) return;
    const room = rooms.get(roomId);
    if (!room) return;
    const participant = room.participants.get(socket.id);
    if (!participant) return;

    const wasSharing = room.screenSharers.delete(socket.id);
    participant.sharingScreen = false;

    io.to(roomId).emit('screen:sharers', {
      sharerIds: Array.from(room.screenSharers),
    });

    if (wasSharing) {
      socket.to(roomId).emit('screen:stopped', { sharerId: socket.id });
      pushSystemMessage(room, `${participant.name} stopped sharing their screen`);
    }
  });

  // Unified WebRTC Signaling Relay (voice & screen share)
  socket.on('webrtc:signal', (payload = {}) => {
    const roomId = socket.data.roomId;
    if (!roomId) return;
    const room = rooms.get(roomId);
    if (!room) return;

    const { to, kind, sharerId, viewerId, data } = payload;
    if (!to || !data || (kind !== 'voice' && kind !== 'screen')) return;
    if (!room.participants.has(to)) return;

    io.to(to).emit('webrtc:signal', {
      from: socket.id,
      kind,
      sharerId: sharerId || null,
      viewerId: viewerId || null,
      data,
    });
  });

  // Watch Party Sync Controls
  socket.on('watch:load', ({ url, type, title } = {}) => {
    const roomId = socket.data.roomId;
    if (!roomId) return;
    const room = rooms.get(roomId);
    if (!room) return;
    const participant = room.participants.get(socket.id);
    if (!participant) return;

    if (room.watchParty.hostOnly && room.hostId !== socket.id) {
      socket.emit('room:error', { message: 'Only the host can change the video right now.' });
      return;
    }

    if (!isSafeHttpUrl(url) || (type !== 'youtube' && type !== 'video')) {
      socket.emit('room:error', { message: 'Invalid video URL.' });
      return;
    }

    const cleanTitle = typeof title === 'string' ? title.trim().slice(0, 120) : '';
    room.watchParty = {
      ...room.watchParty,
      url: url.trim(),
      type,
      title: cleanTitle,
      playing: true,
      currentTime: 0,
      playbackRate: 1,
      updatedAt: Date.now(),
      updatedById: socket.id,
      updatedByName: participant.name,
    };

    io.to(roomId).emit('watch:state', {
      ...computeLiveWatchState(room),
      action: 'load',
    });

    const label = type === 'youtube' ? 'a YouTube video' : 'a video stream';
    pushSystemMessage(room, `${participant.name} loaded ${cleanTitle || label}`);
  });

  socket.on('watch:sync', ({ action, currentTime, playbackRate } = {}) => {
    const roomId = socket.data.roomId;
    if (!roomId) return;
    const room = rooms.get(roomId);
    if (!room) return;
    const participant = room.participants.get(socket.id);
    if (!participant) return;
    if (!room.watchParty.url) return;

    if (room.watchParty.hostOnly && room.hostId !== socket.id) {
      socket.emit('watch:state', {
        ...computeLiveWatchState(room),
        action: 'reject',
      });
      return;
    }

    const time = typeof currentTime === 'number' && Number.isFinite(currentTime)
      ? Math.max(0, currentTime)
      : computeLiveWatchState(room).currentTime;

    if (action === 'play') {
      room.watchParty.playing = true;
      room.watchParty.currentTime = time;
    } else if (action === 'pause') {
      room.watchParty.playing = false;
      room.watchParty.currentTime = time;
    } else if (action === 'seek') {
      room.watchParty.currentTime = time;
    } else if (action === 'rate') {
      const rate = typeof playbackRate === 'number' && playbackRate >= 0.25 && playbackRate <= 2
        ? playbackRate
        : 1;
      room.watchParty.currentTime = time;
      room.watchParty.playbackRate = rate;
    } else {
      return;
    }

    room.watchParty.updatedAt = Date.now();
    room.watchParty.updatedById = socket.id;
    room.watchParty.updatedByName = participant.name;

    socket.to(roomId).emit('watch:state', {
      ...computeLiveWatchState(room),
      action,
    });
  });

  socket.on('watch:host-only', ({ hostOnly } = {}) => {
    const roomId = socket.data.roomId;
    if (!roomId) return;
    const room = rooms.get(roomId);
    if (!room) return;
    if (room.hostId !== socket.id) return;

    room.watchParty.hostOnly = Boolean(hostOnly);
    io.to(roomId).emit('watch:host-only', { hostOnly: room.watchParty.hostOnly });

    const participant = room.participants.get(socket.id);
    if (participant) {
      pushSystemMessage(
        room,
        room.watchParty.hostOnly
          ? `${participant.name} enabled host-only playback control`
          : `${participant.name} allowed everyone to control playback`
      );
    }
  });

  socket.on('watch:request-state', () => {
    const roomId = socket.data.roomId;
    if (!roomId) return;
    const room = rooms.get(roomId);
    if (!room) return;

    socket.emit('watch:state', {
      ...computeLiveWatchState(room),
      action: 'resync',
    });
  });

  // Periodic heartbeat from host to keep everyone tightly locked without spam
  socket.on('watch:heartbeat', ({ currentTime, playing } = {}) => {
    const roomId = socket.data.roomId;
    if (!roomId) return;
    const room = rooms.get(roomId);
    if (!room) return;
    if (room.hostId !== socket.id || !room.watchParty.url) return;

    if (typeof currentTime === 'number' && Number.isFinite(currentTime)) {
      room.watchParty.currentTime = Math.max(0, currentTime);
      room.watchParty.updatedAt = Date.now();
    }
    if (typeof playing === 'boolean') {
      room.watchParty.playing = playing;
    }

    socket.to(roomId).emit('watch:heartbeat', {
      currentTime: room.watchParty.currentTime,
      playing: room.watchParty.playing,
      serverTime: Date.now(),
      playbackRate: room.watchParty.playbackRate || 1,
    });
  });
});

// Serve built client in production
if (fs.existsSync(CLIENT_DIST)) {
  app.use(express.static(CLIENT_DIST));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) {
      return next();
    }
    return res.sendFile(path.join(CLIENT_DIST, 'index.html'));
  });
}

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[SyncStream] Server running on http://localhost:${PORT}`);
});

function shutdown() {
  io.close(() => {
    server.close(() => process.exit(0));
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
