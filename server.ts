import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { GameEngine, type ClientConnection } from './server/gameEngine.ts';
import type { ClientMessage, ServerMessage } from './src/shared/types.ts';

const PORT = Number(process.env.PORT) || 3000;

function getLocalLanUrls(port: number): string[] {
  const interfaces = os.networkInterfaces();
  const urls: string[] = [];
  for (const name of Object.keys(interfaces)) {
    const entries = interfaces[name] || [];
    for (const iface of entries) {
      if (iface.family === 'IPv4' && !iface.internal) {
        urls.push(`http://${iface.address}:${port}`);
      }
    }
  }
  return urls;
}

async function startServer(): Promise<void> {
  const app = express();
  const httpServer = http.createServer(app);
  const engine = new GameEngine();
  engine.setLanUrls(getLocalLanUrls(PORT));

  const wss = new WebSocketServer({
    server: httpServer,
    path: '/ws',
    maxPayload: 25 * 1024 * 1024, // 25MB max for parsed deck payloads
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

  wss.on('close', () => {
    clearInterval(heartbeat);
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, lanUrls: getLocalLanUrls(PORT) });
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
      console.log(`LAN access: ${lanUrls.join(', ')}`);
    }
  });
}

startServer().catch((err) => {
  console.error('Failed to start MedPsychic server:', err);
  process.exit(1);
});
