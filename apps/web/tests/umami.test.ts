import { describe, expect, it } from 'vitest';

import type { ContactDeps } from '../worker/contact.ts';
import type { Env } from '../worker/env.ts';
import { handleUmamiScript, handleUmamiSend, UMAMI_SCRIPT_URL, UMAMI_SEND_URL } from '../worker/umami.ts';

function makeEnv(ignoredIps?: string): Env {
  return {
    RESEND_API_KEY: 're_test',
    TURNSTILE_SECRET_KEY: 'test-secret',
    CONTACT_TO: 'info@campie.cz',
    CONTACT_FROM: 'Campie web <web@posta.campie.cz>',
    CONTACT_LIMITER: { limit: () => Promise.resolve({ success: true }) },
    UMAMI_IGNORE_IPS: ignoredIps,
  };
}

describe('GET /m/s.js', () => {
  it('proxies the Umami script with JS content-type and 1h cache', async () => {
    const calls: string[] = [];
    const deps: ContactDeps = {
      fetch: (url) => {
        calls.push(url);
        return Promise.resolve(new Response('console.log("umami");', { status: 200 }));
      },
    };

    const response = await handleUmamiScript(deps);

    expect(calls).toEqual([UMAMI_SCRIPT_URL]);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toContain('application/javascript');
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=3600');
    expect(await response.text()).toBe('console.log("umami");');
  });

  it('returns 502 when upstream fails', async () => {
    const deps: ContactDeps = {
      fetch: () => Promise.resolve(new Response('error', { status: 503 })),
    };

    const response = await handleUmamiScript(deps);
    expect(response.status).toBe(502);
  });
});

describe('POST /m/api/send', () => {
  it('forwards same-origin events with visitor IP and User-Agent to Umami', async () => {
    const calls: { url: string; headers: Headers; body: string }[] = [];
    const deps: ContactDeps = {
      fetch: (url, init) => {
        calls.push({
          url,
          headers: new Headers(init.headers),
          body: typeof init.body === 'string' ? init.body : '',
        });
        return Promise.resolve(Response.json({ cache: 'ok' }));
      },
    };
    const payload = JSON.stringify({ type: 'event', payload: { website: 'test', url: '/' } });
    const request = new Request('https://campie.cz/m/api/send', {
      method: 'POST',
      body: payload,
      headers: {
        Origin: 'https://campie.cz',
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0 Test',
        'Accept-Language': 'cs-CZ,cs;q=0.9',
        'CF-Connecting-IP': '198.51.100.42',
      },
    });

    const response = await handleUmamiSend(request, makeEnv('203.0.113.10'), deps);

    expect(response.status).toBe(200);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(UMAMI_SEND_URL);
    expect(calls[0]?.body).toBe(payload);
    expect(calls[0]?.headers.get('X-Forwarded-For')).toBe('198.51.100.42');
    expect(calls[0]?.headers.get('User-Agent')).toBe('Mozilla/5.0 Test');
    expect(calls[0]?.headers.get('Accept-Language')).toBe('cs-CZ,cs;q=0.9');
  });

  it('silently drops events from an ignored IP without calling upstream', async () => {
    let called = false;
    const deps: ContactDeps = {
      fetch: () => {
        called = true;
        return Promise.resolve(Response.json({ ok: true }));
      },
    };
    const request = new Request('https://campie.cz/m/api/send', {
      method: 'POST',
      body: '{}',
      headers: {
        Origin: 'https://campie.cz',
        'CF-Connecting-IP': '203.0.113.10',
      },
    });

    const response = await handleUmamiSend(request, makeEnv('198.51.100.1, 203.0.113.10'), deps);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, ignored: true });
    expect(called).toBe(false);
  });

  it('rejects cross-origin posts with 403', async () => {
    let called = false;
    const deps: ContactDeps = {
      fetch: () => {
        called = true;
        return Promise.resolve(Response.json({ ok: true }));
      },
    };
    const request = new Request('https://campie.cz/m/api/send', {
      method: 'POST',
      body: '{}',
      headers: { Origin: 'https://evil.example.com' },
    });

    const response = await handleUmamiSend(request, makeEnv(), deps);

    expect(response.status).toBe(403);
    expect(called).toBe(false);
  });
});
