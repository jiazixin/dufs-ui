import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, api, fetchRangeBytes, setUnauthorizedHandler } from './api'

describe('api wrapper', () => {
  afterEach(() => {
    setUnauthorizedHandler(null)
    vi.restoreAllMocks()
  })

  it('maps error response into ApiError and triggers 401 handler', async () => {
    const on401 = vi.fn()
    setUnauthorizedHandler(on401)

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('Unauthorized', {
        status: 401,
        headers: {
          'x-dufs-error-code': 'auth-required',
          'x-request-id': 'abc-123',
        },
      }),
    )

    await expect(api<string>('/secret', { responseType: 'text' })).rejects.toMatchObject({
      name: 'ApiError',
      status: 401,
      code: 'auth-required',
      requestId: 'abc-123',
    })
    expect(on401).toHaveBeenCalledTimes(1)
  })

  it('preserves native AbortError when caller aborts', async () => {
    const controller = new AbortController()
    controller.abort()

    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new DOMException('Aborted', 'AbortError'))

    try {
      await api<unknown>('/items', { signal: controller.signal })
      expect.unreachable('should have thrown')
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(DOMException)
      expect(error).not.toBeInstanceOf(ApiError)
    }
  })

  it('keeps abort signal bound while reading response body', async () => {
    const callerController = new AbortController()
    let internalSignal: AbortSignal | null | undefined
    const pendingBody: { resolve: ((value: string) => void) | null } = { resolve: null }

    vi.spyOn(globalThis, 'fetch').mockImplementation((_input, init) => {
      internalSignal = init?.signal
      const fakeResponse = {
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'text/plain; charset=utf-8' }),
        text: () =>
          new Promise<string>((resolve, reject) => {
            pendingBody.resolve = resolve
            internalSignal?.addEventListener('abort', () => {
              reject(new DOMException('Aborted', 'AbortError'))
            })
          }),
      } as unknown as Response
      return Promise.resolve(fakeResponse)
    })

    const pending = api<string>('/slow.txt', {
      responseType: 'text',
      signal: callerController.signal,
    })

    await Promise.resolve()
    callerController.abort()
    pendingBody.resolve?.('stale content')

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(internalSignal?.aborted).toBe(true)
  })

  it('fetches 206 partial bytes and returns null when server ignores Range', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(new Uint8Array([1, 2, 3]), {
          status: 206,
          headers: { 'content-range': 'bytes 0-2/10' },
        }),
      )
      .mockResolvedValueOnce(new Response('full body', { status: 200 }))

    const partial = await fetchRangeBytes('/file.bin', 0, 2)
    expect(partial).toEqual(new Uint8Array([1, 2, 3]))
    expect(fetchSpy).toHaveBeenNthCalledWith(
      1,
      '/file.bin',
      expect.objectContaining({
        method: 'GET',
        headers: { Range: 'bytes=0-2' },
      }),
    )

    const unsupported = await fetchRangeBytes('/file.bin', 0, 2)
    expect(unsupported).toBeNull()
  })
})
