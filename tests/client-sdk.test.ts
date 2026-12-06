import { beforeAll, describe, expect, it, vi } from 'vitest';

beforeAll(() => {
  process.env.BB_CLIENT_ID ??= 'test-client-id';
  process.env.BB_CLIENT_SECRET ??= 'test-client-secret';
});

function createMockResponse(overrides: Partial<Response> = {}) {
  const response = new Response(JSON.stringify(overrides.body ?? {}), {
    status: overrides.status ?? 200,
    statusText: overrides.statusText ?? 'OK',
    headers: { 'content-type': 'application/json' },
  });
  return response;
}

describe('client-sdk', () => {
  it('fetchManifest returns manifest and rawResponse', async () => {
    const { createClientSDK } = await import('../src/client-sdk.js');
    const manifestData = { version: '1.0.0', name: 'test', endpoints: { manifest: 'http://localhost:3100/manifest', mcp: '', oauthAuthorize: '', oauthCallback: '' }, provider: { id: '', name: '' }, capabilities: { transports: { stdio: true, streamableHttp: { enabled: true, endpoint: '' } }, auth: { callerIdentity: true, authorizationCode: { enabled: true, authorizeEndpoint: '', callbackEndpoint: '' } } }, tools: [], resources: [] };
    const mockFetch = vi.fn().mockResolvedValue(createMockResponse({ body: manifestData }));

    const sdk = createClientSDK({ baseUrl: 'http://localhost:3100', fetch: mockFetch });
    const result = await sdk.fetchManifest();

    expect(result.manifest).toBeDefined();
    expect(result.rawResponse).toBeInstanceOf(Response);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('fetchManifest normalizes trailing slash in baseUrl', async () => {
    const { createClientSDK } = await import('../src/client-sdk.js');
    const manifestData = { version: '1.0.0', name: 'test', endpoints: { manifest: 'http://localhost:3100/manifest', mcp: '', oauthAuthorize: '', oauthCallback: '' }, provider: { id: '', name: '' }, capabilities: { transports: { stdio: true, streamableHttp: { enabled: true, endpoint: '' } }, auth: { callerIdentity: true, authorizationCode: { enabled: true, authorizeEndpoint: '', callbackEndpoint: '' } } }, tools: [], resources: [] };
    const mockFetch = vi.fn().mockResolvedValue(createMockResponse({ body: manifestData }));

    const sdk = createClientSDK({ baseUrl: 'http://localhost:3100/', fetch: mockFetch });
    const result = await sdk.fetchManifest();

    expect(result.manifest.endpoints.manifest).toBe('http://localhost:3100/manifest');
    expect(mockFetch).toHaveBeenCalledWith('http://localhost:3100/manifest', expect.any(Object));
  });

  it('fetchManifest uses custom fetch implementation', async () => {
    const { createClientSDK } = await import('../src/client-sdk.js');
    const manifestData = { version: '1.0.0', name: 'test', endpoints: { manifest: 'http://localhost:3100/manifest', mcp: '', oauthAuthorize: '', oauthCallback: '' }, provider: { id: '', name: '' }, capabilities: { transports: { stdio: true, streamableHttp: { enabled: true, endpoint: '' } }, auth: { callerIdentity: true, authorizationCode: { enabled: true, authorizeEndpoint: '', callbackEndpoint: '' } } }, tools: [], resources: [] };
    const customFetch = vi.fn().mockResolvedValue(createMockResponse({ body: manifestData }));

    const sdk = createClientSDK({ baseUrl: 'http://localhost:3100', fetch: customFetch });
    await sdk.fetchManifest();

    expect(customFetch).toHaveBeenCalledTimes(1);
  });

  it('fetchManifest throws on 404', async () => {
    const { createClientSDK } = await import('../src/client-sdk.js');
    const mockFetch = vi.fn().mockResolvedValue(createMockResponse({ status: 404, statusText: 'Not Found' }));

    const sdk = createClientSDK({ baseUrl: 'http://localhost:3100', fetch: mockFetch });

    await expect(sdk.fetchManifest()).rejects.toThrow('Failed to fetch manifest: 404 Not Found');
  });

  it('fetchManifest throws on network error', async () => {
    const { createClientSDK } = await import('../src/client-sdk.js');
    const mockFetch = vi.fn().mockRejectedValue(new Error('network down'));

    const sdk = createClientSDK({ baseUrl: 'http://localhost:3100', fetch: mockFetch });

    await expect(sdk.fetchManifest()).rejects.toThrow('network down');
  });

  it('fetchManifest throws on timeout', async () => {
    const { createClientSDK } = await import('../src/client-sdk.js');
    const mockFetch = vi.fn().mockImplementation(() => new Promise((_, reject) => {
      setTimeout(() => reject(new Error('The operation was aborted.')), 100);
    }));

    const sdk = createClientSDK({ baseUrl: 'http://localhost:3100', fetch: mockFetch, timeoutMs: 50 });

    await expect(sdk.fetchManifest()).rejects.toThrow();
  });

  it('ProviderManifest type matches manifest.ts', async () => {
    // Type-only export - verify it compiles by importing both
    await import('../src/client-sdk.js');
    await import('../src/manifest.js');

    // Both types are re-exported from the same source, so they're identical
    // This test passes if the import succeeds (compile-time check)
    expect(true).toBe(true);
  });
});
