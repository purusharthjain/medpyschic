import { useCallback, useEffect, useRef, useState } from 'react';
import type { ClientMessage, RoomStateView, ServerMessage } from '../shared/types';

const SESSION_KEY = 'medpsychic_session';

interface SavedSession {
  roomCode: string;
  playerId: string;
  reconnectToken: string;
}

export function useMedPsychicSocket() {
  const [connected, setConnected] = useState(false);
  const [roomState, setRoomState] = useState<RoomStateView | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const pendingQueueRef = useRef<ClientMessage[]>([]);
  const intentionalCloseRef = useRef(false);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearSavedSession = useCallback(() => {
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // Ignore storage error
    }
  }, []);

  const saveSession = useCallback((session: SavedSession) => {
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } catch {
      // Ignore storage error
    }
  }, []);

  const readSavedSession = useCallback((): SavedSession | null => {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as SavedSession;
      if (parsed?.roomCode && parsed?.playerId && parsed?.reconnectToken) {
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  }, []);

  const sendMessage = useCallback((msg: ClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    } else {
      pendingQueueRef.current.push(msg);
    }
  }, []);

  useEffect(() => {
    intentionalCloseRef.current = false;

    const connect = () => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnected(true);
        setErrorMessage(null);

        const saved = readSavedSession();
        if (saved && pendingQueueRef.current.length === 0) {
          ws.send(
            JSON.stringify({
              type: 'room:rejoin',
              roomCode: saved.roomCode,
              playerId: saved.playerId,
              reconnectToken: saved.reconnectToken,
            } satisfies ClientMessage)
          );
        }

        while (pendingQueueRef.current.length > 0) {
          const next = pendingQueueRef.current.shift();
          if (next) ws.send(JSON.stringify(next));
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as ServerMessage;
          if (msg.type === 'session:joined') {
            saveSession({
              roomCode: msg.roomCode,
              playerId: msg.playerId,
              reconnectToken: msg.reconnectToken,
            });
          } else if (msg.type === 'room:state') {
            setRoomState(msg.state);
            setErrorMessage(null);
          } else if (msg.type === 'room:error') {
            setErrorMessage(msg.message);
          } else if (msg.type === 'room:closed') {
            clearSavedSession();
            setRoomState(null);
            setErrorMessage(msg.reason);
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        setConnected(false);
        if (!intentionalCloseRef.current) {
          reconnectTimerRef.current = setTimeout(connect, 1500);
        }
      };
    };

    connect();

    return () => {
      intentionalCloseRef.current = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) wsRef.current.close();
    };
  }, [clearSavedSession, readSavedSession, saveSession]);

  const leaveRoom = useCallback(() => {
    clearSavedSession();
    sendMessage({ type: 'room:leave' });
    setRoomState(null);
    setErrorMessage(null);
  }, [clearSavedSession, sendMessage]);

  const dismissError = useCallback(() => {
    setErrorMessage(null);
  }, []);

  return {
    connected,
    roomState,
    errorMessage,
    dismissError,
    sendMessage,
    leaveRoom,
  };
}
