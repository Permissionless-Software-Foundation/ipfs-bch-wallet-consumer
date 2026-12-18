/*
  Unit tests for the REST API handler for the /ipfs endpoints.
*/

// Public npm libraries
import { assert } from 'chai'
import sinon from 'sinon'

// Local libraries
import IpfsApiController from '../../../../../src/controllers/rest-api/ipfs/controller.js'
import adapters from '../../../mocks/adapters/index.js'
import UseCasesMock from '../../../mocks/use-cases/index.js'

import { context as mockContext } from '../../../mocks/ctx-mock.js'
let uut
let sandbox
let ctx

describe('#IPFS REST API', () => {
  before(async () => {
  })

  beforeEach(() => {
    const useCases = new UseCasesMock()

    uut = new IpfsApiController({ adapters, useCases })

    sandbox = sinon.createSandbox()

    // Mock the context object.
    ctx = mockContext()
  })

  afterEach(() => sandbox.restore())

  describe('#constructor', () => {
    it('should throw an error if adapters are not passed in', () => {
      try {
        uut = new IpfsApiController()

        assert.fail('Unexpected code path')
      } catch (err) {
        assert.include(
          err.message,
          'Instance of Adapters library required when instantiating /ipfs REST Controller.'
        )
      }
    })

    it('should throw an error if useCases are not passed in', () => {
      try {
        uut = new IpfsApiController({ adapters })

        assert.fail('Unexpected code path')
      } catch (err) {
        assert.include(
          err.message,
          'Instance of Use Cases library required when instantiating /ipfs REST Controller.'
        )
      }
    })
  })

  describe('#GET /status', () => {
    it('should return 422 status on biz logic error', async () => {
      try {
        // Force an error
        sandbox.stub(uut.adapters.ipfs, 'getStatus').rejects(new Error('test error'))

        await uut.getStatus(ctx)

        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 422)
        assert.include(err.message, 'test error')
      }
    })

    it('should return 200 status on success', async () => {
      // Mock dependencies
      sandbox.stub(uut.adapters.ipfs, 'getStatus').resolves({ a: 'b' })

      await uut.getStatus(ctx)
      // console.log('ctx.body: ', ctx.body)

      assert.property(ctx.body, 'status')
      assert.equal(ctx.body.status.a, 'b')
    })
  })

  describe('#POST /peers', () => {
    it('should return 422 status on biz logic error', async () => {
      try {
        // Force an error
        sandbox.stub(uut.adapters.ipfs, 'getPeers').rejects(new Error('test error'))

        ctx.request.body = {
          showAll: true
        }

        await uut.getPeers(ctx)

        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 422)
        assert.include(err.message, 'test error')
      }
    })

    it('should return 200 status on success', async () => {
      // Mock dependencies
      sandbox.stub(uut.adapters.ipfs, 'getPeers').resolves({ a: 'b' })

      ctx.request.body = {
        showAll: true
      }

      await uut.getPeers(ctx)
      // console.log('ctx.body: ', ctx.body)

      assert.property(ctx.body, 'peers')
      assert.equal(ctx.body.peers.a, 'b')
    })
  })

  describe('#POST /relays', () => {
    it('should return 422 status on biz logic error', async () => {
      try {
        // Force an error
        sandbox.stub(uut.adapters.ipfs, 'getRelays').rejects(new Error('test error'))

        await uut.getRelays(ctx)

        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 422)
        assert.include(err.message, 'test error')
      }
    })

    it('should return 200 status on success', async () => {
      // Mock dependencies
      sandbox.stub(uut.adapters.ipfs, 'getRelays').resolves({ a: 'b' })

      await uut.getRelays(ctx)
      // console.log('ctx.body: ', ctx.body)

      assert.property(ctx.body, 'relays')
      assert.equal(ctx.body.relays.a, 'b')
    })
  })

  describe('#POST /connect', () => {
    it('should return 422 status on biz logic error', async () => {
      try {
        // Force an error
        sandbox.stub(uut.adapters.ipfs.ipfsCoordAdapter.ipfsCoord.adapters.ipfs, 'connectToPeer').rejects(new Error('test error'))

        ctx.request.body = {
          multiaddr: '/ip4/161.35.99.207/tcp/4001/p2p/12D3KooWDtj9cfj1SKuLbDNKvKRKSsGN8qivq9M8CYpLPDpcD5pu'
        }

        await uut.connect(ctx)

        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 422)
        assert.include(err.message, 'test error')
      }
    })

    it('should return 200 status on success', async () => {
      // Mock dependencies
      sandbox.stub(uut.adapters.ipfs.ipfsCoordAdapter.ipfsCoord.adapters.ipfs, 'connectToPeer').resolves({ success: true })

      ctx.request.body = {
        multiaddr: '/ip4/161.35.99.207/tcp/4001/p2p/12D3KooWDtj9cfj1SKuLbDNKvKRKSsGN8qivq9M8CYpLPDpcD5pu'
      }

      await uut.connect(ctx)
      // console.log('ctx.body: ', ctx.body)

      assert.property(ctx.body, 'success')
      assert.equal(ctx.body.success, true)
    })
  })

  describe('#handleError', () => {
    it('should still throw error if there is no message', () => {
      try {
        const err = {
          status: 404
        }

        uut.handleError(ctx, err)
      } catch (err) {
        assert.include(err.message, 'Not Found')
      }
    })

    it('should throw error with message', () => {
      try {
        const err = {
          status: 422,
          message: 'test error'
        }

        uut.handleError(ctx, err)
      } catch (err) {
        assert.include(err.message, 'test error')
      }
    })
  })

  describe('#getThisNode', () => {
    it('should return 422 status on biz logic error', async () => {
      try {
        // Force an error
        // sandbox.stub(uut.adapters.ipfs.ipfsCoordAdapter.ipfsCoord, 'thisNode').rejects(new Error('test error'))
        uut.adapters.ipfs.ipfsCoordAdapter = {}

        ctx.request.body = {}

        await uut.getThisNode(ctx)

        assert.fail('Unexpected result')
      } catch (err) {
        // console.log('err: ', err)
        assert.equal(err.status, 422)
        assert.include(err.message, 'Cannot read')
      }
    })

    it('should return 200 status on success', async () => {
      // Mock dependencies
      // sandbox.stub(uut.adapters.ipfs.ipfsCoordAdapter.ipfsCoord.adapters.ipfs, 'connectToPeer').resolves({ success: true })

      uut.adapters.ipfs.ipfsCoordAdapter = {
        ipfsCoord: {
          thisNode: {}
        }
      }

      ctx.request.body = {}

      await uut.getThisNode(ctx)

      assert.property(ctx.body, 'thisNode')
    })
  })
  describe('#viewFile', () => {
    it('should return 422 status on biz logic error', async () => {
      try {
        // Force an error
        ctx.params = {
          cid: 'bafybeib2rphswe7clvclverw7xi7nejkpkh4mdfcurdmcgw7wcup7za6wy'
        }
        sandbox.stub(uut.useCases.ipfs, 'downloadCid').throws(new Error('test error'))
        uut.adapters.ipfs.ipfsCoordAdapter = {}

        ctx.request.body = {}

        await uut.viewFile(ctx)

        assert.fail('Unexpected result')
      } catch (err) {
        // console.log('err: ', err)
        assert.equal(err.status, 422)
        assert.include(err.message, 'test error')
      }
    })

    it('should return 200 status on success', async () => {
      ctx.params = {
        cid: 'bafybeib2rphswe7clvclverw7xi7nejkpkh4mdfcurdmcgw7wcup7za6wy'
      }
      // Mock dependencies
      sandbox.stub(uut.useCases.ipfs, 'downloadCid').resolves({ success: true, readStream: 'readStream' })

      uut.adapters.ipfs.ipfsCoordAdapter = {
        ipfsCoord: {
          thisNode: {}
        }
      }

      ctx.request.body = {}

      await uut.viewFile(ctx)

      assert.exists(ctx.body)
    })
  })
  describe('#downloadFile', () => {
    it('should return 422 status on biz logic error', async () => {
      try {
        ctx.params = {
          cid: 'bafybeib2rphswe7clvclverw7xi7nejkpkh4mdfcurdmcgw7wcup7za6wy'
        }
        // Force an error
        sandbox.stub(uut.useCases.ipfs, 'downloadCid').throws(new Error('test error'))
        uut.adapters.ipfs.ipfsCoordAdapter = {}

        ctx.request.body = {}

        await uut.downloadFile(ctx)

        assert.fail('Unexpected result')
      } catch (err) {
        // console.log('err: ', err)
        assert.equal(err.status, 422)
        assert.include(err.message, 'test error')
      }
    })

    it('should return 200 status on success', async () => {
      ctx.params = {
        cid: 'bafybeib2rphswe7clvclverw7xi7nejkpkh4mdfcurdmcgw7wcup7za6wy'
      }
      // Mock dependencies
      sandbox.stub(uut.useCases.ipfs, 'downloadCid').resolves({ success: true, readStream: 'readStream' })

      uut.adapters.ipfs.ipfsCoordAdapter = {
        ipfsCoord: {
          thisNode: {}
        }
      }

      ctx.request.body = {}

      await uut.downloadFile(ctx)

      assert.exists(ctx.body)
    })
  })
  describe('#getService', () => {
    it('should return 422 status on biz logic error', async () => {
      try {
        // Force an error
        uut.adapters.ipfs.ipfsCoordAdapter = {}

        ctx.request.body = {}

        await uut.getService(ctx)

        assert.fail('Unexpected result')
      } catch (err) {
        // console.log('err: ', err)
        assert.equal(err.status, 422)
        assert.include(err.message, 'Cannot read properties of undefined')
      }
    })

    it('should return 200 status on success', async () => {
      // Mock dependencies

      uut.adapters.ipfs.ipfsCoordAdapter = {
        state: {
          selectedIpfsFileProvider: 'provider'
        }
      }

      ctx.request.body = {}

      await uut.getService(ctx)

      assert.isTrue(ctx.body.success)
    })
  })
  describe('#getFileInfo', () => {
    it('should return 422 status on biz logic error', async () => {
      try {
        ctx.params = {
          cid: 'bafybeib2rphswe7clvclverw7xi7nejkpkh4mdfcurdmcgw7wcup7za6wy'
        }
        sandbox.stub(uut.adapters.ipfsFiles, 'getFileMetadata').throws(new Error('test error'))

        ctx.request.body = {}

        await uut.getFileInfo(ctx)

        assert.fail('Unexpected result')
      } catch (err) {
        // console.log('err: ', err)
        assert.equal(err.status, 422)
        assert.include(err.message, 'test error')
      }
    })

    it('should return 200 status on success', async () => {
      ctx.params = {
        cid: 'bafybeib2rphswe7clvclverw7xi7nejkpkh4mdfcurdmcgw7wcup7za6wy'
      }
      // Mock dependencies
      sandbox.stub(uut.adapters.ipfsFiles, 'getFileMetadata').resolves({ success: true, filename: 'filename' })

      ctx.request.body = {}

      await uut.getFileInfo(ctx)

      assert.isTrue(ctx.body.success)
    })
  })

  describe('#getPins', () => {
    it('should return 422 status on biz logic error', async () => {
      try {
        sandbox.stub(uut.adapters.ipfsFiles, 'getPins').throws(new Error('test error'))

        ctx.request.body = {}
        ctx.params = { page: 1 }

        await uut.getPins(ctx)

        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 422)
        assert.include(err.message, 'test error')
      }
    })

    it('should return 200 status on success', async () => {
      // Mock dependencies
      sandbox.stub(uut.adapters.ipfsFiles, 'getPins').resolves({ success: true })

      ctx.request.body = {}
      ctx.params = { page: 1 }

      await uut.getPins(ctx)

      assert.isTrue(ctx.body.success)
    })
  })

  describe('#cid2json', () => {
    it('should return 422 status on biz logic error', async () => {
      try {
        ctx.params = {
          cid: 'bafybeib2rphswe7clvclverw7xi7nejkpkh4mdfcurdmcgw7wcup7za6wy'
        }
        sandbox.stub(uut.useCases.ipfs, 'cid2json').throws(new Error('test error'))

        ctx.request.body = {}

        await uut.cid2json(ctx)

        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 422)
        assert.include(err.message, 'test error')
      }
    })

    it('should return 200 status on success', async () => {
      ctx.params = {
        cid: 'bafybeib2rphswe7clvclverw7xi7nejkpkh4mdfcurdmcgw7wcup7za6wy'
      }
      // Mock dependencies
      sandbox.stub(uut.useCases.ipfs, 'cid2json').resolves({ success: true })

      ctx.request.body = {}

      await uut.cid2json(ctx)

      assert.isTrue(ctx.body.success)
    })
  })
  describe('#pinClaim', () => {
    const validBody = () => ({
      proofOfBurnTxid: 'be4b63156c93f58ed311d403d9f756deda9abbc81d0fef8fbe5d769538b4261c',
      cid: 'bafybeied3zdwdiro7fqytyha2yfband4lwcrtozmf6shynylt3kexh26dq',
      claimTxid: 'c71e2f2cdf8658d90c61ac6183b8ffeeb359779807b317386044705d8352f0f2',
      filename: 'mutable-67ccefcca67097473e78ca10.json',
      address: 'bitcoincash:qqs2wrahl6azn9qdyrmp9ygeejqvzr8ruv7e9m30fr'
    })

    it('should return 422 status on biz logic error', async () => {
      try {
        sandbox.stub(uut.useCases.ipfs, 'pinClaim').throws(new Error('test error'))

        ctx.request.body = validBody()

        await uut.pinClaim(ctx)

        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 422)
        assert.include(err.message, 'test error')
      }
    })

    it('should return 200 status on success', async () => {
      // Mock dependencies
      sandbox.stub(uut.useCases.ipfs, 'pinClaim').resolves({
        success: true,
        message: 'Pinned new file'
      })

      ctx.request.body = validBody()

      await uut.pinClaim(ctx)

      assert.equal(ctx.status, 200)
      assert.isTrue(ctx.body.success)
      assert.equal(ctx.body.message, 'Pinned new file')
    })

    it('should pass the pin-service details through to the caller', async () => {
      sandbox.stub(uut.useCases.ipfs, 'pinClaim').resolves({
        success: true,
        message: 'Pinned new file',
        details: 'Pinned new file with CID: test'
      })

      ctx.request.body = validBody()

      await uut.pinClaim(ctx)

      assert.equal(ctx.status, 200)
      assert.equal(ctx.body.details, 'Pinned new file with CID: test')
    })

    it('should translate F2/F4/F6/F8 rejections to HTTP 422', async () => {
      const stub = sandbox.stub(uut.useCases.ipfs, 'pinClaim').resolves({ success: true })

      for (const code of ['F2', 'F4', 'F6', 'F8']) {
        stub.resolves({
          success: false,
          status: 422,
          message: 'Payment rejected',
          details: `${code}: Payment validation failed.`
        })

        ctx.request.body = validBody()

        await uut.pinClaim(ctx)

        assert.equal(ctx.status, 422)
        assert.isFalse(ctx.body.success)
        assert.equal(ctx.body.message, 'Payment rejected')
        assert.include(ctx.body.details, `${code}:`)
      }
    })

    it('should translate an F7 rejection to HTTP 503', async () => {
      sandbox.stub(uut.useCases.ipfs, 'pinClaim').resolves({
        success: false,
        status: 422,
        message: 'Misconfigured',
        details: 'F7: PAYOUT_ADDRESS is not configured.'
      })

      ctx.request.body = validBody()

      await uut.pinClaim(ctx)

      assert.equal(ctx.status, 503)
      assert.isFalse(ctx.body.success)
      assert.include(ctx.body.details, 'F7:')
    })

    it('should preserve a pin-service non-2xx status when no F-code is present', async () => {
      sandbox.stub(uut.useCases.ipfs, 'pinClaim').resolves({
        success: false,
        status: 500,
        message: 'Internal pin-service error'
      })

      ctx.request.body = validBody()

      await uut.pinClaim(ctx)

      assert.equal(ctx.status, 500)
      assert.isFalse(ctx.body.success)
    })

    it('should reject a rejection message even if success is true', async () => {
      sandbox.stub(uut.useCases.ipfs, 'pinClaim').resolves({
        success: true,
        status: 200,
        message: 'F2/F6: Payment TX has no output paying the payout address.'
      })

      ctx.request.body = validBody()

      await uut.pinClaim(ctx)

      assert.equal(ctx.status, 422)
      assert.isFalse(ctx.body.success)
    })

    it('should reject a missing proofOfBurnTxid before relaying (C-3)', async () => {
      const useCaseStub = sandbox.stub(uut.useCases.ipfs, 'pinClaim').resolves({ success: true })

      const body = validBody()
      delete body.proofOfBurnTxid
      ctx.request.body = body

      try {
        await uut.pinClaim(ctx)
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 422)
        assert.include(err.message, 'paymentTxid')
        assert.include(err.message, 'proofOfBurnTxid')
        assert.isFalse(useCaseStub.called)
      }
    })

    it('should reject a non-64-hex proofOfBurnTxid before relaying (C-3)', async () => {
      const useCaseStub = sandbox.stub(uut.useCases.ipfs, 'pinClaim').resolves({ success: true })

      ctx.request.body = {
        ...validBody(),
        proofOfBurnTxid: 'not-a-valid-txid'
      }

      try {
        await uut.pinClaim(ctx)
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 422)
        assert.include(err.message, 'paymentTxid')
        assert.include(err.message, 'proofOfBurnTxid')
        assert.isFalse(useCaseStub.called)
      }
    })

    it('should accept canonical paymentTxid and pass it normalized to the use case', async () => {
      const paymentTxid = 'be4b63156c93f58ed311d403d9f756deda9abbc81d0fef8fbe5d769538b4261c'
      const useCaseStub = sandbox.stub(uut.useCases.ipfs, 'pinClaim').resolves({
        success: true,
        message: 'Pinned new file'
      })

      const body = validBody()
      delete body.proofOfBurnTxid
      body.paymentTxid = paymentTxid
      ctx.request.body = body

      await uut.pinClaim(ctx)

      assert.equal(ctx.status, 200)
      assert.isTrue(useCaseStub.calledOnce)
      assert.equal(useCaseStub.firstCall.args[0].paymentTxid, paymentTxid)
    })

    it('should normalize legacy proofOfBurnTxid to paymentTxid for the use case', async () => {
      const paymentTxid = validBody().proofOfBurnTxid
      const useCaseStub = sandbox.stub(uut.useCases.ipfs, 'pinClaim').resolves({
        success: true,
        message: 'Pinned new file'
      })

      ctx.request.body = validBody()

      await uut.pinClaim(ctx)

      assert.equal(ctx.status, 200)
      assert.isTrue(useCaseStub.calledOnce)
      assert.equal(useCaseStub.firstCall.args[0].paymentTxid, paymentTxid)
    })

    it('should surface a 422 when neither paymentTxid nor proofOfBurnTxid is provided', async () => {
      const useCaseStub = sandbox.stub(uut.useCases.ipfs, 'pinClaim').resolves({ success: true })

      const body = validBody()
      delete body.proofOfBurnTxid
      ctx.request.body = body

      try {
        await uut.pinClaim(ctx)
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 422)
        assert.include(err.message, 'paymentTxid')
        assert.include(err.message, 'proofOfBurnTxid')
        assert.isFalse(useCaseStub.called)
      }
    })

    it('should expose paymentTxid alongside proofOfBurnTxid when the service echoes it', async () => {
      const paymentTxid = validBody().proofOfBurnTxid
      sandbox.stub(uut.useCases.ipfs, 'pinClaim').resolves({
        success: true,
        message: 'Pinned new file',
        proofOfBurnTxid: paymentTxid
      })

      ctx.request.body = validBody()

      await uut.pinClaim(ctx)

      assert.equal(ctx.status, 200)
      assert.equal(ctx.body.proofOfBurnTxid, paymentTxid)
      assert.equal(ctx.body.paymentTxid, paymentTxid)
    })

    it('should reject a non-object body before relaying (C-6)', async () => {
      const useCaseStub = sandbox.stub(uut.useCases.ipfs, 'pinClaim').resolves({ success: true })

      ctx.request.body = 'not-an-object'

      try {
        await uut.pinClaim(ctx)
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 422)
        assert.include(err.message, 'Request body must be a JSON object')
        assert.isFalse(useCaseStub.called)
      }
    })

    it('should reject a missing required field before relaying (C-6)', async () => {
      const useCaseStub = sandbox.stub(uut.useCases.ipfs, 'pinClaim').resolves({ success: true })

      const body = validBody()
      delete body.cid
      ctx.request.body = body

      try {
        await uut.pinClaim(ctx)
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 422)
        assert.include(err.message, 'cid must be a non-empty string')
        assert.isFalse(useCaseStub.called)
      }
    })
  })

  describe('#getPaymentAddress (C-5)', () => {
    it('should return the provider quote untouched', async () => {
      const quote = {
        address: 'bitcoincash:qrhmpdplkmr2lwf8ekusaxzqntx7c9hp9utzcvkjcr',
        satsPerMb: 2000
      }
      sandbox.stub(uut.useCases.ipfs, 'getPaymentAddress').resolves(quote)

      await uut.getPaymentAddress(ctx)

      assert.equal(ctx.status, 200)
      assert.deepEqual(ctx.body, quote)
    })

    it('should pass registry epoch fields through', async () => {
      const quote = {
        address: 'bitcoincash:qrhmpdplkmr2lwf8ekusaxzqntx7c9hp9utzcvkjcr',
        satsPerMb: 2000,
        validFromHeight: 812345,
        registryTxid: 'be4b63156c93f58ed311d403d9f756deda9abbc81d0fef8fbe5d769538b4261c'
      }
      sandbox.stub(uut.useCases.ipfs, 'getPaymentAddress').resolves(quote)

      await uut.getPaymentAddress(ctx)

      assert.deepEqual(ctx.body, quote)
    })

    it('should return 503 when no provider is selected yet', async () => {
      const err = new Error('No IPFS File Pin Service provider available yet.')
      err.status = 503
      sandbox.stub(uut.useCases.ipfs, 'getPaymentAddress').rejects(err)

      try {
        await uut.getPaymentAddress(ctx)
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 503)
        assert.include(err.message, 'No IPFS File Pin Service provider available yet.')
      }
    })

    it('should return 422 on an unspecified biz logic error', async () => {
      sandbox.stub(uut.useCases.ipfs, 'getPaymentAddress').rejects(new Error('test error'))

      try {
        await uut.getPaymentAddress(ctx)
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 422)
        assert.include(err.message, 'test error')
      }
    })
  })

  describe('#getProviders (C-9)', () => {
    // Build a fake ipfs-coord adapter. The shared mock adapter is mutated by
    // earlier tests in this file, so use a local stand-in instead.
    const makeAdapter = (overrides = {}) => ({
      config: { preferredIpfsFileProvider: '' },
      state: { selectedIpfsFileProvider: '' },
      getIpfsFileProviders: sinon.stub().returns([]),
      isIpfsFileProviderFrozen: sinon.stub().returns(false),
      selectIpfsFileProvider: sinon.stub().resolves(true),
      ...overrides
    })

    it('should return discovered providers, selected and freeze state', async () => {
      const providers = [
        {
          provider: 'QmProvider1',
          name: 'pin-service-1',
          protocol: 'ipfs-file-pin-service',
          version: '1.0.0',
          connectionAddr: '/ip4/127.0.0.1/tcp/5020',
          peerData: { from: 'QmProvider1' }
        }
      ]
      sandbox.stub(uut.adapters.ipfs, 'ipfsCoordAdapter').value(makeAdapter({
        state: { selectedIpfsFileProvider: 'QmProvider1' },
        getIpfsFileProviders: sinon.stub().returns(providers)
      }))

      await uut.getProviders(ctx)

      assert.equal(ctx.status, 200)
      assert.deepEqual(ctx.body, {
        providers,
        selected: 'QmProvider1',
        frozen: false,
        envPreferred: null
      })
    })

    it('should report the env-pinned provider and frozen state', async () => {
      sandbox.stub(uut.adapters.ipfs, 'ipfsCoordAdapter').value(makeAdapter({
        config: { preferredIpfsFileProvider: 'QmEnvPreferred' },
        isIpfsFileProviderFrozen: sinon.stub().returns(true)
      }))

      await uut.getProviders(ctx)

      assert.equal(ctx.status, 200)
      assert.deepEqual(ctx.body, {
        providers: [],
        selected: null,
        frozen: true,
        envPreferred: 'QmEnvPreferred'
      })
    })

    it('should return 422 status on arbitrary error', async () => {
      sandbox.stub(uut.adapters.ipfs, 'ipfsCoordAdapter').value(makeAdapter({
        getIpfsFileProviders: sinon.stub().throws(new Error('test error'))
      }))

      try {
        await uut.getProviders(ctx)

        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 422)
        assert.include(err.message, 'test error')
      }
    })
  })

  describe('#postProvider (C-9)', () => {
    const ADMIN_TOKEN = 'test-provider-admin-token'

    const makeAdapter = (overrides = {}) => ({
      config: { preferredIpfsFileProvider: '' },
      state: { selectedIpfsFileProvider: '' },
      getIpfsFileProviders: sinon.stub().returns([]),
      isIpfsFileProviderFrozen: sinon.stub().returns(false),
      selectIpfsFileProvider: sinon.stub().resolves(true),
      ...overrides
    })

    // The runtime switch is latched shut unless a token is configured.
    // Enable it with a known token for the "unlocked" tests below.
    beforeEach(() => {
      uut.config = { ...uut.config, ipfsProviderAdminToken: ADMIN_TOKEN }
      ctx.request.header['x-provider-admin-token'] = ADMIN_TOKEN
    })

    it('should be disabled by default when IPFS_PROVIDER_ADMIN_TOKEN is unset (403)', async () => {
      // Simulate a public/shared consumer with no admin token configured.
      uut.config = { ...uut.config, ipfsProviderAdminToken: '' }

      const adapter = makeAdapter()
      sandbox.stub(uut.adapters.ipfs, 'ipfsCoordAdapter').value(adapter)
      ctx.request.body = { provider: 'QmProvider1' }

      try {
        await uut.postProvider(ctx)

        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 403)
        assert.include(err.message, 'provider switching disabled')
        assert.include(err.message, 'IPFS_PROVIDER_ADMIN_TOKEN')

        // No state change on failure.
        assert.isFalse(adapter.selectIpfsFileProvider.called)
        assert.equal(adapter.state.selectedIpfsFileProvider, '')
      }
    })

    it('should stay disabled when the token is only whitespace (403)', async () => {
      uut.config = { ...uut.config, ipfsProviderAdminToken: '   ' }

      const adapter = makeAdapter()
      sandbox.stub(uut.adapters.ipfs, 'ipfsCoordAdapter').value(adapter)
      ctx.request.body = { provider: 'QmProvider1' }

      try {
        await uut.postProvider(ctx)

        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 403)
        assert.include(err.message, 'provider switching disabled')
        assert.isFalse(adapter.selectIpfsFileProvider.called)
      }
    })

    it('should accept the token in the x-provider-admin-token header', async () => {
      const selectStub = sinon.stub().resolves(true)
      sandbox.stub(uut.adapters.ipfs, 'ipfsCoordAdapter').value(makeAdapter({
        selectIpfsFileProvider: selectStub
      }))
      ctx.request.body = { provider: 'QmProvider1' }

      await uut.postProvider(ctx)

      assert.equal(ctx.status, 200)
      assert.deepEqual(ctx.body, { success: true })
      assert.isTrue(selectStub.calledOnceWith('QmProvider1'))
    })

    it('should accept the token as an Authorization Bearer header', async () => {
      delete ctx.request.header['x-provider-admin-token']
      ctx.request.header.authorization = `Bearer ${ADMIN_TOKEN}`

      const selectStub = sinon.stub().resolves(true)
      sandbox.stub(uut.adapters.ipfs, 'ipfsCoordAdapter').value(makeAdapter({
        selectIpfsFileProvider: selectStub
      }))
      ctx.request.body = { provider: 'QmProvider1' }

      await uut.postProvider(ctx)

      assert.equal(ctx.status, 200)
      assert.deepEqual(ctx.body, { success: true })
      assert.isTrue(selectStub.calledOnceWith('QmProvider1'))
    })

    it('should return 401 when no token is presented', async () => {
      delete ctx.request.header['x-provider-admin-token']

      const adapter = makeAdapter()
      sandbox.stub(uut.adapters.ipfs, 'ipfsCoordAdapter').value(adapter)
      ctx.request.body = { provider: 'QmProvider1' }

      try {
        await uut.postProvider(ctx)

        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 401)
        assert.include(err.message, 'invalid or missing provider admin token')

        // No state change on failure.
        assert.isFalse(adapter.selectIpfsFileProvider.called)
        assert.equal(adapter.state.selectedIpfsFileProvider, '')
      }
    })

    it('should return 401 when the token is wrong', async () => {
      ctx.request.header['x-provider-admin-token'] = 'wrong-token'

      const adapter = makeAdapter()
      sandbox.stub(uut.adapters.ipfs, 'ipfsCoordAdapter').value(adapter)
      ctx.request.body = { provider: 'QmProvider1' }

      try {
        await uut.postProvider(ctx)

        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 401)

        // Same message as a missing token: no validity oracle.
        assert.include(err.message, 'invalid or missing provider admin token')

        // No state change on failure.
        assert.isFalse(adapter.selectIpfsFileProvider.called)
        assert.equal(adapter.state.selectedIpfsFileProvider, '')
      }
    })

    it('should return 401 when the Bearer token is wrong', async () => {
      delete ctx.request.header['x-provider-admin-token']
      ctx.request.header.authorization = 'Bearer wrong-token'

      const adapter = makeAdapter()
      sandbox.stub(uut.adapters.ipfs, 'ipfsCoordAdapter').value(adapter)
      ctx.request.body = { provider: 'QmProvider1' }

      try {
        await uut.postProvider(ctx)

        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 401)
        assert.isFalse(adapter.selectIpfsFileProvider.called)
      }
    })

    it('should refuse to switch when the selection is frozen by env', async () => {
      const selectStub = sinon.stub().resolves(true)
      sandbox.stub(uut.adapters.ipfs, 'ipfsCoordAdapter').value(makeAdapter({
        isIpfsFileProviderFrozen: sinon.stub().returns(true),
        selectIpfsFileProvider: selectStub
      }))
      ctx.request.body = { provider: 'QmProvider1' }

      try {
        await uut.postProvider(ctx)

        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 422)
        assert.include(err.message, 'Refusing to switch file-pin providers')
        assert.isFalse(selectStub.called)
      }
    })

    it('should select the provider at runtime', async () => {
      const selectStub = sinon.stub().resolves(true)
      sandbox.stub(uut.adapters.ipfs, 'ipfsCoordAdapter').value(makeAdapter({
        selectIpfsFileProvider: selectStub
      }))
      ctx.request.body = { provider: 'QmProvider1' }

      await uut.postProvider(ctx)

      assert.equal(ctx.status, 200)
      assert.deepEqual(ctx.body, { success: true })
      assert.isTrue(selectStub.calledOnceWith('QmProvider1'))
    })

    it('should return 422 when the provider is unknown', async () => {
      sandbox.stub(uut.adapters.ipfs, 'ipfsCoordAdapter').value(makeAdapter({
        selectIpfsFileProvider: sinon.stub().rejects(
          new Error('Provider QmUnknown is not a known ipfs-file-pin-service provider.')
        )
      }))
      ctx.request.body = { provider: 'QmUnknown' }

      try {
        await uut.postProvider(ctx)

        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 422)
        assert.include(err.message, 'is not a known ipfs-file-pin-service provider')
      }
    })

    it('should return 422 when the body is missing', async () => {
      const selectStub = sinon.stub().rejects(
        new Error('providerId must be a non-empty string!')
      )
      sandbox.stub(uut.adapters.ipfs, 'ipfsCoordAdapter').value(makeAdapter({
        selectIpfsFileProvider: selectStub
      }))
      ctx.request.body = undefined

      try {
        await uut.postProvider(ctx)

        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 422)
        assert.include(err.message, 'providerId must be a non-empty string!')
        assert.isTrue(selectStub.calledOnceWith(undefined))
      }
    })
  })

  describe('#getPinStatus (C-5)', () => {
    const pinStatus = {
      proofOfBurnTxid: 'be4b63156c93f58ed311d403d9f756deda9abbc81d0fef8fbe5d769538b4261c',
      cid: 'bafybeied3zdwdiro7fqytyha2yfband4lwcrtozmf6shynylt3kexh26dq',
      filename: 'mutable-67ccefcca67097473e78ca10.json',
      claimTxid: 'c71e2f2cdf8658d90c61ac6183b8ffeeb359779807b317386044705d8352f0f2',
      validClaim: true,
      dataPinned: true,
      fileSize: 12345,
      payoutAddress: 'bitcoincash:qrhmpdplkmr2lwf8ekusaxzqntx7c9hp9utzcvkjcr',
      satsPaid: 546
    }

    it('should return the provider pin-status record untouched', async () => {
      sandbox.stub(uut.useCases.ipfs, 'getPinStatus').resolves(pinStatus)
      ctx.params = { cid: pinStatus.cid }

      await uut.getPinStatus(ctx)

      assert.equal(ctx.status, 200)
      assert.deepEqual(ctx.body, pinStatus)
      assert.equal(ctx.body.proofOfBurnTxid, pinStatus.proofOfBurnTxid)
      assert.isTrue(ctx.body.dataPinned)
    })

    it('should return 404 when the provider holds no record for the CID', async () => {
      const err = new Error(`No pin status found for CID ${pinStatus.cid}.`)
      err.status = 404
      sandbox.stub(uut.useCases.ipfs, 'getPinStatus').rejects(err)
      ctx.params = { cid: pinStatus.cid }

      try {
        await uut.getPinStatus(ctx)
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 404)
        assert.include(err.message, 'No pin status found')
      }
    })

    it('should return 422 status on biz logic error', async () => {
      sandbox.stub(uut.useCases.ipfs, 'getPinStatus').rejects(new Error('test error'))
      ctx.params = { cid: pinStatus.cid }

      try {
        await uut.getPinStatus(ctx)
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 422)
        assert.include(err.message, 'test error')
      }
    })
  })

  describe('#getPinByPayment (PR 2)', () => {
    const txid = '52dd6c80fbdc93c79b2421fe3cb5e610f9ab41da629acc5fdf2943776445f6a9'
    const paymentRecord = {
      schemaVersion: 1,
      success: true,
      paymentTxid: txid,
      proofOfBurnTxid: txid,
      cid: 'bafkreigdjrcalphehng2fu7wa3ko3z6hzxn3guij3pficgwjjmi74sci44',
      filename: 'c8-paid-trial.txt',
      claimTxid: 'f7883287aac6eb6e4158b5ccd5032b1c3a94eff2a877d4a7ba1429f595f94bad',
      pinStatus: 'pinned',
      validClaim: true,
      dataPinned: true,
      pinned: true,
      satsPaid: 546,
      paid: 546,
      endpoint: 'getPinByPayment',
      status: 200,
      message: 'pin claim backed by this payment txid'
    }

    it('should return the provider payment-keyed document untouched', async () => {
      sandbox.stub(uut.useCases.ipfs, 'getPinByPayment').resolves(paymentRecord)
      ctx.params = { txid }

      await uut.getPinByPayment(ctx)

      assert.equal(ctx.status, 200)
      assert.deepEqual(ctx.body, paymentRecord)
      assert.equal(ctx.body.paymentTxid, txid)
      assert.equal(ctx.body.pinStatus, 'pinned')
    })

    it('should return a JSON 404 envelope when the provider holds no record for the payment txid', async () => {
      const err = new Error(`No pin claim found for payment txid ${txid}.`)
      err.status = 404
      sandbox.stub(uut.useCases.ipfs, 'getPinByPayment').rejects(err)
      ctx.params = { txid }

      await uut.getPinByPayment(ctx)

      assert.equal(ctx.status, 404)
      assert.deepEqual(ctx.body, {
        success: false,
        status: 404,
        message: `No pin claim found for payment txid ${txid}.`
      })
    })

    it('should return a JSON 502 envelope when the provider returns no document', async () => {
      const err = new Error('did not return a pin-by-payment document')
      err.status = 502
      sandbox.stub(uut.useCases.ipfs, 'getPinByPayment').rejects(err)
      ctx.params = { txid }

      await uut.getPinByPayment(ctx)

      assert.equal(ctx.status, 502)
      assert.deepEqual(ctx.body, {
        success: false,
        status: 502,
        message: 'did not return a pin-by-payment document'
      })
    })

    it('should return a JSON 503 envelope when no provider is selected yet', async () => {
      const err = new Error('No IPFS File Pin Service provider available yet. Try again in a few seconds.')
      err.status = 503
      sandbox.stub(uut.useCases.ipfs, 'getPinByPayment').rejects(err)
      ctx.params = { txid }

      await uut.getPinByPayment(ctx)

      assert.equal(ctx.status, 503)
      assert.deepEqual(ctx.body, {
        success: false,
        status: 503,
        message: 'No IPFS File Pin Service provider available yet. Try again in a few seconds.'
      })
    })

    it('should return a JSON 422 envelope when the txid is missing', async () => {
      const err = new Error('txid is undefined')
      err.status = 422
      sandbox.stub(uut.useCases.ipfs, 'getPinByPayment').rejects(err)
      ctx.params = { txid }

      await uut.getPinByPayment(ctx)

      assert.equal(ctx.status, 422)
      assert.deepEqual(ctx.body, {
        success: false,
        status: 422,
        message: 'txid is undefined'
      })
    })

    it('should return a JSON 422 envelope on biz logic error without a status', async () => {
      sandbox.stub(uut.useCases.ipfs, 'getPinByPayment').rejects(new Error('test error'))
      ctx.params = { txid }

      await uut.getPinByPayment(ctx)

      assert.equal(ctx.status, 422)
      assert.deepEqual(ctx.body, {
        success: false,
        status: 422,
        message: 'test error'
      })
    })

    it('should fall back to a default message when the error carries none', async () => {
      const err = new Error('')
      err.status = 502
      sandbox.stub(uut.useCases.ipfs, 'getPinByPayment').rejects(err)
      ctx.params = { txid }

      await uut.getPinByPayment(ctx)

      assert.equal(ctx.status, 502)
      assert.deepEqual(ctx.body, {
        success: false,
        status: 502,
        message: 'The ipfs-file-pin-service returned an error.'
      })
    })
  })
})
