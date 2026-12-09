/*
  Unit tests for the routes and middleware of the tx JSON route:
  GET /bch/tx/:txid (canonical) and GET /tx/:txid (promo alias), both behind
  their own per-IP `tx-read` budget.
*/

// Public npm libraries
import { assert } from 'chai'
import sinon from 'sinon'

// Local support libraries
import adapters from '../../../mocks/adapters/index.js'
import UseCasesMock from '../../../mocks/use-cases/index.js'
import BchRouter from '../../../../../src/controllers/rest-api/bch/index.js'
import { context as mockContext } from '../../../mocks/ctx-mock.js'
import mockApp from '../../../mocks/app-mock.js'
import { PAYMENT_TXID } from '../../../mocks/tx-fixtures.js'

let uut
let sandbox

describe('#BCH-REST-Router #tx', () => {
  beforeEach(() => {
    const useCases = new UseCasesMock()
    uut = new BchRouter({ adapters, useCases })

    sandbox = sinon.createSandbox()
  })

  afterEach(() => sandbox.restore())

  describe('#routes', () => {
    it('should register GET /bch/tx/:txid behind the tx-read budget', () => {
      uut.attach(mockApp)

      const layer = uut.router.stack.find(
        (l) => l.path === '/bch/tx/:txid' && l.methods.includes('GET')
      )

      assert.exists(layer)
      // Two bound middleware: txReadLimitMw, then the route handler.
      assert.equal(layer.stack.length, 2)
      assert.include(layer.stack[0].name, 'tx')
      assert.include(layer.stack[0].name, 'ReadLimitMw')
      assert.include(layer.stack[1].name, 'getTx')
      assert.deepEqual(layer.paramNames.map((p) => p.name), ['txid'])
    })

    it('should register the /tx/:txid promo alias with the same handler', () => {
      uut.attach(mockApp)

      const layer = uut.rootRouter.stack.find(
        (l) => l.path === '/tx/:txid' && l.methods.includes('GET')
      )

      assert.exists(layer)
      assert.equal(layer.stack.length, 2)
      assert.include(layer.stack[1].name, 'getTx')
      assert.deepEqual(layer.paramNames.map((p) => p.name), ['txid'])
    })

    it('should use a per-IP rate limit separate from the pin-read budget', () => {
      assert.equal(uut.txReadRateLimit.prefixKey, 'tx-read')
      assert.equal(uut.txReadRateLimit.max, 30)
      assert.notEqual(uut.txReadRateLimit.prefixKey, 'pin-read')
    })
  })

  describe('#txReadLimitMw', () => {
    it('should call next() when the request is under the limit', async () => {
      sandbox.stub(uut.txReadLimit, 'httpLimiter').resolves(true)
      const next = sinon.stub().resolves()

      const result = await uut.txReadLimitMw(mockContext(), next)

      assert.isTrue(result)
      assert.isTrue(next.calledOnce)
    })

    it('should answer the documented 429 envelope with Retry-After', async () => {
      sandbox.stub(uut.txReadLimit, 'httpLimiter').resolves(false)
      const next = sinon.stub().resolves()

      const ctx = mockContext()
      const result = await uut.txReadLimitMw(ctx, next)

      assert.isFalse(result)
      assert.isFalse(next.called)
      assert.equal(ctx.status, 429)
      assert.deepEqual(ctx.body, {
        success: false,
        status: 429,
        code: 'RATE_LIMITED',
        message: 'Too many requests, please try again later.'
      })
      assert.equal(ctx.response.get('Retry-After'), '60')
      assert.equal(ctx.response.get('Cache-Control'), 'no-store')
    })
  })

  describe('#getTx route middleware', () => {
    it('should validate the txid then relay to the controller', async () => {
      const validateStub = sandbox.stub(uut.validators, 'ensureTxidParam').resolves(true)
      const controllerStub = sandbox.stub(uut.bchRESTController, 'getTx').resolves()

      const ctx = mockContext()
      ctx.params = { txid: PAYMENT_TXID }

      const result = await uut.getTx(ctx)

      assert.isTrue(result)
      assert.isTrue(validateStub.calledOnce)
      assert.isTrue(controllerStub.calledOnce)
    })

    it('should reject a malformed txid with a JSON 422 envelope before relaying', async () => {
      const controllerStub = sandbox.stub(uut.bchRESTController, 'getTx').resolves()

      const ctx = mockContext()
      ctx.params = { txid: 'abc' }

      const result = await uut.getTx(ctx)

      assert.isFalse(result)
      assert.isFalse(controllerStub.called)
      assert.equal(ctx.status, 422)
      assert.deepEqual(ctx.body, {
        success: false,
        status: 422,
        code: 'TX_MALFORMED',
        message: 'txid must be a 64-character hex transaction ID.'
      })
    })
  })
})
