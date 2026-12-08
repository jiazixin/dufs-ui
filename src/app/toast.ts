import { readonly, ref } from 'vue'

export type ToastTone = 'default' | 'success' | 'error'

export type ToastItem = {
  readonly id: number
  readonly message: string
  readonly tone: ToastTone
}

const items = ref<ToastItem[]>([])
const timers = new Map<number, number>()
let seq = 0

export function showToast(message: string, tone: ToastTone = 'default'): void {
  const id = ++seq
  items.value = [...items.value, { id, message, tone }]
  const timerId = window.setTimeout(() => {
    timers.delete(id)
    items.value = items.value.filter((item) => item.id !== id)
  }, 2600)
  timers.set(id, timerId)
}

export function clearToasts(): void {
  for (const timerId of timers.values()) {
    window.clearTimeout(timerId)
  }
  timers.clear()
  items.value = []
}

export function useToast() {
  return {
    items: readonly(items),
    showToast,
  }
}
