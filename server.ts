import crypto from 'node:crypto';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express, { type Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { GameEngine, type ClientConnection } from './server/gameEngine.ts';
import type { ClientMessage, ServerMessage } from './src/shared/types.ts';

const PORT = Number(process.env.PORT) || 3000;

function isPrivateLanIpv4(ip: string): boolean {
  if (ip.startsWith('169.254.')) return false; // Exclude APIPA / cloud metadata link-local IPs
  if (ip.startsWith('192.168.')) return true;
  if (ip.startsWith('10.')) return true;
  const parts = ip.split('.').map(Number);
  if (parts.length === 4 && parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) {
    return true;
  }
  return false;
}

function getLocalLanUrls(port: number): string[] {
  const interfaces = os.networkInterfaces();
  const candidates: Array<{ url: string; priority: number }> = [];

  for (const name of Object.keys(interfaces)) {
    const entries = interfaces[name] || [];
    const lowerName = name.toLowerCase();
    for (const iface of entries) {
      if (iface.family !== 'IPv4' || iface.internal) continue;
      if (!isPrivateLanIpv4(iface.address)) continue;

      // Prioritize Wi-Fi / Ethernet adapters (192.168.x.x first, 10.x.x.x second)
      let priority = 3;
      if (iface.address.startsWith('192.168.')) priority = 1;
      else if (iface.address.startsWith('10.')) priority = 2;

      if (lowerName.includes('wi-fi') || lowerName.includes('wlan') || lowerName.includes('en0')) {
        priority -= 0.5;
      }
      candidates.push({ url: `http://${iface.address}:${port}`, priority });
    }
  }

  candidates.sort((a, b) => a.priority - b.priority);
  return candidates.map((c) => c.url);
}

interface HttpSseClient {
  conn: ClientConnection;
  sseRes: Response | null;
  queue: ServerMessage[];
  lastSeenAt: number;
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  const httpServer = http.createServer(app);
  const engine = new GameEngine();
  engine.setLanUrls(getLocalLanUrls(PORT));

  // Periodically refresh real Wi-Fi LAN IPs in case adapter changes
  const lanRefreshTimer = setInterval(() => {
    engine.setLanUrls(getLocalLanUrls(PORT));
  }, 15000);

  // 1. Primary WebSocket Transport (/ws)
  const wss = new WebSocketServer({
    server: httpServer,
    path: '/ws',
    maxPayload: 25 * 1024 * 1024,
  });

  const aliveMap = new WeakMap<WebSocket, boolean>();

  wss.on('connection', (ws: WebSocket) => {
    aliveMap.set(ws, true);
    ws.on('pong', () => {
      aliveMap.set(ws, true);
    });

    const conn: ClientConnection = {
      roomCode: null,
      playerId: null,
      send: (msg: ServerMessage) => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify(msg));
        }
      },
    };

    ws.on('message', (raw) => {
      try {
        const parsed = JSON.parse(raw.toString()) as ClientMessage;
        engine.handleMessage(conn, parsed);
      } catch {
        conn.send({ type: 'room:error', message: 'Invalid command received.' });
      }
    });

    ws.on('close', () => {
      engine.handleDisconnect(conn);
    });
  });

  const heartbeat = setInterval(() => {
    for (const client of wss.clients) {
      if (aliveMap.get(client) === false) {
        client.terminate();
        continue;
      }
      aliveMap.set(client, false);
      client.ping();
    }
  }, 25000);

  // 2. Fallback HTTP + Server-Sent Events (SSE) Transport (/api/client/*)
  // Guarantees connection even behind strict Wi-Fi proxies or HTTPS gateways that block WS upgrades
  const sseClients = new Map<string, HttpSseClient>();

  app.post('/api/client/connect', (_req, res) => {
    const clientId = crypto.randomUUID();
    const record: HttpSseClient = {
      sseRes: null,
      queue: [],
      lastSeenAt: Date.now(),
      conn: {
        roomCode: null,
        playerId: null,
        send: (msg: ServerMessage) => {
          if (record.sseRes && !record.sseRes.writableEnded) {
            record.sseRes.write(`data: ${JSON.stringify(msg)}\n\n`);
          } else {
            record.queue.push(msg);
          }
        },
      },
    };
    sseClients.set(clientId, record);
    res.json({ clientId });
  });

  app.get('/api/client/events', (req, res) => {
    const clientId = String(req.query.clientId || '');
    const record = sseClients.get(clientId);
    if (!record) {
      res.status(404).json({ error: 'Client session not found' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    record.sseRes = res;
    record.lastSeenAt = Date.now();
    res.write(`event: ready\ndata: {}\n\n`);

    while (record.queue.length > 0) {
      const msg = record.queue.shift()!;
      res.write(`data: ${JSON.stringify(msg)}\n\n`);
    }

    const pingId = setInterval(() => {
      if (!res.writableEnded) {
        record.lastSeenAt = Date.now();
        res.write(`: ping\n\n`);
      }
    }, 20000);

    req.on('close', () => {
      clearInterval(pingId);
      if (record.sseRes === res) {
        record.sseRes = null;
      }
      // Give brief grace period for EventSource reconnect before marking disconnected
      setTimeout(() => {
        const latest = sseClients.get(clientId);
        if (latest && !latest.sseRes && Date.now() - latest.lastSeenAt > 12000) {
          sseClients.delete(clientId);
          engine.handleDisconnect(latest.conn);
        }
      }, 15000);
    });
  });

  app.post('/api/client/send', (req, res) => {
    const { clientId, message } = (req.body || {}) as {
      clientId?: string;
      message?: ClientMessage;
    };
    if (!clientId || !message) {
      res.status(400).json({ error: 'Missing clientId or message' });
      return;
    }
    const record = sseClients.get(clientId);
    if (!record) {
      res.status(404).json({ error: 'Client session expired' });
      return;
    }
    record.lastSeenAt = Date.now();
    engine.handleMessage(record.conn, message);
    res.json({ ok: true });
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, lanUrls: getLocalLanUrls(PORT) });
  });

  wss.on('close', () => {
    clearInterval(heartbeat);
    clearInterval(lanRefreshTimer);
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    const lanUrls = getLocalLanUrls(PORT);
    console.log(`MedPsychic server running on http://localhost:${PORT}`);
    if (lanUrls.length > 0) {
      console.log(`Wi-Fi LAN access: ${lanUrls.join(', ')}`);
    }
  });
}

startServer().catch((err) => {
  console.error('Failed to start MedPsychic server:', err);
  process.exit(1);
});
