import { effectScope, nextTick } from 'vue'
import type { EffectScope } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as apiModule from '../../app/api'
import * as dialogModule from '../../app/dialog'
import { useUploadQueue } from './use-upload-queue'

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve()
  await new Promise((resolve) => window.setTimeout(resolve, 0))
}

describe('useUploadQueue', () => {
  const scopes: EffectScope[] = []

  afterEach(() => {
    while (scopes.length > 0) {
      scopes.pop()?.stop()
    }
    vi.restoreAllMocks()
  })

  it('registers beforeunload only while uploads are active so bfcache stays available', async () => {
    const addSpy = vi.spyOn(window, 'addEventListener')
    const removeSpy = vi.spyOn(window, 'removeEventListener')

    const scope = effectScope()
    scopes.push(scope)
    const upload = scope.run(() =>
      useUploadQueue({
        isDemo: true,
        canUpload: () => true,
        resolveUrl: (rel) => `https://example.com/${rel}`,
        ensureAuth: async () => {},
        onUploaded: () => {},
      }),
    )
    if (!upload) throw new Error('failed to init upload queue')

    const hasBeforeUnloadAddedInitially = addSpy.mock.calls.some(
      ([type]) => type === 'beforeunload',
    )
    expect(hasBeforeUnloadAddedInitially).toBe(false)

    upload.enqueue(new File(['hello'], 'demo.txt', { type: 'text/plain' }), [])
    await nextTick()

    const hasBeforeUnloadWhenActive = addSpy.mock.calls.some(([type]) => type === 'beforeunload')
    expect(hasBeforeUnloadWhenActive).toBe(true)

    const taskId = upload.tasks.value[0]?.id
    expect(taskId).toBeDefined()
    if (taskId !== undefined) {
      upload.cancelTask(taskId)
    }
    await nextTick()

    const hasBeforeUnloadRemoved = removeSpy.mock.calls.some(([type]) => type === 'beforeunload')
    expect(hasBeforeUnloadRemoved).toBe(true)
  })

  it('does not start upload when task is canceled while waiting for ensureAuth', async () => {
    const pendingAuth: { resolve: (() => void) | null } = { resolve: null }
    const ensureAuth = vi.fn().mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          pendingAuth.resolve = resolve
        }),
    )
    const uploadSpy = vi.spyOn(apiModule, 'uploadFileRequest').mockReturnValue({
      promise: Promise.resolve(),
      abort: vi.fn(),
    })

    const scope = effectScope()
    scopes.push(scope)
    const upload = scope.run(() =>
      useUploadQueue({
        isDemo: false,
        canUpload: () => true,
        resolveUrl: (rel) => `https://example.com/${rel}`,
        ensureAuth,
        onUploaded: () => {},
      }),
    )
    if (!upload) throw new Error('failed to init upload queue')

    upload.enqueue(new File(['secret-payload'], 'secret.txt'), [])
    await flushMicrotasks()

    const taskId = upload.tasks.value[0]?.id
    expect(taskId).toBeDefined()
    if (taskId !== undefined) {
      upload.cancelTask(taskId)
    }

    pendingAuth.resolve?.()
    await flushMicrotasks()

    expect(upload.tasks.value[0]?.state).toBe('canceled')
    expect(uploadSpy).not.toHaveBeenCalled()
  })

  it('resumes via PATCH when remote prefix matches local file bytes', async () => {
    const uploadSpy = vi
      .spyOn(apiModule, 'uploadFileRequest')
      .mockReturnValueOnce({
        promise: Promise.reject(
          new apiModule.ApiError('Service Unavailable', {
            status: 503,
            code: 'http_503',
            requestId: '',
          }),
        ),
        abort: vi.fn(),
      })
      .mockReturnValueOnce({
        promise: Promise.resolve(),
        abort: vi.fn(),
      })

    vi.spyOn(globalThis, 'fetch').mockImplementation((_input, init) => {
      if (init?.method === 'HEAD') {
        return Promise.resolve(
          new Response(null, { status: 200, headers: { 'content-length': '3' } }),
        )
      }
      return Promise.resolve(
        new Response(new TextEncoder().encode('NEW'), {
          status: 206,
          headers: { 'content-range': 'bytes 0-2/3' },
        }),
      )
    })

    const scope = effectScope()
    scopes.push(scope)
    const upload = scope.run(() =>
      useUploadQueue({
        isDemo: false,
        canUpload: () => true,
        resolveUrl: (rel) => `https://example.com/${rel}`,
        ensureAuth: async () => {},
        onUploaded: () => {},
      }),
    )
    if (!upload) throw new Error('failed to init upload queue')

    upload.enqueue(new File(['NEW123456789'], 'resume.txt'), [])
    await flushMicrotasks()
    expect(upload.tasks.value[0]?.state).toBe('error')

    const taskId = upload.tasks.value[0]?.id
    expect(taskId).toBeDefined()
    if (taskId !== undefined) {
      await upload.retryTask(taskId)
    }
    await flushMicrotasks()

    expect(uploadSpy).toHaveBeenCalledTimes(2)
    expect(uploadSpy.mock.calls[1]?.[0]).toMatchObject({ offset: 3 })
    expect(upload.tasks.value[0]?.state).toBe('done')
  })

  it('refuses blind PATCH when remote prefix differs and restarts from offset 0 only if confirmed', async () => {
    const uploadSpy = vi
      .spyOn(apiModule, 'uploadFileRequest')
      .mockReturnValueOnce({
        promise: Promise.reject(
          new apiModule.ApiError('Service Unavailable', {
            status: 503,
            code: 'http_503',
            requestId: '',
          }),
        ),
        abort: vi.fn(),
      })
      .mockReturnValueOnce({
        promise: Promise.resolve(),
        abort: vi.fn(),
      })

    vi.spyOn(globalThis, 'fetch').mockImplementation((_input, init) => {
      if (init?.method === 'HEAD') {
        return Promise.resolve(
          new Response(null, { status: 200, headers: { 'content-length': '3' } }),
        )
      }
      return Promise.resolve(
        new Response(new TextEncoder().encode('old'), {
          status: 206,
          headers: { 'content-range': 'bytes 0-2/3' },
        }),
      )
    })

    const confirmSpy = vi
      .spyOn(dialogModule, 'openConfirm')
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true)

    const scope = effectScope()
    scopes.push(scope)
    const upload = scope.run(() =>
      useUploadQueue({
        isDemo: false,
        canUpload: () => true,
        resolveUrl: (rel) => `https://example.com/${rel}`,
        ensureAuth: async () => {},
        onUploaded: () => {},
      }),
    )
    if (!upload) throw new Error('failed to init upload queue')

    upload.enqueue(new File(['NEW123456789'], 'collision.txt'), [])
    await flushMicrotasks()

    const taskId = upload.tasks.value[0]?.id
    expect(taskId).toBeDefined()
    if (taskId !== undefined) {
      await upload.retryTask(taskId)
    }
    await flushMicrotasks()

    expect(confirmSpy).toHaveBeenCalledTimes(1)
    expect(uploadSpy).toHaveBeenCalledTimes(1)
    expect(upload.tasks.value[0]?.state).toBe('error')

    if (taskId !== undefined) {
      await upload.retryTask(taskId)
    }
    await flushMicrotasks()

    expect(confirmSpy).toHaveBeenCalledTimes(2)
    expect(uploadSpy).toHaveBeenCalledTimes(2)
    expect(uploadSpy.mock.calls[1]?.[0]).toMatchObject({ offset: 0 })
    expect(upload.tasks.value[0]?.state).toBe('done')
  })
})
