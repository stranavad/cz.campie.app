import { site } from '../src/content/site.ts';
import type { ContactDeps } from './contact.ts';
import type { Env } from './env.ts';

export const UMAMI_SCRIPT_URL = `${site.umami.origin}/script.js`;
export const UMAMI_SEND_URL = `${site.umami.origin}/api/send`;

function isIgnoredIp(ip: string | null, rawList: string | undefined): boolean {
  if (ip === null || rawList === undefined || rawList.trim() === '') {
    return false;
  }
  const normalized = ip.trim();
  return rawList
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry !== '')
    .includes(normalized);
}

// GET /m/s.js: same-origin proxy for Umami's tracker script.
export async function handleUmamiScript(deps: ContactDeps): Promise<Response> {
  try {
    const upstream = await deps.fetch(UMAMI_SCRIPT_URL, { method: 'GET' });
    if (!upstream.ok) {
      return new Response('Upstream unavailable', { status: 502 });
    }
    return new Response(await upstream.text(), {
      status: 200,
      headers: {
        'Content-Type': 'application/javascript; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return new Response('Upstream unreachable', { status: 502 });
  }
}

// POST /m/api/send: same-origin proxy for Umami's event collector. Drops IPs listed in UMAMI_IGNORE_IPS.
export async function handleUmamiSend(request: Request, env: Env, deps: ContactDeps): Promise<Response> {
  const origin = request.headers.get('Origin');
  if (origin !== null && origin !== new URL(request.url).origin) {
    return new Response('Forbidden', { status: 403 });
  }

  const clientIp = request.headers.get('CF-Connecting-IP');
  if (isIgnoredIp(clientIp, env.UMAMI_IGNORE_IPS)) {
    return Response.json({ ok: true, ignored: true });
  }

  const headers = new Headers();
  headers.set('Content-Type', request.headers.get('Content-Type') ?? 'application/json');
  const userAgent = request.headers.get('User-Agent');
  if (userAgent !== null) {
    headers.set('User-Agent', userAgent);
  }
  const acceptLanguage = request.headers.get('Accept-Language');
  if (acceptLanguage !== null) {
    headers.set('Accept-Language', acceptLanguage);
  }
  if (clientIp !== null) {
    headers.set('X-Forwarded-For', clientIp);
  }

  try {
    const body = await request.text();
    const upstream = await deps.fetch(UMAMI_SEND_URL, { method: 'POST', headers, body });
    const responseBody = await upstream.text();
    return new Response(responseBody, {
      status: upstream.status,
      headers: {
        'Content-Type': upstream.headers.get('Content-Type') ?? 'application/json',
        'Cache-Control': 'no-store',
      },
    });
  } catch {
    return new Response('Upstream unreachable', { status: 502 });
  }
}
