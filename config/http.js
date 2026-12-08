/**
 * HTTP Server Settings
 * (sails.config.http)
 *
 * Configuration for the underlying HTTP server in Sails.
 * (for additional recommended settings, see `config/env/production.js`)
 *
 * For more information on configuration, check out:
 * https://sailsjs.com/config/http
 */

const Tokens = require('csrf')
const csrfTokens = new Tokens()

module.exports.http = {
  /****************************************************************************
   *                                                                           *
   * Sails/Express middleware to run for every HTTP request.                   *
   * (Only applies to HTTP requests -- not virtual WebSocket requests.)        *
   *                                                                           *
   * https://sailsjs.com/documentation/concepts/middleware                     *
   *                                                                           *
   ****************************************************************************/

  middleware: {
    bodyParser: require('../api/lib/wake-body-parser')(
      require('skipper')({
        verify(req, _res, buffer) {
          const pathname = String(req.url || '').split('?')[0]
          if (
            pathname === '/webhook/github' ||
            /^\/api\/v1\/webhooks\/github\/[^/]+$/.test(pathname)
          ) {
            req.rawBody = Buffer.from(buffer)
          }
        }
      })
    ),
    /***************************************************************************
     *                                                                          *
     * The order in which middleware should be run for HTTP requests.           *
     * (This Sails app's routes are handled by the "router" middleware below.)  *
     *                                                                          *
     ***************************************************************************/
    order: [
      'pwaWorker',
      'cookieParser',
      'session',
      'bodyParser',
      'bearerTokenCsrfBridge',
      'compress',
      'poweredBy',
      'router',
      'www',
      'favicon'
    ],
    // CLI calls authenticate with Bearer tokens, not browser pages. Sails runs
    // CSRF before policies, so give those non-browser requests a valid token
    // without exempting the shared /api/v1 routes used by the dashboard.
    pwaWorker: require('../api/lib/pwa-worker'),
    bearerTokenCsrfBridge: function (req, _res, next) {
      if (!hasUnsafeMethod(req) || !hasBearerToken(req) || !req.session) {
        return next()
      }

      req.session.csrfSecret ||= csrfTokens.secretSync()
      req.headers['x-csrf-token'] ||= csrfTokens.create(req.session.csrfSecret)

      return next()
    }
    /***************************************************************************
     *                                                                          *
     * The body parser that will handle incoming multipart HTTP requests.       *
     *                                                                          *
     * https://sailsjs.com/config/http#?customizing-the-body-parser             *
     *                                                                          *
     ***************************************************************************/
    // bodyParser: (function _configureBodyParser(){
    //   var skipper = require('skipper');
    //   var middlewareFn = skipper({ strict: true });
    //   return middlewareFn;
    // })(),
  }
}

function hasUnsafeMethod(req) {
  return !['GET', 'HEAD', 'OPTIONS'].includes(String(req.method).toUpperCase())
}

function hasBearerToken(req) {
  return /^Bearer\s+\S+/i.test(req.headers.authorization || '')
}
