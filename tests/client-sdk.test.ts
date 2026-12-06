import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { ProviderManifest } from '../src/manifest.js';

beforeAll(() => {
  process.env.BB_CLIENT_ID ??= 'test-client-id';
  process.env.BB_CLIENT_SECRET ??= 'test-client-secret';
});

function createMockResponse(payload: unknown, init: ResponseInit = {}) {
  const response = new Response(JSON.stringify(payload), {
    status: init.status ?? 200,
    statusText: init.statusText ?? 'OK',
    headers: { 'content-type': 'application/json', ...init.headers },
  });
  return response;
}

const validManifest: ProviderManifest = {
  $schema: 'http://modelcontextprotocol.io/schema/manifest.json',
  version: '1.0.0',
  name: 'test',
  description: 'Test manifest',
  provider: { id: 'test-provider', name: 'Test Provider' },
  endpoints: {
    manifest: 'http://localhost:3100/manifest',
    mcp: '',
    oauthAuthorize: '',
    oauthCallback: '',
  },
  capabilities: {
    transports: { stdio: true, streamableHttp: { enabled: true, endpoint: '' } },
    auth: { callerIdentity: true, authorizationCode: { enabled: true, authorizeEndpoint: '', callbackEndpoint: '' } },
  },
  tools: [],
  resources: [],
};

describe('client-sdk', () => {
  it('fetchManifest returns manifest and rawResponse', async () => {
    const { createClientSDK } = await import('../src/client-sdk.js');
    const mockFetch = vi.fn().mockResolvedValue(createMockResponse(validManifest));

    const sdk = createClientSDK({ baseUrl: 'http://localhost:3100', fetch: mockFetch });
    const result = await sdk.fetchManifest();

    expect(result.manifest).toEqual(validManifest);
    expect(result.rawResponse).toBeInstanceOf(Response);
    expect(await result.rawResponse.json()).toEqual(validManifest);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('fetchManifest normalizes trailing slash in baseUrl', async () => {
    const { createClientSDK } = await import('../src/client-sdk.js');
    const mockFetch = vi.fn().mockResolvedValue(createMockResponse(validManifest));

    const sdk = createClientSDK({ baseUrl: 'http://localhost:3100/', fetch: mockFetch });
    const result = await sdk.fetchManifest();

    expect(result.manifest.endpoints.manifest).toBe('http://localhost:3100/manifest');
    expect(mockFetch).toHaveBeenCalledWith('http://localhost:3100/manifest', expect.any(Object));
  });

  it('fetchManifest uses custom fetch implementation', async () => {
    const { createClientSDK } = await import('../src/client-sdk.js');
    const customFetch = vi.fn().mockResolvedValue(createMockResponse(validManifest));

    const sdk = createClientSDK({ baseUrl: 'http://localhost:3100', fetch: customFetch });
    await sdk.fetchManifest();

    expect(customFetch).toHaveBeenCalledTimes(1);
  });

  it('rejects manifests with malformed nested capabilities', async () => {
    const { createClientSDK } = await import('../src/client-sdk.js');
    const invalidManifest = {
      ...validManifest,
      capabilities: { ...validManifest.capabilities, transports: { stdio: true, streamableHttp: null } },
    };
    const mockFetch = vi.fn().mockResolvedValue(createMockResponse(invalidManifest));
    const sdk = createClientSDK({ baseUrl: 'http://localhost:3100', fetch: mockFetch });
    await expect(sdk.fetchManifest()).rejects.toThrow('Manifest capabilities.transports has an invalid shape');
  });

  it('rejects malformed tool and resource entries', async () => {
    const { createClientSDK } = await import('../src/client-sdk.js');
    const invalidManifest = { ...validManifest, tools: [{}] };
    const mockFetch = vi.fn().mockResolvedValue(createMockResponse(invalidManifest));
    const sdk = createClientSDK({ baseUrl: 'http://localhost:3100', fetch: mockFetch });
    await expect(sdk.fetchManifest()).rejects.toThrow('Manifest tools must be valid tool entries');
  });

  it('requires a positive finite timeout', async () => {
    const { createClientSDK } = await import('../src/client-sdk.js');
    expect(() => createClientSDK({ baseUrl: 'http://localhost:3100', timeoutMs: 0 })).toThrow(RangeError);
    expect(() => createClientSDK({ baseUrl: 'http://localhost:3100', timeoutMs: -1 })).toThrow('timeoutMs must be a positive finite number');
  });

  it('fetchManifest throws on 404', async () => {
    const { createClientSDK } = await import('../src/client-sdk.js');
    const mockFetch = vi.fn().mockResolvedValue(createMockResponse({}, { status: 404, statusText: 'Not Found' }));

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

    let abortSignal: AbortSignal | null = null;
    const mockFetch = vi.fn().mockImplementation((_url: string, options?: RequestInit) => {
      abortSignal = options?.signal as AbortSignal | null;
      return new Promise<never>((_, reject) => {
        if (abortSignal?.aborted) {
          reject(new DOMException('The operation was aborted.', 'AbortError'));
          return;
        }
        const handler = () => {
          abortSignal?.removeEventListener('abort', handler);
          reject(new DOMException('The operation was aborted.', 'AbortError'));
        };
        abortSignal?.addEventListener('abort', handler);
      });
    });

    const sdk = createClientSDK({ baseUrl: 'http://localhost:3100', fetch: mockFetch, timeoutMs: 50 });

    await expect(sdk.fetchManifest()).rejects.toThrow('The operation was aborted.');
    expect(abortSignal?.aborted).toBe(true);
  });

  it('fetchManifest rejects malformed manifest (null)', async () => {
    const { createClientSDK } = await import('../src/client-sdk.js');
    const mockFetch = vi.fn().mockResolvedValue(createMockResponse(null));

    const sdk = createClientSDK({ baseUrl: 'http://localhost:3100', fetch: mockFetch });

    await expect(sdk.fetchManifest()).rejects.toThrow('Manifest response is not an object');
  });

  it('fetchManifest rejects malformed manifest (empty object)', async () => {
    const { createClientSDK } = await import('../src/client-sdk.js');
    const mockFetch = vi.fn().mockResolvedValue(createMockResponse({}));

    const sdk = createClientSDK({ baseUrl: 'http://localhost:3100', fetch: mockFetch });

    await expect(sdk.fetchManifest()).rejects.toThrow('Manifest missing required field');
  });

  it('fetchManifest rejects manifest missing provider', async () => {
    const { createClientSDK } = await import('../src/client-sdk.js');
    const invalidManifest = { ...validManifest, provider: null };
    const mockFetch = vi.fn().mockResolvedValue(createMockResponse(invalidManifest));

    const sdk = createClientSDK({ baseUrl: 'http://localhost:3100', fetch: mockFetch });

    await expect(sdk.fetchManifest()).rejects.toThrow('Manifest provider must have id and name strings');
  });
});