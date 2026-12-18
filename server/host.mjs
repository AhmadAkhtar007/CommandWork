import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { createChatRouter } from './chat-router.mjs';

export async function startBridge({ port = 8787, devOrigin } = {}) {
  const token = randomBytes(32).toString('hex');
  const events = new Set();
  const allowedOrigins = new Set([devOrigin].filter(Boolean));
  const controller = createChatRouter({
    emit(event) {
      const frame = 'data: ' + JSON.stringify(event) + '\n\n';
      for (const stream of events) stream.write(frame);
    },
  });

  async function readBody(request) {
    let body = '';
    for await (const chunk of request) {
      body += chunk;
      if (body.length > 4_000_000) throw new Error('Request is too large.');
    }
    return body ? JSON.parse(body) : {};
  }

  async function handle(request, response) {
    const url = new URL(request.url, 'http://127.0.0.1');
    const send = (status, value) => {
      response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      response.end(JSON.stringify(value));
    };

    if (url.pathname === '/api/events' && request.method === 'GET') {
      if (url.searchParams.get('token') !== token) return send(403, { error: 'Open the CommandWork link printed by the launcher.' });
      response.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-store',
        Connection: 'keep-alive',
      });
      response.write(': ready\n\n');
      events.add(response);
      response.once('close', () => events.delete(response));
      return;
    }

    if (!url.pathname.startsWith('/api/')) return send(404, { error: 'Not found.' });
    if (request.method !== 'POST') return send(405, { error: 'Use POST.' });
    if (request.headers['x-commandwork-token'] !== token) {
      return send(403, { error: 'Open the CommandWork link printed by the launcher.' });
    }
    const origin = request.headers.origin;
    if (origin && !allowedOrigins.has(origin)) return send(403, { error: 'Invalid origin.' });

    try {
      return send(200, await controller.dispatch(url.pathname.slice(5), await readBody(request)));
    } catch (error) {
      return send(400, { error: error instanceof Error ? error.message : String(error) });
    }
  }

  const server = createServer((request, response) => {
    handle(request, response).catch(() => {
      if (!response.headersSent) response.writeHead(500);
      response.end();
    });
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });

  return {
    port,
    token,
    close() {
      controller.close();
      for (const stream of events) stream.end();
      server.close();
      server.closeAllConnections();
    },
  };
}
