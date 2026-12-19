import { handleContact } from './contact.ts';
import type { Env } from './env.ts';
import { handleUmamiScript, handleUmamiSend } from './umami.ts';
import { handleWeby } from './weby.ts';

// Runs only for /api/* and /m/* (assets.run_worker_first); every other path is a static file from dist/.
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    const deps = { fetch: (input: string, init: RequestInit) => fetch(input, init) };
    if (pathname === '/api/kontakt' && request.method === 'POST') {
      return handleContact(request, env, deps);
    }
    if (pathname === '/api/weby' && request.method === 'POST') {
      return handleWeby(request, env, deps);
    }
    if (pathname === '/m/s.js' && request.method === 'GET') {
      return handleUmamiScript(deps);
    }
    if (pathname === '/m/api/send' && request.method === 'POST') {
      return handleUmamiSend(request, env, deps);
    }
    return new Response('Not found', { status: 404 });
  },
};
