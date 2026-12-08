import { render, screen } from '@testing-library/vue'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import AppDialog from '../../../components/AppDialog.vue'
import AppToast from '../../../components/AppToast.vue'
import type { PathItem } from '../types'
import PreviewModal from './PreviewModal.vue'

beforeAll(() => {
  if (typeof HTMLDialogElement.prototype.showModal !== 'function') {
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.setAttribute('open', '')
    }
  }
  if (typeof HTMLDialogElement.prototype.close !== 'function') {
    HTMLDialogElement.prototype.close = function close() {
      this.removeAttribute('open')
    }
  }
})

const UNKNOWN_TEXT_ITEM: PathItem = {
  path_type: 'File',
  name: 'Caddyfile',
  mtime: Date.now(),
  size: 256,
  allow_upload: true,
  allow_delete: true,
}

const READONLY_UNKNOWN_ITEM: PathItem = {
  path_type: 'File',
  name: 'hosts',
  mtime: Date.now(),
  size: 128,
  allow_upload: false,
  allow_delete: false,
}

const EDITABLE_TEXT_ITEM: PathItem = {
  path_type: 'File',
  name: 'notes.txt',
  mtime: Date.now(),
  size: 12,
  allow_upload: true,
  allow_delete: true,
}

describe('PreviewModal', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('offers standalone ?edit / ?view fallback links for unrecognized file types', async () => {
    const editableView = render(PreviewModal, {
      props: {
        item: null,
        siblings: [UNKNOWN_TEXT_ITEM],
        isDemo: false,
        getItemUrl: (target: PathItem) => `https://drop.example.com/${target.name}`,
      },
    })
    await editableView.rerender({
      item: UNKNOWN_TEXT_ITEM,
      siblings: [UNKNOWN_TEXT_ITEM],
      isDemo: false,
      getItemUrl: (target: PathItem) => `https://drop.example.com/${target.name}`,
    })

    expect(screen.getByRole('link', { name: '在线编辑打开' })).toHaveAttribute(
      'href',
      'https://drop.example.com/Caddyfile?edit',
    )
    editableView.unmount()

    const readonlyView = render(PreviewModal, {
      props: {
        item: null,
        siblings: [READONLY_UNKNOWN_ITEM],
        isDemo: false,
        getItemUrl: (target: PathItem) => `https://drop.example.com/${target.name}`,
      },
    })
    await readonlyView.rerender({
      item: READONLY_UNKNOWN_ITEM,
      siblings: [READONLY_UNKNOWN_ITEM],
      isDemo: false,
      getItemUrl: (target: PathItem) => `https://drop.example.com/${target.name}`,
    })

    expect(screen.getByRole('link', { name: '按文本打开' })).toHaveAttribute(
      'href',
      'https://drop.example.com/hosts?view',
    )
  })

  it('confirms before discarding unsaved edits and calls ensureAuth on save', async () => {
    const fetchMock = vi.fn().mockImplementation((_input: unknown, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        return Promise.resolve(new Response(null, { status: 201 }))
      }
      return Promise.resolve(
        new Response('initial', {
          status: 200,
          headers: { 'content-type': 'text/plain; charset=utf-8' },
        }),
      )
    })
    vi.stubGlobal('fetch', fetchMock)

    const ensureAuth = vi.fn().mockResolvedValue(undefined)
    const user = userEvent.setup()

    const Host = {
      components: { PreviewModal, AppDialog },
      props: ['item', 'ensureAuth'],
      emits: ['close'],
      template: `
        <div>
          <PreviewModal
            :item="item"
            :siblings="item ? [item] : []"
            :is-demo="false"
            :get-item-url="(target) => 'https://drop.example.com/' + target.name"
            :ensure-auth="ensureAuth"
            @close="$emit('close')"
          />
          <AppDialog />
        </div>
      `,
    }

    const view = render(Host, {
      props: {
        item: null,
        ensureAuth,
      },
    })

    await view.rerender({ item: EDITABLE_TEXT_ITEM, ensureAuth })
    await screen.findByText('initial')

    await user.click(screen.getByRole('button', { name: '编辑' }))
    const editor = screen.getByLabelText('编辑文件内容')
    await user.type(editor, ' updated')

    await user.click(screen.getByRole('button', { name: '关闭预览' }))
    expect(await screen.findByText('放弃未保存的修改？')).toBeInTheDocument()
    expect(view.emitted().close).toBeUndefined()

    await user.click(screen.getByRole('button', { name: '关闭对话框' }))
    await user.click(screen.getByRole('button', { name: '保存' }))
    expect(ensureAuth).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      'https://drop.example.com/notes.txt',
      expect.objectContaining({ method: 'PUT', body: 'initial updated' }),
    )
  })

  it('ignores delayed body from previous file when switching preview targets', async () => {
    const fileA: PathItem = { ...EDITABLE_TEXT_ITEM, name: 'slow-a.txt' }
    const fileB: PathItem = { ...EDITABLE_TEXT_ITEM, name: 'slow-b.txt' }

    const pendingBodyA: { resolve: ((value: string) => void) | null } = { resolve: null }
    const fetchMock = vi.fn().mockImplementation((input: unknown) => {
      const url = String(input)
      if (url.endsWith('slow-a.txt')) {
        const fakeResponse = {
          ok: true,
          status: 200,
          headers: new Headers({ 'content-type': 'text/plain; charset=utf-8' }),
          text: () =>
            new Promise<string>((resolve) => {
              pendingBodyA.resolve = resolve
            }),
        } as unknown as Response
        return Promise.resolve(fakeResponse)
      }
      return Promise.resolve(
        new Response('BBB second file data', {
          status: 200,
          headers: { 'content-type': 'text/plain; charset=utf-8' },
        }),
      )
    })
    vi.stubGlobal('fetch', fetchMock)

    const view = render(PreviewModal, {
      props: {
        item: null,
        siblings: [fileA, fileB],
        isDemo: false,
        getItemUrl: (target: PathItem) => `https://drop.example.com/${target.name}`,
      },
    })

    await view.rerender({
      item: fileA,
      siblings: [fileA, fileB],
      isDemo: false,
      getItemUrl: (target: PathItem) => `https://drop.example.com/${target.name}`,
    })
    await Promise.resolve()

    await view.rerender({
      item: fileB,
      siblings: [fileA, fileB],
      isDemo: false,
      getItemUrl: (target: PathItem) => `https://drop.example.com/${target.name}`,
    })
    expect(await screen.findByText('BBB second file data')).toBeInTheDocument()

    pendingBodyA.resolve?.('AAA first file data')
    await Promise.resolve()
    await Promise.resolve()

    expect(screen.getByText('BBB second file data')).toBeInTheDocument()
    expect(screen.queryByText('AAA first file data')).not.toBeInTheDocument()
  })

  it('prevents editing or saving while text content is still loading', async () => {
    const pendingFetch: { resolve: ((value: Response) => void) | null } = { resolve: null }
    const fetchMock = vi.fn().mockImplementation(() => {
      return new Promise<Response>((resolve) => {
        pendingFetch.resolve = resolve
      })
    })
    vi.stubGlobal('fetch', fetchMock)

    const user = userEvent.setup()
    const view = render(PreviewModal, {
      props: {
        item: null,
        siblings: [EDITABLE_TEXT_ITEM],
        isDemo: false,
        getItemUrl: (target: PathItem) => `https://drop.example.com/${target.name}`,
      },
    })

    await view.rerender({
      item: EDITABLE_TEXT_ITEM,
      siblings: [EDITABLE_TEXT_ITEM],
      isDemo: false,
      getItemUrl: (target: PathItem) => `https://drop.example.com/${target.name}`,
    })

    expect(screen.getByText('加载文件内容中…')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '编辑' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '保存' })).not.toBeInTheDocument()

    await user.keyboard('{Control>}s{/Control}')
    expect(fetchMock).toHaveBeenCalledTimes(1)

    pendingFetch.resolve?.(
      new Response('loaded content', {
        status: 200,
        headers: { 'content-type': 'text/plain; charset=utf-8' },
      }),
    )
    expect(await screen.findByText('loaded content')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '编辑' })).toBeInTheDocument()
  })

  it('renders copy/save toast notifications above the open preview dialog', async () => {
    const fetchMock = vi.fn().mockImplementation((_input: unknown, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        return Promise.resolve(new Response(null, { status: 201 }))
      }
      return Promise.resolve(
        new Response('hello text', {
          status: 200,
          headers: { 'content-type': 'text/plain; charset=utf-8' },
        }),
      )
    })
    vi.stubGlobal('fetch', fetchMock)

    const user = userEvent.setup()

    const Host = {
      components: { PreviewModal, AppToast },
      props: ['item'],
      template: `
        <div>
          <PreviewModal
            :item="item"
            :siblings="item ? [item] : []"
            :is-demo="false"
            :get-item-url="(target) => 'https://drop.example.com/' + target.name"
          />
          <AppToast />
        </div>
      `,
    }

    const view = render(Host, {
      props: { item: null },
    })

    await view.rerender({ item: EDITABLE_TEXT_ITEM })
    await screen.findByText('hello text')

    const dialog = view.container.querySelector('dialog.preview-dialog')
    const originalSecureContext = Object.getOwnPropertyDescriptor(window, 'isSecureContext')
    const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(window, 'isSecureContext', {
      configurable: true,
      value: true,
    })
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })

    try {
      await user.click(screen.getByRole('button', { name: '复制内容' }))
      const copyToast = await screen.findByText('文件内容已复制')
      expect(dialog?.contains(copyToast)).toBe(true)

      await user.click(screen.getByRole('button', { name: '编辑' }))
      await user.type(screen.getByLabelText('编辑文件内容'), '!')
      await user.click(screen.getByRole('button', { name: '保存' }))

      const saveToast = await screen.findByText('文件已保存')
      expect(dialog?.contains(saveToast)).toBe(true)
      expect(dialog?.querySelector('.toast-host')).toHaveClass('is-above-modal')
    } finally {
      if (originalSecureContext) {
        Object.defineProperty(window, 'isSecureContext', originalSecureContext)
      }
      if (originalClipboard) {
        Object.defineProperty(navigator, 'clipboard', originalClipboard)
      } else {
        Reflect.deleteProperty(navigator, 'clipboard')
      }
    }
  })
})
