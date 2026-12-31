import React, { useState, useEffect, useCallback } from 'react';
import LandingPage from './components/LandingPage.jsx';
import RoomPage from './components/RoomPage.jsx';

const NAME_STORAGE_KEY = 'syncstream:displayName';

function readRoomFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('room') || '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24);
}

export default function App() {
  const [displayName, setDisplayName] = useState(() => {
    try {
      return localStorage.getItem(NAME_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [initialRoomId, setInitialRoomId] = useState(() => readRoomFromUrl());
  const [activeSession, setActiveSession] = useState(null); // { roomId, name }

  useEffect(() => {
    const onPopState = () => {
      const urlRoom = readRoomFromUrl();
      setInitialRoomId(urlRoom);
      if (!urlRoom) {
        setActiveSession(null);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const persistName = useCallback((name) => {
    setDisplayName(name);
    try {
      localStorage.setItem(NAME_STORAGE_KEY, name);
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleEnterRoom = useCallback(
    (roomId, name) => {
      const cleanRoom = roomId.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24);
      const cleanName = name.trim().slice(0, 28) || 'Guest';
      persistName(cleanName);

      const url = new URL(window.location.href);
      url.searchParams.set('room', cleanRoom);
      window.history.pushState({ roomId: cleanRoom }, '', url.toString());

      setInitialRoomId(cleanRoom);
      setActiveSession({ roomId: cleanRoom, name: cleanName });
    },
    [persistName]
  );

  const handleLeaveRoom = useCallback(() => {
    setActiveSession(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('room');
    window.history.pushState({}, '', url.toString());
    setInitialRoomId('');
  }, []);

  if (activeSession) {
    return (
      <RoomPage
        roomId={activeSession.roomId}
        displayName={activeSession.name}
        onLeave={handleLeaveRoom}
      />
    );
  }

  return (
    <LandingPage
      defaultName={displayName}
      defaultRoomId={initialRoomId}
      onEnterRoom={handleEnterRoom}
    />
  );
}
