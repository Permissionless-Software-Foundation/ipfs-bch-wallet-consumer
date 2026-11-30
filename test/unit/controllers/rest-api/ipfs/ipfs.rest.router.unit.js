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
// const app = require('../../../mocks/app-mock')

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
})
