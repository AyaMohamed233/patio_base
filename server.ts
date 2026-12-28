import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import type { LiveServerMessage } from '@google/genai';
import { createLiveSession } from './server/gemini.ts';

dotenv.config({ path: '.env.local' });
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const LIVE_WS_PATH = '/api/live';
const MAX_AUDIO_BASE64_LENGTH = 1_000_000;

function isSameOriginUpgrade(req: http.IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;

  const forwardedHost = req.headers['x-forwarded-host'];
  const expectedHost = (
    Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost || req.headers.host || ''
  )
    .split(',')[0]
    .trim()
    .toLowerCase();

  if (!expectedHost) return false;

  try {
    const parsedOrigin = new URL(origin);
    return parsedOrigin.host.toLowerCase() === expectedHost;
  } catch {
    return false;
  }
}

function formatErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message) {
    return err.message;
  }
  if (typeof err === 'object' && err !== null && 'message' in err) {
    const message = (err as { message?: unknown }).message;
    if (typeof message === 'string' && message) {
      return message;
    }
  }
  return 'Connection error.';
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 2 * 1024 * 1024,
  });

  httpServer.on('upgrade', (req, socket, head) => {
    let pathname = '/';
    try {
      pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
    } catch {
      socket.destroy();
      return;
    }

    if (pathname !== LIVE_WS_PATH) {
      return;
    }

    if (!isSameOriginUpgrade(req)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', async (clientWs) => {
    let session: Awaited<ReturnType<typeof createLiveSession>> | null = null;
    let isClosed = false;
    let errorReported = false;

    const sendJson = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const closeGeminiSession = () => {
      if (session) {
        const currentSession = session;
        session = null;
        try {
          currentSession.close();
        } catch {
          // Ignore close errors during teardown
        }
      }
    };

    clientWs.on('close', () => {
      isClosed = true;
      closeGeminiSession();
    });

    clientWs.on('error', () => {
      isClosed = true;
      closeGeminiSession();
    });

    clientWs.on('message', (rawData) => {
      if (isClosed || !session) return;

      try {
        const text = typeof rawData === 'string' ? rawData : rawData.toString('utf8');
        const payload: unknown = JSON.parse(text);
        if (typeof payload !== 'object' || payload === null) return;

        const msg = payload as { type?: unknown; data?: unknown };
        if (
          msg.type === 'audio' &&
          typeof msg.data === 'string' &&
          msg.data.length > 0 &&
          msg.data.length <= MAX_AUDIO_BASE64_LENGTH
        ) {
          session.sendRealtimeInput({
            audio: {
              data: msg.data,
              mimeType: 'audio/pcm;rate=16000',
            },
          });
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    try {
      const liveSession = await createLiveSession({
        onopen: () => {
          if (isClosed) {
            closeGeminiSession();
          }
        },
        onmessage: (message: LiveServerMessage) => {
          if (isClosed) return;

          const parts = message.serverContent?.modelTurn?.parts ?? [];
          for (const part of parts) {
            if (part.inlineData?.data) {
              sendJson({ type: 'audio', data: part.inlineData.data });
            }
          }

          if (message.serverContent?.interrupted) {
            sendJson({ type: 'interrupted' });
          }
        },
        onerror: (err) => {
          console.error('Gemini Live Error:', formatErrorMessage(err));
          if (!isClosed && !errorReported) {
            errorReported = true;
            sendJson({ type: 'error', message: formatErrorMessage(err) });
          }
          if (clientWs.readyState === WebSocket.OPEN) {
            clientWs.close();
          }
        },
        onclose: (event) => {
          session = null;
          if (!isClosed && !errorReported && event.code && event.code !== 1000 && event.code !== 1005 && event.reason) {
            errorReported = true;
            sendJson({ type: 'error', message: event.reason });
          }
          if (clientWs.readyState === WebSocket.OPEN) {
            clientWs.close();
          }
        },
      });

      if (isClosed) {
        try {
          liveSession.close();
        } catch {
          // Ignore close errors during teardown
        }
        return;
      }

      session = liveSession;
      sendJson({ type: 'ready' });
    } catch (err) {
      const message = formatErrorMessage(err);
      console.error('Failed to connect to Gemini Live:', message);
      if (!isClosed && !errorReported) {
        errorReported = true;
        sendJson({ type: 'error', message });
      }
      if (clientWs.readyState === WebSocket.OPEN || clientWs.readyState === WebSocket.CONNECTING) {
        clientWs.close();
      }
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });

    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(`
const sheetsMap = new Map();
export class ErrorOverlay {}
export function createHotContext() {
  const noop = () => {};
  return {
    data: {},
    accept: noop,
    acceptExports: noop,
    dispose: noop,
    prune: noop,
    invalidate: noop,
    on: noop,
    off: noop,
    send: noop,
    decline: noop,
  };
}
export function injectQuery(url) {
  return url;
}
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  }
  style.textContent = content;
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
`);
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.use((_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
