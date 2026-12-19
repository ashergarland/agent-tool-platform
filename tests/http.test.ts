import { afterEach, describe, expect, it } from 'vitest';
import { bearer, createStartedFixture, type Fixture } from './helpers.js';

let fixtures: Fixture[] = [];

const fixture = async (options?: Parameters<typeof createStartedFixture>[0]): Promise<Fixture> => {
  const created = await createStartedFixture(options);
  fixtures.push(created);
  return created;
};

afterEach(async () => {
  await Promise.all(fixtures.map((entry) => entry.application.shutdown()));
  fixtures = [];
});

describe('public routes', () => {
  it('serves health, ready, version, and openapi without credentials', async () => {
    const { application } = await fixture();
    for (const path of ['/health', '/ready', '/version', '/openapi.json']) {
      const response = await application.http.inject({ method: 'GET', url: path });
      expect(response.statusCode, path).toBe(200);
    }
  });

  it('sets cache-control: no-store and echoes a request id everywhere', async () => {
    const { application } = await fixture();
    const response = await application.http.inject({ method: 'GET', url: '/version' });
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['x-request-id']).toBeTypeOf('string');
  });

  it('reports the tool catalogue and auth mode on /version', async () => {
    const { application } = await fixture();
    const body = (await application.http.inject({ method: 'GET', url: '/version' })).json();
    expect(body.capabilities.authMode).toBe('api-key');
    expect(body.capabilities.toolCount).toBe(application.registry.size);
    expect(body.capabilities.tools).toContain('list_notes');
  });
});

describe('request identity', () => {
  it('honours a bounded caller-supplied request id', async () => {
    const { application } = await fixture();
    const response = await application.http.inject({
      method: 'GET',
      url: '/health',
      headers: { 'x-request-id': 'caller-supplied-id' },
    });
    expect(response.headers['x-request-id']).toBe('caller-supplied-id');
  });

  it('replaces an empty or oversized caller request id', async () => {
    const { application } = await fixture();
    for (const value of ['', 'x'.repeat(201)]) {
      const response = await application.http.inject({
        method: 'GET',
        url: '/health',
        headers: { 'x-request-id': value },
      });
      const id = response.headers['x-request-id'] as string;
      expect(id).not.toBe(value);
      expect(id.length).toBeLessThanOrEqual(200);
    }
  });
});

describe('protected routes', () => {
  it('refuses unauthenticated access to every protected surface', async () => {
    const { application } = await fixture();
    const paths: [string, 'GET' | 'POST' | 'DELETE'][] = [
      ['/tools', 'GET'],
      ['/tools/list_notes', 'POST'],
      ['/mcp', 'POST'],
      ['/mcp', 'GET'],
      ['/mcp', 'DELETE'],
      ['/notes/stats', 'GET'],
    ];
    for (const [url, method] of paths) {
      const response = await application.http.inject(
        method === 'POST' ? { method, url, payload: {} } : { method, url },
      );
      expect(response.statusCode, `${method} ${url}`).toBe(401);
    }
  });

  it('accepts a valid credential over both header forms', async () => {
    const { application, apiKey } = await fixture();
    for (const headers of [{ authorization: `Bearer ${apiKey}` }, { 'x-api-key': apiKey }]) {
      const response = await application.http.inject({ method: 'GET', url: '/tools', headers });
      expect(response.statusCode).toBe(200);
    }
  });

  it('invokes a read tool and returns the tool name and request id', async () => {
    const { application, apiKey } = await fixture();
    const response = await application.http.inject({
      method: 'POST',
      url: '/tools/list_notes',
      headers: bearer(apiKey),
      payload: {},
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      tool: 'list_notes',
      result: { notes: [], total: 0, truncated: false },
    });
  });

  it('lets a capability extension route inherit authentication and the platform hooks', async () => {
    const { application, apiKey } = await fixture();
    const response = await application.http.inject({
      method: 'GET',
      url: '/notes/stats',
      headers: bearer(apiKey),
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ count: 0, maxNotes: 50 });
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['x-request-id']).toBeTypeOf('string');
  });

  it('normalizes an unknown tool to a 404 error payload', async () => {
    const { application, apiKey } = await fixture();
    const response = await application.http.inject({
      method: 'POST',
      url: '/tools/not_a_tool',
      headers: bearer(apiKey),
      payload: {},
    });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({
      error: { code: 'not_found', retryable: false },
    });
  });

  it('normalizes an unknown route to a 404 error payload', async () => {
    const { application } = await fixture();
    const response = await application.http.inject({ method: 'GET', url: '/nope' });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({ error: { code: 'not_found' } });
  });
});

