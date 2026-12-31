---
title: SyncStream
emoji: 🎬
colorFrom: indigo
colorTo: green
sdk: docker
app_port: 7860
pinned: false
---

# SyncStream

A real-time Watch Party and Game Streaming platform combining Discord-style screen sharing, voice/text chat, and Teleparty-style synchronized video playback.

## Tech Stack
- **Frontend:** React (Vite) + Tailwind CSS + Lucide React
- **Backend:** Node.js + Express + Socket.io (signaling, chat, and playback sync)
- **Streaming & Voice:** Native WebRTC (`RTCPeerConnection`) using Google's public STUN servers (`stun:stun.l.google.com:19302`, `stun:stun1.l.google.com:19302`)

## Project Structure
```text
├── package.json              # Root scripts to install, run dev concurrently, build & start
├── server/
│   ├── package.json
│   └── index.js              # Express API + Socket.io room, signaling, chat & sync server
└── client/
    ├── package.json
    ├── vite.config.js        # Proxies /api and /socket.io to localhost:3001
    ├── index.html
    └── src/
        ├── main.jsx
        ├── index.css
        ├── App.jsx
        ├── utils/
        │   ├── iceServers.js # Google public STUN configuration
        │   ├── videoUrl.js   # YouTube & direct video URL parser
        │   └── youtubeApi.js # YouTube IFrame Player API loader
        └── components/
            ├── LandingPage.jsx
            ├── RoomPage.jsx
            ├── TopBar.jsx
            ├── ScreenShareStage.jsx
            ├── WatchPartyStage.jsx
            ├── Sidebar.jsx
            ├── ChatPanel.jsx
            ├── ParticipantsPanel.jsx
            ├── ControlBar.jsx
            └── Toast.jsx
```

## Quick Start (Local Development)

1. **Install all dependencies** (root, server, and client):
   ```bash
   npm run install:all
   ```

2. **Run both backend and frontend concurrently:**
   ```bash
   npm run dev
   ```
   - Frontend (Vite): `http://localhost:5173`
   - Backend (Express + Socket.io): `http://localhost:3001`

3. **Open two browser tabs** at `http://localhost:5173`, create a room in one, and paste the invite link (`?room=XXXX-XXXX`) in the other to test screen sharing, voice chat, text chat, and synchronized Watch Party playback.

## Production Build

```bash
npm run build
npm start
```
The Express server will serve the built React client and Socket.io server together at `http://localhost:3001`.
