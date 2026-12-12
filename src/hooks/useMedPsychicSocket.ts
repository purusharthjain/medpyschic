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

  const transportRef = useRef<'ws' | 'sse' | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const sseRef = useRef<EventSource | null>(null);
  const sseClientIdRef = useRef<string | null>(null);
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

  const handleIncomingServerMsg = useCallback(
    (msg: ServerMessage) => {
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
    },
    [clearSavedSession, saveSession]
  );

  const flushQueueViaHttp = useCallback(async (clientId: string) => {
    while (pendingQueueRef.current.length > 0) {
      const next = pendingQueueRef.current.shift();
      if (!next) continue;
      await fetch('/api/client/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId, message: next }),
      }).catch(() => {});
    }
  }, []);

  const sendMessage = useCallback(
    (msg: ClientMessage) => {
      if (
        transportRef.current === 'ws' &&
        wsRef.current &&
        wsRef.current.readyState === WebSocket.OPEN
      ) {
        wsRef.current.send(JSON.stringify(msg));
        return;
      }

      if (transportRef.current === 'sse' && sseClientIdRef.current) {
        const clientId = sseClientIdRef.current;
        fetch('/api/client/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ clientId, message: msg }),
        }).catch(() => {
          pendingQueueRef.current.push(msg);
        });
        return;
      }

      pendingQueueRef.current.push(msg);
    },
    []
  );

  useEffect(() => {
    intentionalCloseRef.current = false;

    const connectSseFallback = async () => {
      if (intentionalCloseRef.current) return;
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // Ignore
        }
        wsRef.current = null;
      }

      try {
        const res = await fetch('/api/client/connect', { method: 'POST' });
        if (!res.ok) throw new Error('HTTP relay unavailable');
        const { clientId } = (await res.json()) as { clientId: string };
        if (intentionalCloseRef.current) return;

        sseClientIdRef.current = clientId;
        const es = new EventSource(`/api/client/events?clientId=${encodeURIComponent(clientId)}`);
        sseRef.current = es;

        es.onopen = () => {
          transportRef.current = 'sse';
          setConnected(true);
          setErrorMessage(null);

          const saved = readSavedSession();
          if (saved && pendingQueueRef.current.length === 0) {
            pendingQueueRef.current.push({
              type: 'room:rejoin',
              roomCode: saved.roomCode,
              playerId: saved.playerId,
              reconnectToken: saved.reconnectToken,
            });
          }
          flushQueueViaHttp(clientId);
        };

        es.onmessage = (event) => {
          try {
            const parsed = JSON.parse(event.data) as ServerMessage;
            handleIncomingServerMsg(parsed);
          } catch {
            // Ignore malformed frame
          }
        };

        es.onerror = () => {
          if (intentionalCloseRef.current) return;
          setConnected(false);
          es.close();
          sseRef.current = null;
          sseClientIdRef.current = null;
          transportRef.current = null;
          reconnectTimerRef.current = setTimeout(connectPrimary, 1500);
        };
      } catch {
        setConnected(false);
        if (!intentionalCloseRef.current) {
          reconnectTimerRef.current = setTimeout(connectPrimary, 1500);
        }
      }
    };

    const connectPrimary = () => {
      if (intentionalCloseRef.current) return;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;

      let wsOpened = false;
      let fellBack = false;

      let ws: WebSocket;
      try {
        ws = new WebSocket(wsUrl);
      } catch {
        connectSseFallback();
        return;
      }
      wsRef.current = ws;

      const fallbackTimeout = setTimeout(() => {
        if (!wsOpened && !fellBack && !intentionalCloseRef.current) {
          fellBack = true;
          connectSseFallback();
        }
      }, 1200);

      ws.onopen = () => {
        if (fellBack) {
          ws.close();
          return;
        }
        wsOpened = true;
        clearTimeout(fallbackTimeout);
        transportRef.current = 'ws';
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
          handleIncomingServerMsg(msg);
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onerror = () => {
        if (!wsOpened && !fellBack && !intentionalCloseRef.current) {
          fellBack = true;
          clearTimeout(fallbackTimeout);
          connectSseFallback();
        }
      };

      ws.onclose = () => {
        clearTimeout(fallbackTimeout);
        if (fellBack || intentionalCloseRef.current) return;

        if (!wsOpened) {
          fellBack = true;
          connectSseFallback();
          return;
        }

        setConnected(false);
        transportRef.current = null;
        reconnectTimerRef.current = setTimeout(connectPrimary, 1500);
      };
    };

    connectPrimary();

    return () => {
      intentionalCloseRef.current = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) wsRef.current.close();
      if (sseRef.current) sseRef.current.close();
    };
  }, [flushQueueViaHttp, handleIncomingServerMsg, readSavedSession]);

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
