import { nextTick, onScopeDispose } from 'vue'

// Layouts own their toast controllers. Register a single native Flash event
// listener before app creation; deliver to the current layout after Vue flushes
// navigation updates. Nothing is read from persisted page/history props.
const receivers = []
let installed = false

export function installFlashToast(router) {
  if (typeof window === 'undefined' || installed) return
  installed = true
  router.on('flash', ({ detail: { flash } }) => {
    if (!flash || typeof flash !== 'object') return
    nextTick(() => receivers.at(-1)?.(flash))
  })
}

export function useFlashToast(toast) {
  const receive = (flash) => {
    if (flash.bridgeActionResult) {
      toast({
        kind: 'bridge-action-result',
        result: flash.bridgeActionResult,
        duration: false
      })
    }
    const notifications = Array.isArray(flash.toast)
      ? flash.toast
      : flash.toast
      ? [flash.toast]
      : []
    for (const notice of notifications) {
      if (typeof notice?.message !== 'string') continue
      const type = ['success', 'error', 'info'].includes(notice.type)
        ? notice.type
        : 'info'
      toast({
        message: notice.message,
        type,
        ...(typeof notice.title === 'string' ? { title: notice.title } : {}),
        ...(type === 'error' ? { duration: 5000 } : {})
      })
    }
    // Other hooks can continue using the adapter's generic named flash API.
    if (!notifications.length) {
      if (typeof flash.success === 'string')
        toast({ message: flash.success, type: 'success' })
      if (typeof flash.error === 'string')
        toast({ message: flash.error, type: 'error', duration: 5000 })
      if (typeof flash.message === 'string')
        toast({ message: flash.message, type: 'info' })
    }
  }
  receivers.push(receive)
  onScopeDispose(() => {
    const index = receivers.indexOf(receive)
    if (index !== -1) receivers.splice(index, 1)
  })
}
