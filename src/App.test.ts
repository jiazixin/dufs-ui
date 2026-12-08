import { render, screen } from '@testing-library/vue'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import App from './App.vue'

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

function encodeBase64Utf8(input: string): string {
  const bytes = new TextEncoder().encode(input)
  let binary = ''
  for (const byte of bytes) {
    binary += String.fromCharCode(byte)
  }
  return btoa(binary)
}

function mountIndexData(payload: Record<string, unknown>): void {
  document.getElementById('index-data')?.remove()
  const tpl = document.createElement('template')
  tpl.id = 'index-data'
  tpl.innerHTML = encodeBase64Utf8(JSON.stringify(payload))
  document.body.appendChild(tpl)
}

describe('App UI fixes', () => {
  afterEach(() => {
    document.getElementById('index-data')?.remove()
    window.history.replaceState(null, '', '/')
    vi.restoreAllMocks()
  })

  it('opens current directory QR modal cleanly when href contains literal percent signs', async () => {
    window.history.replaceState(null, '', '/drive/%E8%B5%84%E6%96%99%20100%25/')
    mountIndexData({
      href: '/drive/资料 100%/',
      uri_prefix: '/drive/',
      kind: 'Index',
      allow_upload: true,
      allow_delete: true,
      allow_search: true,
      allow_archive: true,
      paths: [],
    })

    const user = userEvent.setup()
    render(App)

    expect(
      screen.getByRole('heading', { level: 1, name: '资料 100% · 文件列表' }),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '当前目录二维码分享' }))
    expect(await screen.findByText('二维码分享')).toBeInTheDocument()
    expect(screen.getByText('资料 100%', { selector: '.qr-sub' })).toBeInTheDocument()

    expect(screen.getByRole('button', { name: '新建文本' })).toHaveAttribute(
      'aria-label',
      '新建文本',
    )
    expect(screen.getByRole('button', { name: '打包下载' })).toHaveAttribute(
      'aria-label',
      '打包下载',
    )
  })

  it('shows error state instead of empty-search state when search request fails in empty dir', async () => {
    mountIndexData({
      href: '/',
      uri_prefix: '/',
      kind: 'Index',
      allow_upload: true,
      allow_delete: true,
      allow_search: true,
      allow_archive: true,
      paths: [],
    })

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('Service Unavailable', { status: 503 }),
    )

    const user = userEvent.setup()
    render(App)

    const searchInput = screen.getByLabelText('搜索当前目录文件')
    await user.type(searchInput, 'hello')

    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByText('加载失败')).toBeInTheDocument()
    expect(screen.queryByText('没有找到匹配的文件')).not.toBeInTheDocument()
  })
})
