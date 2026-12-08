import { effectScope, nextTick, ref } from 'vue'
import { afterEach, describe, expect, it } from 'vitest'
import {
  registerTopLayerDialog,
  unregisterTopLayerDialog,
  useTopLayerDialog,
  useTopLayerState,
} from './top-layer'

describe('top-layer', () => {
  const createdDialogs: HTMLDialogElement[] = []

  function createConnectedDialog(): HTMLDialogElement {
    const dialog = document.createElement('dialog')
    document.body.appendChild(dialog)
    createdDialogs.push(dialog)
    return dialog
  }

  afterEach(() => {
    for (const dialog of createdDialogs) {
      unregisterTopLayerDialog(dialog)
      dialog.remove()
    }
    createdDialogs.length = 0
  })

  it('tracks stacked modal dialogs and exposes the topmost open dialog', () => {
    const { activeDialog, hasOpenDialog } = useTopLayerState()
    const first = createConnectedDialog()
    const second = createConnectedDialog()

    expect(hasOpenDialog.value).toBe(false)
    expect(activeDialog.value).toBeNull()

    registerTopLayerDialog(first)
    expect(hasOpenDialog.value).toBe(true)
    expect(activeDialog.value).toBe(first)

    registerTopLayerDialog(second)
    expect(activeDialog.value).toBe(second)

    unregisterTopLayerDialog(second)
    expect(activeDialog.value).toBe(first)

    unregisterTopLayerDialog(first)
    expect(hasOpenDialog.value).toBe(false)
    expect(activeDialog.value).toBeNull()
  })

  it('registers reactive dialog state and cleans up automatically on scope dispose', async () => {
    const { activeDialog, hasOpenDialog } = useTopLayerState()
    const dialogEl = createConnectedDialog()
    const dialogRef = ref<HTMLDialogElement | null>(dialogEl)
    const isOpen = ref(false)

    const scope = effectScope()
    scope.run(() => {
      useTopLayerDialog(dialogRef, () => isOpen.value)
    })

    await nextTick()
    expect(hasOpenDialog.value).toBe(false)

    isOpen.value = true
    await nextTick()
    expect(activeDialog.value).toBe(dialogEl)

    scope.stop()
    expect(hasOpenDialog.value).toBe(false)
    expect(activeDialog.value).toBeNull()
  })
})
