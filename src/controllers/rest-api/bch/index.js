/*
  REST API library for /bch route.
*/

// Public npm libraries.
import Router from 'koa-router'

// Local libraries.
import BchRESTControllerLib from './controller.js'
import Validators from '../middleware/validators.js'
import RateLimit from '../../json-rpc/rate-limit.js'

let _this

class BchRouter {
  constructor (localConfig = {}) {
    // Dependency Injection.
    this.adapters = localConfig.adapters
    if (!this.adapters) {
      throw new Error(
        'Instance of Adapters library required when instantiating BCH REST Controller.'
      )
    }
    this.useCases = localConfig.useCases
    if (!this.useCases) {
      throw new Error(
        'Instance of Use Cases library required when instantiating BCH REST Controller.'
      )
    }

    const dependencies = {
      adapters: this.adapters,
      useCases: this.useCases
    }

    // Encapsulate dependencies.
    this.bchRESTController = new BchRESTControllerLib(dependencies)
    this.validators = new Validators()

    // Public tx-read route. Each cache miss costs the wallet service one round
    // trip, plus one pin-service round trip when the tx backs a pin. 30/min/IP
    // is a separate bucket from the /ipfs pin-read one on purpose: a spike in
    // tx lookups must not starve pin-receipt lookups.
    this.txReadRateLimit = { interval: { min: 1 }, max: 30, prefixKey: 'tx-read' }
    this.txReadLimit = new RateLimit(this.txReadRateLimit)

    // Bind 'this' object to subfunctions used directly as route handlers.
    this.txReadLimitMw = this.txReadLimitMw.bind(this)
    this.getTx = this.getTx.bind(this)

    // Instantiate the router and set the base route.
    const baseUrl = '/bch'
    this.router = new Router({ prefix: baseUrl })

    // Promo alias GET /tx/:txid: same handler, no prefix, so the JSON URL has
    // the same path shape as the explorer page it is promoted next to.
    this.rootRouter = new Router()

    _this = this
  }

  attach (app) {
    if (!app) {
      throw new Error(
        'Must pass app object when attaching REST API controllers.'
      )
    }

    // Define the routes and attach the controller.
    this.router.get('/', this.getStatus)
    this.router.post('/provider', this.postProvider)
    this.router.post('/balance', this.postBalance)
    this.router.post('/utxos', this.postUtxos)
    this.router.post('/utxosBulk', this.postUtxosBulk)
    this.router.post('/broadcast', this.postBroadcast)
    this.router.post('/txHistory', this.postTxHistory)
    this.router.post('/txData', this.postTxData)
    this.router.post('/pubkey', this.postPubKey)
    this.router.post('/utxoIsValid', this.utxoIsValid)
    this.router.post('/getTokenData', this.getTokenData)
    this.router.post('/getTokenData2', this.getTokenData2)
    this.router.get('/service', this.getService)
    this.router.get('/tx/:txid', this.txReadLimitMw, this.getTx)

    // Promo alias, mounted at the app root.
    this.rootRouter.get('/tx/:txid', this.txReadLimitMw, this.getTx)

    // Attach the Controller routes to the Koa app.
    app.use(this.router.routes())
    app.use(this.router.allowedMethods())
    app.use(this.rootRouter.routes())
    app.use(this.rootRouter.allowedMethods())
  }

  // Rate limit middleware shared by GET /bch/tx/:txid and its /tx/:txid alias.
  // The limiter's own 429 body is minimal, so rewrite it into the documented
  // envelope and always carry Retry-After.
  async txReadLimitMw (ctx, next) {
    const allowed = await this.txReadLimit.httpLimiter(ctx)
    if (!allowed) {
      ctx.status = 429
      ctx.set('Retry-After', '60')
      ctx.set('Cache-Control', 'no-store')
      ctx.body = {
        success: false,
        status: 429,
        code: 'RATE_LIMITED',
        message: 'Too many requests, please try again later.'
      }
      return false
    }

    await next()
    return true
  }

  // Public GET /bch/tx/:txid (+ /tx/:txid alias): validate the txid, then relay
  // to the controller.
  async getTx (ctx, next) {
    try {
      await this.validators.ensureTxidParam(ctx)
    } catch (err) {
      // Answer a malformed txid with the documented JSON 422 envelope instead
      // of ctx.throw()'s plain-text body.
      if (ctx.set) ctx.set('Cache-Control', 'no-store')

      ctx.status = 422
      ctx.body = {
        success: false,
        status: 422,
        code: 'TX_MALFORMED',
        message: 'txid must be a 64-character hex transaction ID.'
      }
      return false
    }

    await this.bchRESTController.getTx(ctx, next)
    return true
  }

  async getStatus (ctx, next) {
    await _this.bchRESTController.getStatus(ctx, next)
  }

  async postProvider (ctx, next) {
    await _this.bchRESTController.postProvider(ctx, next)
  }

  async postBalance (ctx, next) {
    await _this.bchRESTController.balance(ctx, next)
  }

  async postUtxos (ctx, next) {
    await _this.bchRESTController.utxos(ctx, next)
  }

  async postUtxosBulk (ctx, next) {
    await _this.bchRESTController.utxosBulk(ctx, next)
  }

  async postBroadcast (ctx, next) {
    await _this.bchRESTController.broadcast(ctx, next)
  }

  async postTxHistory (ctx, next) {
    await _this.bchRESTController.txHistory(ctx, next)
  }

  async postTxData (ctx, next) {
    await _this.bchRESTController.txData(ctx, next)
  }

  async postPubKey (ctx, next) {
    await _this.bchRESTController.pubKey(ctx, next)
  }

  async utxoIsValid (ctx, next) {
    await _this.bchRESTController.utxoIsValid(ctx, next)
  }

  async getTokenData (ctx, next) {
    await _this.bchRESTController.getTokenData(ctx, next)
  }

  async getTokenData2 (ctx, next) {
    await _this.bchRESTController.getTokenData2(ctx, next)
  }

  async getService (ctx, next) {
    await _this.bchRESTController.getService(ctx, next)
  }
}

// module.exports = BchRouter
export default BchRouter