describe('rate limiting', () => {
  it('charges failed authentication to the pre-auth abuse budget', async () => {
    const { application } = await fixture({
      env: { PRE_AUTH_RATE_LIMIT_MAX: '2', RATE_LIMIT_MAX: '1000' },
    });
    const attempt = () =>
      application.http.inject({
        method: 'GET',
        url: '/tools',
        headers: { authorization: 'Bearer invalid-credential' },
      });

    expect((await attempt()).statusCode).toBe(401);
    expect((await attempt()).statusCode).toBe(401);
    const throttled = await attempt();
    expect(throttled.statusCode).toBe(429);
    expect(throttled.headers['retry-after']).toBeTypeOf('string');
  });

  it('does not let a caller-supplied X-Forwarded-For choose its own abuse bucket', async () => {
    const { application } = await fixture({
      env: { PRE_AUTH_RATE_LIMIT_MAX: '2', RATE_LIMIT_MAX: '1000', TRUST_PROXY: '192.0.2.0/24' },
    });
    // Even if the address appended by ingress falls in the allowlist, it is not the socket peer
    // and cannot vouch for anything farther left in the header.
    const reportedClient = '192.0.2.7';
    const attempt = (forged: string) =>
      application.http.inject({
        method: 'GET',
        url: '/tools',
        remoteAddress: '::ffff:192.0.2.10',
        headers: {
          authorization: 'Bearer invalid-credential',
          'x-forwarded-for': `${forged}, ${reportedClient}`,
        },
      });

    expect((await attempt('10.1.1.1')).statusCode).toBe(401);
    expect((await attempt('10.2.2.2')).statusCode).toBe(401);

    // A third distinct forged address is still throttled, because all three were charged to the
    // one hop ingress actually vouched for.
    const throttled = await attempt('10.3.3.3');
    expect(throttled.statusCode).toBe(429);
    expect(throttled.headers['retry-after']).toBeTypeOf('string');
  });

  it('charges separate legitimate clients behind a trusted IPv6 ingress CIDR', async () => {
    const { application } = await fixture({
      env: { PRE_AUTH_RATE_LIMIT_MAX: '1', TRUST_PROXY: '2001:db8:42::/64' },
    });
    const attempt = (reportedClient: string, socketPeer = '2001:db8:42::7') =>
      application.http.inject({
        method: 'GET',
        url: '/tools',
        remoteAddress: socketPeer,
        headers: {
          authorization: 'Bearer invalid-credential',
          'x-forwarded-for': reportedClient,
        },
      });

    expect((await attempt('192.0.2.1, 2001:db8:100::1')).statusCode).toBe(401);
    expect((await attempt('192.0.2.2, 2001:0DB8:100:0:0:0:0:1')).statusCode).toBe(429);
    expect((await attempt('192.0.2.3, 2001:db8:100::2')).statusCode).toBe(401);
    // A similarly named but untrusted peer cannot charge either reported client.
    expect((await attempt('2001:db8:100::1', '2001:db8:42:1::7')).statusCode).toBe(401);
    expect((await attempt('2001:db8:100::3', '2001:db8:42:1::7')).statusCode).toBe(429);
  });

  it.each([
    { setting: '192.0.2.10', nextClient: 429 },
    { setting: 'false', nextClient: 429 },
    { setting: '127.0.0.1', nextClient: 401 },
  ])('derives the real socket peer with TRUST_PROXY=$setting', async ({ setting, nextClient }) => {
    const { application } = await fixture({
      env: { TRUST_PROXY: setting, PRE_AUTH_RATE_LIMIT_MAX: '1' },
    });
    const origin = await application.http.listen({ host: '127.0.0.1', port: 0 });
    const attempt = async (reportedClient: string): Promise<number> => {
      const response = await fetch(`${origin}/tools`, {
        headers: {
          authorization: 'Bearer invalid-credential',
          'x-forwarded-for': reportedClient,
        },
      });
      await response.text();
      return response.status;
    };
    expect(await attempt('198.51.100.7')).toBe(401);
    expect(await attempt('198.51.100.7')).toBe(429);
    expect(await attempt('203.0.113.4')).toBe(nextClient);
  });

  it('charges malformed nearest forwarded addresses to the ingress peer', async () => {
    const { application } = await fixture({
      env: { TRUST_PROXY: '192.0.2.10', PRE_AUTH_RATE_LIMIT_MAX: '1' },
    });
    const attempt = (header: string) =>
      application.http.inject({
        method: 'GET',
        url: '/tools',
        remoteAddress: '192.0.2.10',
        headers: { authorization: 'Bearer invalid-credential', 'x-forwarded-for': header },
      });
    expect((await attempt('not-an-ip')).statusCode).toBe(401);
    expect((await attempt('also-not-an-ip')).statusCode).toBe(429);
  });

  it('does not apply an IPv6 trust range to IPv4-mapped socket peers', async () => {
    // Node's BlockList can match mapped IPv4 peers against ::/64 without family isolation.
    const { application } = await fixture({
      env: { TRUST_PROXY: '::/64', PRE_AUTH_RATE_LIMIT_MAX: '1' },
    });
    const attempt = (reportedClient: string) =>
      application.http.inject({
        method: 'GET',
        url: '/tools',
        remoteAddress: '::ffff:c000:20a',
        headers: { authorization: 'Bearer invalid-credential', 'x-forwarded-for': reportedClient },
      });
    expect((await attempt('198.51.100.7')).statusCode).toBe(401);
    expect((await attempt('203.0.113.4')).statusCode).toBe(429);
  });

  it('does not let anonymous noise consume the principal budget', async () => {
    const { application, apiKey } = await fixture({
      env: { TRUST_PROXY: '192.0.2.10', PRE_AUTH_RATE_LIMIT_MAX: '1', RATE_LIMIT_MAX: '1' },
    });
    const remoteAddress = '192.0.2.10';
    for (let index = 0; index < 4; index += 1) {
      await application.http.inject({
        method: 'GET',
        url: '/tools',
        remoteAddress,
        headers: {
          authorization: 'Bearer invalid-credential',
          'x-forwarded-for': '198.51.100.7',
        },
      });
    }
    const valid = await application.http.inject({
      method: 'GET',
      url: '/tools',
      remoteAddress,
      headers: { ...bearer(apiKey), 'x-forwarded-for': '198.51.100.7' },
    });
    expect(valid.statusCode).toBe(200);
    expect(valid.headers['x-ratelimit-remaining']).toBe('0');
    const samePrincipal = await application.http.inject({
      method: 'GET',
      url: '/tools',
      remoteAddress,
      headers: { ...bearer(apiKey), 'x-forwarded-for': '203.0.113.4' },
    });
    expect(samePrincipal.statusCode).toBe(429);
  });

  it('throttles an authenticated principal that exceeds its own budget', async () => {
    const { application, apiKey } = await fixture({ env: { RATE_LIMIT_MAX: '2' } });
    const call = () =>
      application.http.inject({ method: 'GET', url: '/tools', headers: bearer(apiKey) });

    expect((await call()).statusCode).toBe(200);
    expect((await call()).statusCode).toBe(200);
    const throttled = await call();
    expect(throttled.statusCode).toBe(429);
    expect(throttled.json()).toMatchObject({ error: { code: 'rate_limited', retryable: true } });
  });
});

describe('body limits', () => {
  it('refuses a body larger than the configured limit', async () => {
    const { application, apiKey } = await fixture({ env: { BODY_LIMIT_BYTES: '2048' } });
    const response = await application.http.inject({
      method: 'POST',
      url: '/tools/list_notes',
      headers: bearer(apiKey),
      payload: { prefix: 'a'.repeat(8192) },
    });
    expect(response.statusCode).toBeGreaterThanOrEqual(400);
    expect(response.statusCode).not.toBe(200);
  });
});

describe('error disclosure', () => {
  it('returns a generic message for server failures in production', async () => {
    const { application, apiKey } = await fixture({
      env: { NODE_ENV: 'production', PUBLIC_BASE_URL: 'https://tools.internal.test' },
    });
    const response = await application.http.inject({
      method: 'POST',
      url: '/tools/broken_output',
      headers: bearer(apiKey),
      payload: { secret: 'do-not-leak-me' },
    });
    expect(response.statusCode).toBe(500);
    expect(response.body).not.toContain('do-not-leak-me');
    expect(response.json()).toMatchObject({
      error: { code: 'internal_error', message: 'The tool server failed to complete the request' },
    });
  });
});
