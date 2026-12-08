import { nextTick } from 'vue'
import { render, screen } from '@testing-library/vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { showToast } from '../app/toast'
import { registerTopLayerDialog, unregisterTopLayerDialog } from '../app/top-layer'
import AppToast from './AppToast.vue'

describe('AppToast', () => {
  const originalShowPopover = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'showPopover')
  const originalHidePopover = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'hidePopover')
  const dialogs: HTMLDialogElement[] = []

  function createDialog(): HTMLDialogElement {
    const dialog = document.createElement('dialog')
    dialog.setAttribute('open', '')
    document.body.appendChild(dialog)
    dialogs.push(dialog)
    return dialog
  }

  afterEach(() => {
    vi.runAllTimers()
    vi.useRealTimers()
    vi.restoreAllMocks()

    for (const dialog of dialogs) {
      unregisterTopLayerDialog(dialog)
      dialog.remove()
    }
    dialogs.length = 0

    if (originalShowPopover) {
      Object.defineProperty(HTMLElement.prototype, 'showPopover', originalShowPopover)
    } else {
      Reflect.deleteProperty(HTMLElement.prototype, 'showPopover')
    }
    if (originalHidePopover) {
      Object.defineProperty(HTMLElement.prototype, 'hidePopover', originalHidePopover)
    } else {
      Reflect.deleteProperty(HTMLElement.prototype, 'hidePopover')
    }
  })

  it('promotes toast into the top layer via Popover API and re-promotes above newly opened dialogs', async () => {
    vi.useFakeTimers()
    const showPopover = vi.fn()
    const hidePopover = vi.fn()
    Object.defineProperty(HTMLElement.prototype, 'showPopover', {
      configurable: true,
      writable: true,
      value: showPopover,
    })
    Object.defineProperty(HTMLElement.prototype, 'hidePopover', {
      configurable: true,
      writable: true,
      value: hidePopover,
    })

    const view = render(AppToast)
    const host = view.container.querySelector('.toast-host')
    expect(host).toHaveAttribute('popover', 'manual')
    expect(showPopover).not.toHaveBeenCalled()

    showToast('文件内容已复制', 'success')
    await nextTick()

    expect(screen.getByRole('status', { hidden: true })).toHaveTextContent('文件内容已复制')
    expect(showPopover).toHaveBeenCalledTimes(1)
    expect(host).not.toHaveClass('is-above-modal')

    // Opening a modal dialog while a toast is visible re-promotes the toast above it
    const modal = createDialog()
    registerTopLayerDialog(modal)
    await nextTick()

    expect(host).toHaveClass('is-above-modal')
    expect(hidePopover).toHaveBeenCalledTimes(1)
    expect(showPopover).toHaveBeenCalledTimes(2)

    // After toast expires and leaves, popover closes cleanly
    vi.advanceTimersByTime(2600)
    await nextTick()
    vi.advanceTimersByTime(300)
    await nextTick()

    expect(screen.queryByRole('status', { hidden: true })).not.toBeInTheDocument()
    expect(hidePopover).toHaveBeenCalledTimes(2)
  })

  it('teleports toast host inside the topmost open dialog when Popover API is unavailable', async () => {
    vi.useFakeTimers()
    Reflect.deleteProperty(HTMLElement.prototype, 'showPopover')
    Reflect.deleteProperty(HTMLElement.prototype, 'hidePopover')

    const view = render(AppToast)
    const firstModal = createDialog()
    const secondModal = createDialog()

    registerTopLayerDialog(firstModal)
    await nextTick()

    showToast('文件已保存', 'success')
    await nextTick()

    const toast = screen.getByRole('status')
    expect(toast).toHaveTextContent('文件已保存')
    expect(firstModal.contains(toast)).toBe(true)
    expect(firstModal.querySelector('.toast-host')).toHaveClass('is-above-modal')
    expect(firstModal.querySelector('.toast-host')).not.toHaveAttribute('popover')

    // Opening a second stacked dialog moves the toast into the topmost dialog
    registerTopLayerDialog(secondModal)
    await nextTick()

    expect(secondModal.contains(screen.getByRole('status'))).toBe(true)
    expect(firstModal.contains(screen.getByRole('status'))).toBe(false)

    // Closing all dialogs returns the toast host to normal document flow
    unregisterTopLayerDialog(secondModal)
    unregisterTopLayerDialog(firstModal)
    await nextTick()

    expect(view.container.contains(screen.getByRole('status'))).toBe(true)
    expect(view.container.querySelector('.toast-host')).not.toHaveClass('is-above-modal')
  })
})
