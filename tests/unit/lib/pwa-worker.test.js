const assert = require('node:assert/strict')
const { test } = require('node:test')
const { readFileSync } = require('node:fs')
const serve = require('../../../api/lib/pwa-worker')

test('manifest installs the public Slipway app shell with both icon sizes', () => {
  const manifest = JSON.parse(readFileSync('assets/manifest.webmanifest'))
  assert.equal(manifest.display, 'standalone')
  assert.equal(manifest.scope, '/')
  assert.equal(manifest.start_url, '/')
  assert.deepEqual(
    manifest.icons.map((icon) => icon.sizes),
    ['192x192', '512x512']
  )
  for (const icon of manifest.icons) {
    const png = readFileSync('assets' + icon.src)
    const size = Number.parseInt(icon.sizes)
    assert.equal(png.readUInt32BE(16), size)
    assert.equal(png.readUInt32BE(20), size)
  }
})

test('Slipway worker serves only its own no-store lifecycle script, never private fetches', () => {
  const headers = {}
  let source
  let passed = 0
  const res = {
    setHeader: (k, v) => {
      headers[k] = v
    },
    send: (value) => {
      source = value
    }
  }
  const next = () => {
    passed++
  }
  serve({ method: 'GET', path: '/' }, res, next)
  serve({ method: 'POST', path: '/slipway-pwa-sw.js' }, res, next)
  assert.equal(passed, 2)
  assert.equal(source, undefined)
  serve({ method: 'GET', path: '/slipway-pwa-sw.js' }, res, next)
  assert.equal(headers['Cache-Control'], 'no-store')
  assert.match(headers['Content-Type'], /javascript/)
  assert.match(source, /Slipway release [a-f0-9]{64}/)
  assert.doesNotMatch(
    source,
    /addEventListener\(['"](fetch|install)|\bcaches\./
  )
  assert.match(source, /ACTIVATE_FOR_REFRESH/)
})

test('the installed dashboard is limited to native root/login, not hosted integration surfaces', () => {
  const ejs = require('ejs')
  const template = readFileSync('views/app.ejs', 'utf8')
  const render = (component, props = {}) =>
    ejs.render(template, {
      page: { component, props },
      shipwright: { styles: () => '', scripts: () => '' }
    })

  assert.match(render('dashboard/index'), /rel="manifest"/)
  assert.match(render('auth/login'), /rel="manifest"/)
  assert.doesNotMatch(render('projects/helm'), /rel="manifest"/)
  assert.doesNotMatch(render('bearing/feedback'), /rel="manifest"/)
  assert.doesNotMatch(
    render('dashboard/index', {
      hostAssetBasePath: '/_slipway/bearing/_assets'
    }),
    /rel="manifest"/
  )
})
