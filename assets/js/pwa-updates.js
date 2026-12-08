const SAFE_PATHS = new Set(['/'])
const INSTALL_PATHS = new Set(['/', '/login'])
const ACTIVE_FORM =
  'dialog[open], [role="dialog"], [aria-modal="true"], form, .xterm, .cm-editor, [contenteditable="true"], [data-pwa-busy], [data-deployment-state="deploying"]'

/** Only offer Refresh on known read-only surfaces; editing, checkout and OAuth
 * routes never opt in. Any form or modal inside the app also fails closed. */
function safeToReload() {
  const path = location.pathname.replace(/\/$/, '') || '/'
  return (
    navigator.onLine &&
    SAFE_PATHS.has(path) &&
    document.querySelector('[data-deployment-snapshot="ready"]') &&
    !document.querySelector(ACTIVE_FORM)
  )
}

export function mountPwaUpdates(router) {
  if (!window.isSecureContext || !navigator.serviceWorker) return
  if (['localhost', '127.0.0.1'].includes(location.hostname)) return
  if (window.top !== window.self || window.__SLIPWAY_ASSET_PREFIX__) return
  if (!INSTALL_PATHS.has(location.pathname)) return
  if (!document.querySelector('meta[name="slipway-pwa"]')) return

  window.addEventListener(
    'load',
    async () => {
      const workers = navigator.serviceWorker
      let registration
      try {
        const workerUrl = '/slipway-pwa-sw.js'
        const existing = await workers.getRegistration('/')
        if (
          [existing?.active, existing?.waiting, existing?.installing].some(
            (worker) =>
              worker && new URL(worker.scriptURL).pathname !== workerUrl
          )
        )
          return
        registration = await workers.register(workerUrl, {
          updateViaCache: 'none'
        })
      } catch {
        return // Installability must never break opening the dashboard.
      }

      const card = document.createElement('aside')
      card.setAttribute('aria-label', 'Slipway dashboard update')
      card.className =
        'fixed inset-x-4 bottom-5 z-40 mx-auto max-w-sm rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm text-black shadow-lg dark:border-gray-800 dark:bg-gray-950 dark:text-gray-100'
      card.innerHTML =
        '<p role="status" class="font-semibold">A dashboard update is ready</p><p class="mt-1">Refresh this tab when you’re ready.</p><div class="mt-3 flex justify-end gap-3"><button type="button" data-later class="rounded-md px-2 py-2">Later</button><button type="button" data-refresh class="rounded-md bg-black px-3 py-2 font-semibold text-white dark:bg-white dark:text-black">Refresh</button></div>'
      document.body.append(card)
      const refresh = card.querySelector('[data-refresh]')
      let pending = Boolean(registration.waiting)
      let deferred = false
      let updateInProgress = false
      let navigating = 0
      let timeout
      let controller = workers.controller

      function render() {
        card.hidden = !pending || deferred || navigating > 0 || !safeToReload()
        refresh.disabled = updateInProgress
      }

      router.on('start', () => {
        navigating++
        render()
      })
      router.on('finish', () => {
        navigating = Math.max(0, navigating - 1)
        render()
      })
      router.on('navigate', render)
      const observation = new MutationObserver(render)
      observation.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: [
          'aria-modal',
          'open',
          'contenteditable',
          'data-pwa-busy',
          'data-deployment-snapshot',
          'role'
        ]
      })

      function update() {
        if (document.visibilityState !== 'visible') return
        registration.update().catch(() => {})
        render()
      }
      window.addEventListener('focus', update)
      window.addEventListener('online', update)
      window.addEventListener('offline', render)
      document.addEventListener('visibilitychange', update)
      window.setInterval(update, 15 * 60 * 1000)
      registration.addEventListener('updatefound', () => {
        const installing = registration.installing
        installing?.addEventListener('statechange', () => {
          if (installing.state === 'installed' && workers.controller) {
            pending = true
            deferred = false
            render()
          }
        })
      })
      workers.addEventListener('controllerchange', () => {
        // The initial install doesn't mean this page is out of date.
        if (controller && controller !== workers.controller) pending = true
        controller = workers.controller
        if (updateInProgress) {
          clearTimeout(timeout)
          updateInProgress = false
          if (navigating === 0 && safeToReload()) return location.reload()
        }
        render()
      })
      card.querySelector('[data-later]').addEventListener('click', () => {
        deferred = true
        render()
      })
      refresh.addEventListener('click', () => {
        if (!pending || navigating || !safeToReload() || updateInProgress)
          return
        const waiting = registration.waiting
        if (!waiting) return location.reload()
        updateInProgress = true
        timeout = window.setTimeout(() => {
          updateInProgress = false
          render()
        }, 8000)
        waiting.postMessage({ type: 'ACTIVATE_FOR_REFRESH' })
        render()
      })
      const favicon = document.querySelector('link[data-deployment-state]')
      if (favicon)
        observation.observe(favicon, {
          attributes: true,
          attributeFilter: ['data-deployment-state']
        })
      render()
    },
    { once: true }
  )
}
