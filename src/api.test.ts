import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from './api'

afterEach(() => vi.unstubAllGlobals())

describe('API response handling', () => {
  it('reports plain-text proxy errors without a JSON parsing failure', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('Service unavailable', { status: 503 })),
    )
    await expect(api('/api/sync', 'POST')).rejects.toThrow('HTTP 503: Service unavailable')
  })
  it('reports HTML errors without displaying a document as the error message', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('<html>Internal error</html>', { status: 500 })),
    )
    await expect(api('/api/sync')).rejects.toThrow('HTTP 500: Check the API server')
  })
  it('unwraps nested JSON error details', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ detail: { detail: 'Support unavailable' } }), {
          status: 503,
        }),
      ),
    )
    await expect(api('/api/sync')).rejects.toThrow('HTTP 503: Support unavailable')
  })
  it('rejects malformed successful JSON and accepts valid data', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(new Response('not JSON'))
        .mockResolvedValueOnce(new Response('{"ok":true}')),
    )
    await expect(api('/api/state')).rejects.toThrow('API returned invalid JSON')
    await expect(api('/api/state')).resolves.toEqual({ ok: true })
  })
})
