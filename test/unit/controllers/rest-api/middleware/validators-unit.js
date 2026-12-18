/*
  Unit tests for the REST API middleware that validates users.
*/

// Public npm libraries
import { assert } from 'chai'
import sinon from 'sinon'

// Local libraries
import Validators from '../../../../../src/controllers/rest-api/middleware/validators.js'
import { context as mockContext } from '../../../../unit/mocks/ctx-mock.js'

describe('#Validators', () => {
  let uut
  let ctx
  let sandbox

  beforeEach(() => {
    uut = new Validators()

    // Mock the context object.
    ctx = mockContext()

    sandbox = sinon.createSandbox()
  })

  afterEach(() => sandbox.restore())

  describe('#getToken', () => {
    it('should return null if no header is provided', () => {
      const result = uut.getToken(ctx)

      assert.equal(result, null)
    })

    it('should return null if header is not in two parts', () => {
      ctx.request.header.authorization = 'Bearer'

      const result = uut.getToken(ctx)

      assert.equal(result, null)
    })

    it('should return null if first part of header does not container the word bearer', () => {
      ctx.request.header.authorization = 'some thing'

      const result = uut.getToken(ctx)

      assert.equal(result, null)
    })

    it('should return the JWT token from the header', () => {
      const jwt = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6IjYzMjNiNTUwNzgxYWYzNTc4YzI0ZmU5YiIsImlhdCI6MTY2MzQ0NDczNCwiZXhwIjoxNjYzNTMxMTM0fQ.BY5sOfXc4z5axS98CdTfyqnO9y2wijOlwnv52rcvxHA'
      ctx.request.header.authorization = `Bearer ${jwt}`

      const result = uut.getToken(ctx)

      assert.equal(result, jwt)
    })
  })

  describe('#ensureUser', () => {
    it('should throw error if token is not provided', async () => {
      try {
        // Mock dependencies and force desired code path
        sandbox.stub(uut, 'getToken').returns()

        await uut.ensureUser(ctx)

        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(ctx.status, 401)
      }
    })

    it('should throw error if token can not be verified', async () => {
      try {
        // Mock dependencies and force desired code path
        sandbox.stub(uut, 'getToken').returns('fake-jwt')
        sandbox.stub(uut.jwt, 'verify').throws(new Error('test error'))

        await uut.ensureUser(ctx)

        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(ctx.status, 401)
      }
    })

    it('should throw error if user can not be found in database', async () => {
      try {
        // Mock dependencies and force desired code path
        sandbox.stub(uut, 'getToken').returns('fake-jwt')
        sandbox.stub(uut.jwt, 'verify').returns({})
        sandbox.stub(uut.User, 'findById').resolves(false)

        await uut.ensureUser(ctx)

        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(ctx.status, 401)
      }
    })

    it('should return true if the user is verified', async () => {
      // Mock dependencies and force desired code path
      sandbox.stub(uut, 'getToken').returns('fake-jwt')
      sandbox.stub(uut.jwt, 'verify').returns({})
      sandbox.stub(uut.User, 'findById').resolves({ user: 'alice' })

      const result = await uut.ensureUser(ctx)

      assert.equal(result, true)
    })
  })

  describe('#ensureUser', () => {
    it('should throw error if token is not provided', async () => {
      try {
        // Mock dependencies and force desired code path
        sandbox.stub(uut, 'getToken').returns()

        await uut.ensureAdmin(ctx)

        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(ctx.status, 401)
      }
    })

    it('should throw error if token can not be verified', async () => {
      try {
        // Mock dependencies and force desired code path
        sandbox.stub(uut, 'getToken').returns('fake-jwt')
        sandbox.stub(uut.jwt, 'verify').throws(new Error('test error'))

        await uut.ensureAdmin(ctx)

        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(ctx.status, 401)
      }
    })

    it('should throw error if user can not be found in database', async () => {
      try {
        // Mock dependencies and force desired code path
        sandbox.stub(uut, 'getToken').returns('fake-jwt')
        sandbox.stub(uut.jwt, 'verify').returns({})
        sandbox.stub(uut.User, 'findById').resolves(false)

        await uut.ensureAdmin(ctx)

        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(ctx.status, 401)
      }
    })

    it('should throw error if user is not an admin', async () => {
      try {
        // Mock dependencies and force desired code path
        sandbox.stub(uut, 'getToken').returns('fake-jwt')
        sandbox.stub(uut.jwt, 'verify').returns({})
        sandbox.stub(uut.User, 'findById').resolves({ type: 'user' })

        await uut.ensureAdmin(ctx)

        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(ctx.status, 401)
      }
    })

    it('should return true if the user is an admin', async () => {
      // Mock dependencies and force desired code path
      sandbox.stub(uut, 'getToken').returns('fake-jwt')
      sandbox.stub(uut.jwt, 'verify').returns({})
      sandbox.stub(uut.User, 'findById').resolves({ type: 'admin' })

      const result = await uut.ensureAdmin(ctx)

      assert.equal(result, true)
    })
  })

  describe('#ensureTargetUserOrAdmin', () => {
    it('should throw error if token is not provided', async () => {
      try {
        // Mock dependencies and force desired code path
        sandbox.stub(uut, 'getToken').returns()

        await uut.ensureTargetUserOrAdmin(ctx)

        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(ctx.status, 401)
      }
    })

    it('should throw error if token can not be verified', async () => {
      try {
        // Mock dependencies and force desired code path
        sandbox.stub(uut, 'getToken').returns('fake-jwt')
        sandbox.stub(uut.jwt, 'verify').throws(new Error('test error'))

        ctx.params = {
          id: '456'
        }

        await uut.ensureTargetUserOrAdmin(ctx)

        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(ctx.status, 401)
      }
    })

    it('should throw error if user can not be found in database', async () => {
      try {
        // Mock dependencies and force desired code path
        sandbox.stub(uut, 'getToken').returns('fake-jwt')
        sandbox.stub(uut.jwt, 'verify').returns({})
        sandbox.stub(uut.User, 'findById').resolves(false)

        ctx.params = {
          id: '456'
        }

        await uut.ensureTargetUserOrAdmin(ctx)

        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(ctx.status, 401)
      }
    })

    it('should throw error if user is not an admin', async () => {
      try {
        // Mock dependencies and force desired code path
        sandbox.stub(uut, 'getToken').returns('fake-jwt')
        sandbox.stub(uut.jwt, 'verify').returns({})
        sandbox.stub(uut.User, 'findById').resolves({ type: 'user' })

        ctx.params = {
          id: '456'
        }

        await uut.ensureTargetUserOrAdmin(ctx)

        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(ctx.status, 401)
      }
    })

    it('should throw error is user is not admin or target user', async () => {
      try {
        // Mock dependencies and force desired code path
        sandbox.stub(uut, 'getToken').returns('fake-jwt')
        sandbox.stub(uut.jwt, 'verify').returns({})
        sandbox.stub(uut.User, 'findById').resolves({ type: 'user', _id: '123' })

        ctx.params = {
          id: '456'
        }

        await uut.ensureTargetUserOrAdmin(ctx)

        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(ctx.status, 401)
      }
    })

    it('should return true if the user is an admin', async () => {
      // Mock dependencies and force desired code path
      sandbox.stub(uut, 'getToken').returns('fake-jwt')
      sandbox.stub(uut.jwt, 'verify').returns({})
      sandbox.stub(uut.User, 'findById').resolves({ type: 'admin', _id: '123' })

      ctx.params = {
        id: '456'
      }

      const result = await uut.ensureTargetUserOrAdmin(ctx)

      assert.equal(result, true)
    })

    it('should return true if the user is the target user', async () => {
      // Mock dependencies and force desired code path
      sandbox.stub(uut, 'getToken').returns('fake-jwt')
      sandbox.stub(uut.jwt, 'verify').returns({})
      sandbox.stub(uut.User, 'findById').resolves({ type: 'user', _id: '123' })

      ctx.params = {
        id: '123'
      }

      const result = await uut.ensureTargetUserOrAdmin(ctx)

      assert.equal(result, true)
    })
  })

  describe('#ensurePinClaim', () => {
    const validBody = () => ({
      proofOfBurnTxid: 'be4b63156c93f58ed311d403d9f756deda9abbc81d0fef8fbe5d769538b4261c',
      cid: 'bafybeied3zdwdiro7fqytyha2yfband4lwcrtozmf6shynylt3kexh26dq',
      claimTxid: 'c71e2f2cdf8658d90c61ac6183b8ffeeb359779807b317386044705d8352f0f2',
      filename: 'mutable-67ccefcca67097473e78ca10.json',
      address: 'bitcoincash:qqs2wrahl6azn9qdyrmp9ygeejqvzr8ruv7e9m30fr'
    })

    it('should return true for a valid pin-claim body', async () => {
      ctx.request.body = validBody()

      const result = await uut.ensurePinClaim(ctx)

      assert.isTrue(result)
    })

    it('should accept the canonical paymentTxid field', async () => {
      const body = validBody()
      body.paymentTxid = body.proofOfBurnTxid
      delete body.proofOfBurnTxid
      ctx.request.body = body

      const result = await uut.ensurePinClaim(ctx)

      assert.isTrue(result)
    })

    it('should throw a 422 naming both accepted keys when neither is provided', async () => {
      const body = validBody()
      delete body.proofOfBurnTxid
      ctx.request.body = body

      try {
        await uut.ensurePinClaim(ctx)
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 422)
        assert.include(err.message, 'paymentTxid')
        assert.include(err.message, 'proofOfBurnTxid')
      }
    })

    it('should throw a 422 error for an invalid pin-claim body', async () => {
      ctx.request.body = { ...validBody(), proofOfBurnTxid: 'short' }

      try {
        await uut.ensurePinClaim(ctx)
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 422)
        assert.include(err.message, 'proofOfBurnTxid')
      }
    })

    it('should throw an error if no Koa context is passed in', async () => {
      try {
        await uut.ensurePinClaim()
        assert.fail('Unexpected result')
      } catch (err) {
        assert.include(err.message, 'ctx.request is required')
      }
    })
  })

  describe('#ensureCidParam (C-5)', () => {
    it('should return true for a CIDv1 path parameter', async () => {
      ctx.params = { cid: 'bafybeied3zdwdiro7fqytyha2yfband4lwcrtozmf6shynylt3kexh26dq' }

      const result = await uut.ensureCidParam(ctx)

      assert.isTrue(result)
    })

    it('should return true for a CIDv0 path parameter', async () => {
      ctx.params = { cid: 'QmYwAPJzv5CZsnA625s3Xf2nemtYgPpHdWEz79ojWnPbdG' }

      const result = await uut.ensureCidParam(ctx)

      assert.isTrue(result)
    })

    it('should throw a 422 error for an empty CID', async () => {
      ctx.params = { cid: '' }

      try {
        await uut.ensureCidParam(ctx)
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 422)
        assert.include(err.message, 'cid must be a non-empty string.')
      }
    })

    it('should throw a 422 error for a CID containing whitespace', async () => {
      ctx.params = { cid: 'not a cid' }

      try {
        await uut.ensureCidParam(ctx)
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 422)
        assert.include(err.message, 'cid is not a valid IPFS CID.')
      }
    })

    it('should throw an error if no params are passed in', async () => {
      try {
        await uut.ensureCidParam({})
        assert.fail('Unexpected result')
      } catch (err) {
        assert.include(err.message, 'ctx.params is required')
      }
    })
  })

  describe('#ensureTxidParam (PR 2)', () => {
    const txid = '52dd6c80fbdc93c79b2421fe3cb5e610f9ab41da629acc5fdf2943776445f6a9'

    it('should return true for a 64-character hex txid', async () => {
      ctx.params = { txid }

      const result = await uut.ensureTxidParam(ctx)

      assert.isTrue(result)
    })

    it('should return true for an UPPERCASE txid (the pin-service normalizes case)', async () => {
      ctx.params = { txid: txid.toUpperCase() }

      const result = await uut.ensureTxidParam(ctx)

      assert.isTrue(result)
    })

    it('should throw a 422 error for a missing txid', async () => {
      ctx.params = {}

      try {
        await uut.ensureTxidParam(ctx)
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 422)
        assert.include(err.message, 'txid must be a non-empty string.')
      }
    })

    it('should throw a 422 error for an empty txid', async () => {
      ctx.params = { txid: '' }

      try {
        await uut.ensureTxidParam(ctx)
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 422)
        assert.include(err.message, 'txid must be a non-empty string.')
      }
    })

    it('should throw a 422 error for a non-string txid', async () => {
      ctx.params = { txid: 12345 }

      try {
        await uut.ensureTxidParam(ctx)
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 422)
        assert.include(err.message, 'txid must be a non-empty string.')
      }
    })

    it('should throw a 422 error for a short txid', async () => {
      ctx.params = { txid: 'abc' }

      try {
        await uut.ensureTxidParam(ctx)
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 422)
        assert.include(err.message, 'txid must be a 64-character hex transaction ID.')
      }
    })

    it('should throw a 422 error for a non-hex txid of the right length', async () => {
      ctx.params = { txid: 'g'.repeat(64) }

      try {
        await uut.ensureTxidParam(ctx)
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 422)
        assert.include(err.message, 'txid must be a 64-character hex transaction ID.')
      }
    })

    it('should throw a 422 error for a txid containing whitespace', async () => {
      ctx.params = { txid: `${txid} ` }

      try {
        await uut.ensureTxidParam(ctx)
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 422)
        assert.include(err.message, 'txid must be a 64-character hex transaction ID.')
      }
    })

    it('should throw an error if no params are passed in', async () => {
      try {
        await uut.ensureTxidParam({})
        assert.fail('Unexpected result')
      } catch (err) {
        assert.include(err.message, 'ctx.params is required')
      }
    })
  })
})
