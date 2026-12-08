import { computed, onScopeDispose, shallowRef, watch } from 'vue'
import type { Ref } from 'vue'

const openDialogs = shallowRef<readonly HTMLDialogElement[]>([])

export function registerTopLayerDialog(dialog: HTMLDialogElement): void {
  const rest = openDialogs.value.filter((entry) => entry !== dialog)
  openDialogs.value = [...rest, dialog]
}

export function unregisterTopLayerDialog(dialog: HTMLDialogElement): void {
  if (!openDialogs.value.includes(dialog)) return
  openDialogs.value = openDialogs.value.filter((entry) => entry !== dialog)
}

export function useTopLayerDialog(
  dialogRef: Readonly<Ref<HTMLDialogElement | null>>,
  isOpen: () => boolean,
): void {
  let registered: HTMLDialogElement | null = null

  function sync(shouldRegister: boolean): void {
    const el = dialogRef.value
    if (shouldRegister && el && el.isConnected) {
      if (registered && registered !== el) {
        unregisterTopLayerDialog(registered)
      }
      registered = el
      registerTopLayerDialog(el)
    } else if (registered) {
      unregisterTopLayerDialog(registered)
      registered = null
    }
  }

  watch(
    [dialogRef, isOpen],
    ([, open]) => {
      sync(open)
    },
    { immediate: true, flush: 'post' },
  )

  onScopeDispose(() => {
    sync(false)
  })
}

export function useTopLayerState() {
  const activeDialog = computed<HTMLDialogElement | null>(
    () => openDialogs.value[openDialogs.value.length - 1] ?? null,
  )
  const hasOpenDialog = computed(() => openDialogs.value.length > 0)

  return {
    activeDialog,
    hasOpenDialog,
  }
}
