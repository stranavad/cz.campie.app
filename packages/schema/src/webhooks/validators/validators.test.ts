import { describe, expect, it } from 'vitest';

import { isReservedWebhookHeaderName, validateWebhookCustomHeaders } from './webhook-headers.ts';
import { validateWebhookUrl } from './webhook-url.ts';

describe('validateWebhookUrl', () => {
  it('accepts strict https public DNS URLs with omitted or explicit port 443', () => {
    expect(validateWebhookUrl('https://hooks.example.cz/campie/webhook?token=abc')).toEqual({
      ok: true,
      url: 'https://hooks.example.cz/campie/webhook?token=abc',
      host: 'hooks.example.cz',
    });

    expect(validateWebhookUrl('https://Example.COM:443/hook')).toEqual({
      ok: true,
      url: 'https://example.com/hook',
      host: 'example.com',
    });

    expect(validateWebhookUrl('  https://n8n.moje-organizace.cz/webhook/123  ')).toEqual({
      ok: true,
      url: 'https://n8n.moje-organizace.cz/webhook/123',
      host: 'n8n.moje-organizace.cz',
    });
  });

  it('rejects non-https protocols, localhost, internal hosts, raw IPv4/IPv6, custom ports and credentials', () => {
    expect(validateWebhookUrl('')).toEqual({ ok: false, code: 'webhook_url_empty' });
    expect(validateWebhookUrl('   ')).toEqual({ ok: false, code: 'webhook_url_empty' });
    expect(validateWebhookUrl(`https://example.com/${'a'.repeat(2040)}`)).toEqual({
      ok: false,
      code: 'webhook_url_too_long',
    });

    expect(validateWebhookUrl('http://example.com/hook')).toEqual({ ok: false, code: 'webhook_url_https_required' });
    expect(validateWebhookUrl('http://localhost:3000/hook')).toEqual({ ok: false, code: 'webhook_url_https_required' });
    expect(validateWebhookUrl('ftp://example.com/hook')).toEqual({ ok: false, code: 'webhook_url_https_required' });

    expect(validateWebhookUrl('https://user:pass@example.com/hook')).toEqual({
      ok: false,
      code: 'webhook_url_credentials_forbidden',
    });
    expect(validateWebhookUrl('https://token@example.com/hook')).toEqual({
      ok: false,
      code: 'webhook_url_credentials_forbidden',
    });

    expect(validateWebhookUrl('https://example.com:8443/hook')).toEqual({
      ok: false,
      code: 'webhook_url_port_forbidden',
    });
    expect(validateWebhookUrl('https://example.com:80/hook')).toEqual({
      ok: false,
      code: 'webhook_url_port_forbidden',
    });

    for (const badHostUrl of [
      'https://localhost/hook',
      'https://app.localhost/hook',
      'https://localhost./hook',
      'https://printer.local/hook',
      'https://service.internal/hook',
      'https://redis/hook',
      'https://127.0.0.1/hook',
      'https://169.254.169.254/latest/meta-data',
      'https://10.0.0.1/hook',
      'https://2130706433/hook',
      'https://[::1]/hook',
      'https://[2001:db8::1]/hook',
      'https://example.com./hook',
    ]) {
      expect(validateWebhookUrl(badHostUrl)).toEqual({ ok: false, code: 'webhook_url_host_forbidden' });
    }
  });
});

describe('validateWebhookCustomHeaders', () => {
  it('accepts up to 3 valid custom headers', () => {
    expect(
      validateWebhookCustomHeaders([
        { name: 'Authorization', value: 'Bearer secret-token-123' },
        { name: 'X-Api-Key', value: 'my-key' },
        { name: 'X-Custom-Source', value: 'campie' },
      ]),
    ).toEqual({
      ok: true,
      headers: [
        { name: 'Authorization', value: 'Bearer secret-token-123' },
        { name: 'X-Api-Key', value: 'my-key' },
        { name: 'X-Custom-Source', value: 'campie' },
      ],
    });
  });

  it('rejects more than 3 headers, duplicates, invalid tokens, reserved headers and CRLF injection', () => {
    expect(
      validateWebhookCustomHeaders([
        { name: 'X-One', value: '1' },
        { name: 'X-Two', value: '2' },
        { name: 'X-Three', value: '3' },
        { name: 'X-Four', value: '4' },
      ]),
    ).toEqual({ ok: false, code: 'webhook_headers_too_many' });

    expect(
      validateWebhookCustomHeaders([
        { name: 'X-Api-Key', value: 'a' },
        { name: 'x-api-key', value: 'b' },
      ]),
    ).toEqual({ ok: false, code: 'webhook_header_name_duplicate', headerName: 'x-api-key' });

    expect(validateWebhookCustomHeaders([{ name: 'Bad Header', value: 'x' }])).toEqual({
      ok: false,
      code: 'webhook_header_name_invalid',
      headerName: 'Bad Header',
    });

    expect(validateWebhookCustomHeaders([{ name: 'X-Token', value: 'abc\r\nX-Injected: 1' }])).toEqual({
      ok: false,
      code: 'webhook_header_value_invalid',
      headerName: 'X-Token',
    });

    expect(validateWebhookCustomHeaders([{ name: 'X-Token', value: 'abc\nEvil' }])).toEqual({
      ok: false,
      code: 'webhook_header_value_invalid',
      headerName: 'X-Token',
    });

    expect(validateWebhookCustomHeaders([{ name: 'X-Token\r\n', value: 'abc' }])).toEqual({
      ok: false,
      code: 'webhook_header_name_invalid',
      headerName: 'X-Token\r\n',
    });

    expect(validateWebhookCustomHeaders([{ name: 'X-Token', value: 'Příliš žluťoučký' }])).toEqual({
      ok: false,
      code: 'webhook_header_value_invalid',
      headerName: 'X-Token',
    });

    for (const reserved of [
      'Host',
      'content-type',
      'Content-Length',
      'Transfer-Encoding',
      'Connection',
      'Accept-Encoding',
      'User-Agent',
      'Cookie',
      'X-Forwarded-For',
      'x-forwarded-host',
      'X-Edge-Secret',
      'X-Proxy-Secret',
      'webhook-id',
      'Webhook-Signature',
      'X-Campie-Event',
    ]) {
      expect(isReservedWebhookHeaderName(reserved)).toBe(true);
      expect(validateWebhookCustomHeaders([{ name: reserved, value: '1' }])).toEqual({
        ok: false,
        code: 'webhook_header_name_reserved',
        headerName: reserved,
      });
    }
  });
});
