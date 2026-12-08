/*
  REST API library for the /ipfs route.
*/

// Public npm libraries.
import Router from 'koa-router'

// Local libraries.
import IPFSRESTControllerLib from './controller.js'
import Validators from '../middleware/validators.js'
import RateLimit from '../../json-rpc/rate-limit.js'

// let _this

class IpfsRouter {
  constructor (localConfig = {}) {
    // Dependency Injection.
    this.adapters = localConfig.adapters
    if (!this.adapters) {
      throw new Error(
        'Instance of Adapters library required when instantiating IPFS REST Controller.'
      )
    }
    this.useCases = localConfig.useCases
    if (!this.useCases) {
      throw new Error(
        'Instance of Use Cases library required when instantiating IPFS REST Controller.'
      )
    }

    const dependencies = {
      adapters: this.adapters,
      useCases: this.useCases
    }

    // Encapsulate dependencies.
    this.ipfsRESTController = new IPFSRESTControllerLib(dependencies)
    this.validators = new Validators()

    // Public pin-claim relay: each accepted call costs the pin-service a 3s
    // sleep and two chain fetches. Limit it per IP address.
    this.pinClaimRateLimit = { interval: { min: 1 }, max: 10, prefixKey: 'pin-claim' }
    this.rateLimit = new RateLimit(this.pinClaimRateLimit)

    // Read-only pin-service proxies. Each call fans out over IPFS to the
    // selected provider, so they share one lightweight per-IP budget, kept
    // separate from the pin-claim budget above.
    this.pinReadRateLimit = { interval: { min: 1 }, max: 30, prefixKey: 'pin-read' }
    this.pinReadLimit = new RateLimit(this.pinReadRateLimit)

    // Bind 'this' object to subfunctions used directly as route handlers.
    this.pinClaim = this.pinClaim.bind(this)
    this.pinReadRateLimitMw = this.pinReadRateLimitMw.bind(this)
    this.getPinStatus = this.getPinStatus.bind(this)
    this.getPinByPayment = this.getPinByPayment.bind(this)

    // Instantiate the router and set the base route.
    const baseUrl = '/ipfs'
    this.router = new Router({ prefix: baseUrl })

    // _this = this
  }

  attach (app) {
    if (!app) {
      throw new Error(
        'Must pass app object when attaching REST API controllers.'
      )
    }

    // Define the routes and attach the controller.
    this.router.get('/', this.ipfsRESTController.getStatus)
    this.router.post('/peers', this.ipfsRESTController.getPeers)
    this.router.post('/relays', this.ipfsRESTController.getRelays)
    this.router.post('/connect', this.ipfsRESTController.connect)
    this.router.get('/node', this.ipfsRESTController.getThisNode)
    this.router.get('/view/:cid', this.ipfsRESTController.viewFile)
    this.router.get('/download/:cid', this.ipfsRESTController.downloadFile)
    this.router.get('/service', this.ipfsRESTController.getService)
    this.router.get('/providers', this.ipfsRESTController.getProviders)
    this.router.post('/provider', this.ipfsRESTController.postProvider)
    this.router.get('/file-info/:cid', this.ipfsRESTController.getFileInfo)
    this.router.get('/pins/:page', this.ipfsRESTController.getPins)
    this.router.get('/payment-address', this.pinReadRateLimitMw, this.ipfsRESTController.getPaymentAddress)
    this.router.get('/pin-status/:cid', this.pinReadRateLimitMw, this.getPinStatus)
    this.router.get('/pin-by-payment/:txid', this.pinReadRateLimitMw, this.getPinByPayment)
    this.router.get('/cid2json/:cid', this.ipfsRESTController.cid2json)
    this.router.post('/pin-claim', this.pinClaim)
    // Attach the Controller routes to the Koa app.
    app.use(this.router.routes())
    app.use(this.router.allowedMethods())
  }

  // Public /ipfs/pin-claim route: rate limit and validate the body before
  // relaying to the pin-service.
  async pinClaim (ctx, next) {
    const allowed = await this.rateLimit.httpLimiter(ctx)
    if (!allowed) return false

    await this.validators.ensurePinClaim(ctx)

    await this.ipfsRESTController.pinClaim(ctx, next)
    return true
  }

  // Rate limit middleware shared by the read-only pin-service proxies.
  async pinReadRateLimitMw (ctx, next) {
    const allowed = await this.pinReadLimit.httpLimiter(ctx)
    if (!allowed) return false

    await next()
    return true
  }

  // Public /ipfs/pin-status/:cid route: rate limit and validate the CID before
  // relaying to the pin-service.
  async getPinStatus (ctx, next) {
    await this.validators.ensureCidParam(ctx)

    await this.ipfsRESTController.getPinStatus(ctx, next)
    return true
  }

  // Public /ipfs/pin-by-payment/:txid route: rate limit and validate the
  // payment txid before relaying to the pin-service. Malformed txids answer in
  // the same JSON error envelope as the controller (see getPinByPayment() in
  // controller.js) instead of ctx.throw()'s plain-text body.
  async getPinByPayment (ctx, next) {
    try {
      await this.validators.ensureTxidParam(ctx)
    } catch (err) {
      const status = err.status || 422
      ctx.status = status
      ctx.body = {
        success: false,
        status,
        message: err.message || 'txid must be a 64-character hex transaction ID.'
      }
      return false
    }

    await this.ipfsRESTController.getPinByPayment(ctx, next)
    return true
  }
}

// module.exports = BchRouter
export default IpfsRouter
