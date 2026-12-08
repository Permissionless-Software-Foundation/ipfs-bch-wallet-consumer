/*
  Unit tests for the REST API handler for the /ipfs endpoints.
*/

// Public npm libraries
import { assert } from 'chai'
import sinon from 'sinon'

// Local support libraries
import adapters from '../../../mocks/adapters/index.js'
import UseCasesMock from '../../../mocks/use-cases/index.js'
import IpfsRouter from '../../../../../src/controllers/rest-api/ipfs/index.js'
import { context as mockContext } from '../../../mocks/ctx-mock.js'
import mockApp from '../../../mocks/app-mock.js'

let uut
let sandbox
// let ctx

// const mockContext = require('../../../../unit/mocks/ctx-mock').context

describe('#IPFS-REST-Router', () => {
  // const testUser = {}

  beforeEach(() => {
    const useCases = new UseCasesMock()
    uut = new IpfsRouter({ adapters, useCases })

    sandbox = sinon.createSandbox()

    // Mock the context object.
    // ctx = mockContext()
  })

  afterEach(() => sandbox.restore())

  describe('#constructor', () => {
    it('should throw an error if adapters are not passed in', () => {
      try {
        uut = new IpfsRouter()

        assert.fail('Unexpected code path')
      } catch (err) {
        assert.include(
          err.message,
          'Instance of Adapters library required when instantiating IPFS REST Controller.'
        )
      }
    })

    it('should throw an error if useCases are not passed in', () => {
      try {
        uut = new IpfsRouter({ adapters })

        assert.fail('Unexpected code path')
      } catch (err) {
        assert.include(
          err.message,
          'Instance of Use Cases library required when instantiating IPFS REST Controller.'
        )
      }
    })
  })

  describe('#attach', () => {
    it('should throw an error if app is not passed in.', () => {
      try {
        uut.attach()

        assert.fail('Unexpected code path')
      } catch (err) {
        assert.include(
          err.message,
          'Must pass app object when attaching REST API controllers.'
        )
      }
    })
  })

  describe('#pinClaim route middleware (C-6)', () => {
    it('should rate limit, validate, then relay the pin claim', async () => {
      const rateStub = sandbox.stub(uut.rateLimit, 'httpLimiter').resolves(true)
      const validateStub = sandbox.stub(uut.validators, 'ensurePinClaim').resolves(true)
      const controllerStub = sandbox.stub(uut.ipfsRESTController, 'pinClaim').resolves()

      const result = await uut.pinClaim(mockContext())

      assert.isTrue(result)
      assert.isTrue(rateStub.calledOnce)
      assert.isTrue(validateStub.calledOnce)
      assert.isTrue(controllerStub.calledOnce)
    })

    it('should not validate or relay when the rate limit is hit', async () => {
      sandbox.stub(uut.rateLimit, 'httpLimiter').resolves(false)
      const validateStub = sandbox.stub(uut.validators, 'ensurePinClaim').resolves(true)
      const controllerStub = sandbox.stub(uut.ipfsRESTController, 'pinClaim').resolves()

      const result = await uut.pinClaim(mockContext())

      assert.isFalse(result)
      assert.isFalse(validateStub.called)
      assert.isFalse(controllerStub.called)
    })

    it('should reject a malformed body before relaying', async () => {
      sandbox.stub(uut.rateLimit, 'httpLimiter').resolves(true)
      const controllerStub = sandbox.stub(uut.ipfsRESTController, 'pinClaim').resolves()

      const ctx = mockContext()
      ctx.request.body = { proofOfBurnTxid: 'short' }

      try {
        await uut.pinClaim(ctx)
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 422)
        assert.include(err.message, 'proofOfBurnTxid')
        assert.isFalse(controllerStub.called)
      }
    })
  })

  describe('#pinReadRateLimitMw (C-5)', () => {
    it('should call next() when the request is under the limit', async () => {
      sandbox.stub(uut.pinReadLimit, 'httpLimiter').resolves(true)
      const next = sinon.stub().resolves()

      const result = await uut.pinReadRateLimitMw(mockContext(), next)

      assert.isTrue(result)
      assert.isTrue(next.calledOnce)
    })

    it('should not call next() when the limit is hit', async () => {
      sandbox.stub(uut.pinReadLimit, 'httpLimiter').resolves(false)
      const next = sinon.stub().resolves()

      const result = await uut.pinReadRateLimitMw(mockContext(), next)

      assert.isFalse(result)
      assert.isFalse(next.called)
    })

    it('should use a per-IP rate limit separate from the pin-claim budget', () => {
      assert.equal(uut.pinReadRateLimit.prefixKey, 'pin-read')
      assert.notEqual(uut.pinReadRateLimit.prefixKey, uut.pinClaimRateLimit.prefixKey)
    })
  })

  describe('#getPinStatus route middleware (C-5)', () => {
    it('should validate the CID then relay to the controller', async () => {
      const validateStub = sandbox.stub(uut.validators, 'ensureCidParam').resolves(true)
      const controllerStub = sandbox.stub(uut.ipfsRESTController, 'getPinStatus').resolves()

      const ctx = mockContext()
      ctx.params = { cid: 'bafybeied3zdwdiro7fqytyha2yfband4lwcrtozmf6shynylt3kexh26dq' }

      const result = await uut.getPinStatus(ctx)

      assert.isTrue(result)
      assert.isTrue(validateStub.calledOnce)
      assert.isTrue(controllerStub.calledOnce)
    })

    it('should reject an empty CID before relaying', async () => {
      const controllerStub = sandbox.stub(uut.ipfsRESTController, 'getPinStatus').resolves()

      const ctx = mockContext()
      ctx.params = { cid: '' }

      try {
        await uut.getPinStatus(ctx)
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 422)
        assert.include(err.message, 'cid')
        assert.isFalse(controllerStub.called)
      }
    })
  })

  describe('#getPinByPayment route middleware (PR 2)', () => {
    const txid = '52dd6c80fbdc93c79b2421fe3cb5e610f9ab41da629acc5fdf2943776445f6a9'

    it('should validate the txid then relay to the controller', async () => {
      const validateStub = sandbox.stub(uut.validators, 'ensureTxidParam').resolves(true)
      const controllerStub = sandbox.stub(uut.ipfsRESTController, 'getPinByPayment').resolves()

      const ctx = mockContext()
      ctx.params = { txid }

      const result = await uut.getPinByPayment(ctx)

      assert.isTrue(result)
      assert.isTrue(validateStub.calledOnce)
      assert.isTrue(controllerStub.calledOnce)
    })

    it('should reject a malformed txid with a JSON 422 envelope before relaying', async () => {
      const controllerStub = sandbox.stub(uut.ipfsRESTController, 'getPinByPayment').resolves()

      const ctx = mockContext()
      ctx.params = { txid: 'abc' }

      const result = await uut.getPinByPayment(ctx)

      assert.isFalse(result)
      assert.isFalse(controllerStub.called)
      assert.equal(ctx.status, 422)
      assert.deepEqual(ctx.body, {
        success: false,
        status: 422,
        message: 'txid must be a 64-character hex transaction ID.'
      })
    })

    it('should reject a missing txid with a JSON 422 envelope before relaying', async () => {
      const controllerStub = sandbox.stub(uut.ipfsRESTController, 'getPinByPayment').resolves()

      const ctx = mockContext()
      ctx.params = {}

      const result = await uut.getPinByPayment(ctx)

      assert.isFalse(result)
      assert.isFalse(controllerStub.called)
      assert.equal(ctx.status, 422)
      assert.deepEqual(ctx.body, {
        success: false,
        status: 422,
        message: 'txid must be a non-empty string.'
      })
    })

    it('should register GET /ipfs/pin-by-payment/:txid behind the pin-read budget', () => {
      uut.attach(mockApp)

      const layer = uut.router.stack.find(
        (l) => l.path === '/ipfs/pin-by-payment/:txid' && l.methods.includes('GET')
      )

      assert.exists(layer)
      // Two middleware: pinReadRateLimitMw, then the route handler. Both are
      // bound in the constructor, hence the `bound ` name prefix.
      assert.equal(layer.stack.length, 2)
      assert.include(layer.stack[0].name, 'pinReadRateLimitMw')
      assert.include(layer.stack[1].name, 'getPinByPayment')
      assert.deepEqual(layer.paramNames.map((p) => p.name), ['txid'])
    })
  })

  describe('#getProviders (C-9)', () => {
    it('should route to controller', async () => {
      const spy = sandbox.stub(uut.ipfsRESTController, 'getProviders').resolves(true)

      await uut.ipfsRESTController.getProviders()
      assert.isTrue(spy.calledOnce)
    })
  })

  describe('#postProvider (C-9)', () => {
    it('should route to controller', async () => {
      const spy = sandbox.stub(uut.ipfsRESTController, 'postProvider').resolves(true)

      await uut.ipfsRESTController.postProvider()
      assert.isTrue(spy.calledOnce)
    })

    it('should keep GET /ipfs/providers public (no auth middleware)', () => {
      // Routes are registered in attach().
      uut.attach(mockApp)

      const layer = uut.router.stack.find(
        (l) => l.path === '/ipfs/providers' && l.methods.includes('GET')
      )

      assert.exists(layer)
      // Only the controller handler: discovery state is already public via
      // POST /ipfs/peers.
      assert.equal(layer.stack.length, 1)
    })

    it('should answer 403 on POST /ipfs/provider when no admin token is configured', async () => {
      // Latched-shut default for public deployments.
      uut.ipfsRESTController.config = { ipfsProviderAdminToken: '' }

      const ctx = mockContext()
      ctx.request.body = { provider: 'QmProvider1' }

      try {
        await uut.ipfsRESTController.postProvider(ctx)

        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 403)
        assert.include(err.message, 'provider switching disabled')
      }
    })
  })
})
