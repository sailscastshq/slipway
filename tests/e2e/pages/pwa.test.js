const { test } = require('sounding')
const assert = require('node:assert/strict')

test(
  'Slipway login offers a standalone install and serves an uncached worker',
  { browser: true, world: { name: 'configured-slipway' } },
  async ({ page, expect }) => {
    await page.goto('/login')
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
      'href',
      '/manifest.webmanifest'
    )
    const manifest = await page.request.get('/manifest.webmanifest')
    assert.equal(manifest.status(), 200)
    assert.equal((await manifest.json()).start_url, '/')
    const worker = await page.request.get('/slipway-pwa-sw.js')
    assert.equal(worker.status(), 200)
    assert.equal(worker.headers()['cache-control'], 'no-store')
    assert.match(await worker.text(), /ACTIVATE_FOR_REFRESH/)
  }
)
