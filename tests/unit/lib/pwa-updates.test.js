const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { test } = require('node:test')
const vm = require('node:vm')

async function fixture({ waiting = true } = {}) {
  const refresh = new EventTarget()
  const later = new EventTarget()
  const card = {
    setAttribute() {},
    querySelector(selector) {
      return selector === '[data-refresh]' ? refresh : later
    }
  }
  const stage = { form: false, ready: true, reloads: 0, messages: 0 }
  const registration = new EventTarget()
  registration.waiting = waiting
    ? {
        postMessage(message) {
          assert.equal(message.type, 'ACTIVATE_FOR_REFRESH')
          stage.messages++
        }
      }
    : null
  const workers = new EventTarget()
  workers.controller = waiting ? {} : null
  workers.getRegistration = async () => null
  workers.register = async (_, options) => {
    assert.equal(options.updateViaCache, 'none')
    return registration
  }
  const window = new EventTarget()
  Object.assign(window, {
    isSecureContext: true,
    self: window,
    top: window,
    setInterval() {},
    setTimeout() {
      return 1
    }
  })
  const document = new EventTarget()
  Object.assign(document, {
    body: { append() {} },
    createElement() {
      return card
    },
    querySelector(selector) {
      if (selector.startsWith('[data-deployment-snapshot'))
        return stage.ready ? {} : null
      return selector.startsWith('meta[') || stage.form ? {} : null
    }
  })
  const routes = new Map()
  const context = vm.createContext({
    window,
    document,
    navigator: { serviceWorker: workers, onLine: true },
    location: {
      hostname: 'hagfish.test',
      pathname: '/',
      reload() {
        stage.reloads++
      }
    },
    MutationObserver: class {
      observe() {}
    },
    clearTimeout() {}
  })
  const source = readFileSync('assets/js/pwa-updates.js', 'utf8')
  vm.runInContext(source.replace('export function ', 'function '), context)
  context.mountPwaUpdates({
    on(name, fn) {
      routes.set(name, fn)
    }
  })
  window.dispatchEvent(new Event('load'))
  await new Promise(setImmediate)
  return { stage, refresh, later, card, workers, routes, context, registration }
}

test('no reload on activation in another window or on first install', async () => {
  for (const waiting of [true, false]) {
    const { stage, card, workers } = await fixture({ waiting })
    workers.controller = {}
    workers.dispatchEvent(new Event('controllerchange'))
    assert.equal(stage.reloads, 0)
    assert.equal(card.hidden, !waiting)
  }
})

test('only explicit refresh can reload and a newly opened dialog cancels it', async () => {
  const { stage, refresh, card, workers, routes, context, registration } =
    await fixture()
  assert.equal(card.hidden, false)
  stage.ready = false
  routes.get('navigate')()
  refresh.dispatchEvent(new Event('click'))
  assert.equal(stage.messages, 0)
  stage.ready = true
  context.location.pathname = '/projects/test/environments/production/logs'
  routes.get('navigate')()
  assert.equal(card.hidden, true)
  refresh.dispatchEvent(new Event('click'))
  assert.equal(stage.messages, 0)

  context.location.pathname = '/'
  routes.get('navigate')()
  refresh.dispatchEvent(new Event('click'))
  assert.equal(stage.messages, 1)
  stage.form = true
  workers.controller = {}
  workers.dispatchEvent(new Event('controllerchange'))
  assert.equal(stage.reloads, 0)
  assert.equal(card.hidden, true)

  stage.form = false
  registration.waiting = null
  routes.get('navigate')()
  refresh.dispatchEvent(new Event('click'))
  assert.equal(stage.reloads, 1)
})
