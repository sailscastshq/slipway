const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const root = path.resolve(__dirname, '../..')

function fingerprint(base = root) {
  const hash = createHash('sha256')
  const walk = (relative) => {
    const absolute = path.join(base, relative)
    const item = fs.lstatSync(absolute)
    if (item.isDirectory()) {
      for (const name of fs.readdirSync(absolute).sort()) {
        if (
          name.startsWith('.') ||
          (relative === 'config' && name === 'local.js')
        )
          continue
        walk(path.join(relative, name))
      }
    } else if (item.isFile()) {
      hash
        .update(relative)
        .update('\0')
        .update(fs.readFileSync(absolute))
        .update('\0')
    }
  }
  for (const area of [
    'app.js',
    'package-lock.json',
    'api',
    'config',
    'views',
    'assets/js'
  ])
    walk(area)
  return hash.digest('hex')
}

let source
module.exports = function servePwaWorker(req, res, next) {
  if (
    !['GET', 'HEAD'].includes(req.method) ||
    req.path !== '/slipway-pwa-sw.js'
  )
    return next()

  // Generate once per running release. No private or authenticated content is
  // served here, and the worker never intercepts requests.
  source ||= `/* Slipway release ${fingerprint()} */
self.addEventListener('message', event => {
  if (event.source?.type === 'window' && event.data?.type === 'ACTIVATE_FOR_REFRESH') {
    event.waitUntil(self.skipWaiting())
  }
})
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))
`
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8')
  return res.send(source)
}
module.exports.fingerprint = fingerprint
