<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useToast } from '../app/toast'
import { useTopLayerState } from '../app/top-layer'

function hasPopoverSupport(): boolean {
  return (
    typeof HTMLElement !== 'undefined' &&
    'showPopover' in HTMLElement.prototype &&
    'hidePopover' in HTMLElement.prototype
  )
}

const { items } = useToast()
const { activeDialog, hasOpenDialog } = useTopLayerState()

const isPopoverSupported = hasPopoverSupport()
const hostRef = ref<HTMLDivElement | null>(null)
let isPopoverShown = false
let closeFallbackTimer: number | null = null

const teleportTarget = computed<HTMLDialogElement | null>(() => {
  if (isPopoverSupported) return null
  return activeDialog.value
})

function clearCloseFallbackTimer(): void {
  if (closeFallbackTimer !== null) {
    window.clearTimeout(closeFallbackTimer)
    closeFallbackTimer = null
  }
}

function openPopover(shouldReopen = false): void {
  clearCloseFallbackTimer()
  if (!isPopoverSupported) return
  const el = hostRef.value
  if (!el || !el.isConnected) return
  if (isPopoverShown && !shouldReopen) return
  try {
    if (isPopoverShown) {
      el.hidePopover()
      isPopoverShown = false
    }
    el.showPopover()
    isPopoverShown = true
  } catch {
    isPopoverShown = false
  }
}

function closePopover(): void {
  clearCloseFallbackTimer()
  if (!isPopoverSupported || !isPopoverShown) return
  const el = hostRef.value
  isPopoverShown = false
  if (!el || !el.isConnected) return
  try {
    el.hidePopover()
  } catch {
    // Ignore if popover was already closed by the browser
  }
}

function handleAfterLeave(): void {
  if (items.value.length === 0) {
    closePopover()
  }
}

watch(
  () => items.value.length,
  (count) => {
    if (count > 0) {
      openPopover()
    } else if (isPopoverShown) {
      clearCloseFallbackTimer()
      closeFallbackTimer = window.setTimeout(() => {
        if (items.value.length === 0) {
          closePopover()
        }
      }, 300)
    }
  },
)

watch(
  activeDialog,
  (dialog) => {
    if (dialog && items.value.length > 0) {
      openPopover(true)
    }
  },
  { flush: 'post' },
)

onMounted(() => {
  if (items.value.length > 0) {
    openPopover()
  }
})

onBeforeUnmount(() => {
  closePopover()
})
</script>

<template>
  <Teleport :to="teleportTarget ?? 'body'" :disabled="teleportTarget === null">
    <div
      ref="hostRef"
      class="toast-host"
      :class="{ 'is-above-modal': hasOpenDialog }"
      :popover="isPopoverSupported ? 'manual' : undefined"
    >
      <TransitionGroup
        name="toast"
        tag="div"
        class="toast-container"
        aria-live="polite"
        @after-leave="handleAfterLeave"
      >
        <div
          v-for="item in items"
          :key="item.id"
          class="toast"
          :class="`is-${item.tone}`"
          role="status"
        >
          {{ item.message }}
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

<style scoped>
.toast-host {
  position: fixed;
  inset: 66px 0 auto;
  margin: 0 auto;
  padding: 0;
  border: none;
  width: fit-content;
  height: fit-content;
  max-width: calc(100vw - 24px);
  color: var(--text);
  background: transparent;
  overflow: visible;
  z-index: 100;
  pointer-events: none;
  transition: top var(--duration-base) var(--ease-out);
}

.toast-host.is-above-modal {
  top: 20px;
}

.toast-host::backdrop {
  display: none;
}

.toast-container {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.toast {
  padding: 9px 16px;
  border-radius: var(--radius-pill);
  background: var(--accent);
  color: var(--accent-fg);
  font-size: 13px;
  font-weight: 500;
  box-shadow: var(--shadow-md);
  will-change: transform, opacity;
}

.toast.is-success {
  background: var(--success);
  color: var(--success-fg);
}

.toast.is-error {
  background: var(--danger);
  color: var(--danger-fg);
}

.toast-enter-active {
  transition:
    opacity var(--duration-base) var(--ease-out),
    transform var(--duration-base) var(--ease-out);
}

.toast-leave-active {
  transition:
    opacity var(--duration-fast) var(--ease-in),
    transform var(--duration-fast) var(--ease-in);
}

.toast-enter-from {
  opacity: 0;
  transform: translateY(-8px) scale(0.96);
}

.toast-leave-to {
  opacity: 0;
  transform: translateY(-6px) scale(0.96);
}

.toast-move {
  transition: transform var(--duration-base) var(--ease-out);
}
</style>
