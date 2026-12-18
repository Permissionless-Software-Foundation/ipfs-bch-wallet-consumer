/*
  Unit tests for the ipfs-use-cases.js file.
*/

// Public npm libraries
import { assert } from 'chai'

import sinon from 'sinon'

// Local support libraries
// const testUtils = require('../../utils/test-utils')

// Unit under test (uut)
import UseCases from '../../../src/use-cases/ipfs-use-cases.js'

import adapters from '../mocks/adapters/index.js'
describe('#ipfs-use-cases', () => {
  let uut
  let sandbox

  before(async () => {
    // Delete all previous users in the database.
    // await testUtils.deleteAllUsers()
  })

  beforeEach(() => {
    sandbox = sinon.createSandbox()

    uut = new UseCases({ adapters })
    uut.adapters.ipfs.ipfsCoordAdapter = {
      state: {
        selectedIpfsFileProvider: 'provider'
      }
    }
  })

  afterEach(() => sandbox.restore())

  describe('#constructor', () => {
    it('should throw an error if adapters are not passed in', () => {
      try {
        uut = new UseCases()

        assert.fail('Unexpected code path')

        // This is here to prevent the linter from complaining.
        assert.isOk(uut)
      } catch (err) {
        assert.include(
          err.message,
          'Instance of adapters must be passed in when instantiating IPFS Use Cases library.'
        )
      }
    })
  })

  describe('#downloadCid', () => {
    it('should download a file from IPFS', async () => {
      sandbox.stub(uut, 'getCidMetadata').resolves('file.txt')

      const result = await uut.downloadCid({ cid: 'bafybeib2rphswe7clvclverw7xi7nejkpkh4mdfcurdmcgw7wcup7za6wy' })

      assert.property(result, 'filename')
      assert.property(result, 'readStream')
    })
    it('should handle directory-based CIDs', async () => {
      sandbox.stub(uut, 'getCidMetadata').resolves('file.txt')
      sandbox.stub(uut.adapters.ipfs.ipfs.fs, 'ls').callsFake(async function * () {
        yield { path: 'dir1/test.txt', cid: 'QmS4ghgMgfFvqPjB4WKXHaN15ZyT4K4JYZxY5X5x5x5x5' }
      })
      const result = await uut.downloadCid({ cid: 'bafybeib2rphswe7clvclverw7xi7nejkpkh4mdfcurdmcgw7wcup7za6wy' })

      assert.property(result, 'filename')
      assert.property(result, 'readStream')
    })
    it('should throw an error if cid is not provided ', async () => {
      try {
        await uut.downloadCid({})
      } catch (error) {
        assert.include(error.message, 'CID is undefined')
      }
    })
  })
  describe('#getPsffppSatsPerMb', () => {
    it('should return the configured BCH pin price', async () => {
      uut.config = { satsPerMb: 5084 }

      const result = await uut.getPsffppSatsPerMb()

      assert.equal(result, 5084)
      assert.equal(uut.currentSatsPerMb, 5084)
      assert.isNumber(uut.lastPriceUpdate)
    })
    it('should serve the cached price within the six-hour window', async () => {
      uut.config = { satsPerMb: 5084 }
      await uut.getPsffppSatsPerMb()

      // A change to the rate is not picked up until the cache expires.
      uut.config.satsPerMb = 9999
      const result = await uut.getPsffppSatsPerMb()

      assert.equal(result, 5084)
    })
    it('should refresh the price after six hours', async () => {
      uut.config = { satsPerMb: 5084 }
      await uut.getPsffppSatsPerMb()

      const tenHoursAgo = new Date()
      tenHoursAgo.setHours(tenHoursAgo.getHours() - 10)
      uut.lastPriceUpdate = tenHoursAgo.getTime()
      uut.config.satsPerMb = 9999

      const result = await uut.getPsffppSatsPerMb()

      assert.equal(result, 9999)
      assert.equal(uut.currentSatsPerMb, 9999)
    })
    it('should fail closed if the configured price is missing', async () => {
      try {
        uut.config = {}

        await uut.getPsffppSatsPerMb()

        assert.fail('Unexpected code path')
      } catch (error) {
        assert.include(error.message, 'SATS_PER_MB')
        assert.equal(error.status, 500)
      }
    })
    it('should fail closed if the configured price is not a positive number', async () => {
      try {
        uut.config = { satsPerMb: 0 }

        await uut.getPsffppSatsPerMb()

        assert.fail('Unexpected code path')
      } catch (error) {
        assert.include(error.message, 'SATS_PER_MB')
      }
    })
  })
  describe('#getCidMetadata', () => {
    it('should get cid metadata', async () => {
      sandbox.stub(uut.adapters.ipfsFiles, 'getFileMetadata').resolves({ success: true, fileMetadata: { dataPinned: true, filename: 'test.json' } })
      const result = await uut.getCidMetadata({ cid: 'bafybeib2rphswe7clvclverw7xi7nejkpkh4mdfcurdmcgw7wcup7za6wy' })
      assert.isString(result)
      assert.equal(result, 'test.json')
    })

    it('should handle error ', async () => {
      try {
        sandbox.stub(uut.adapters.ipfsFiles, 'getFileMetadata').throws(new Error('test error'))
        await uut.getCidMetadata({ cid: 'bafybeib2rphswe7clvclverw7xi7nejkpkh4mdfcurdmcgw7wcup7za6wy' })
      } catch (error) {
        assert.include(error.message, 'test error')
      }
    })

    it('should handle non-success response from getFileMetadata', async () => {
      try {
        sandbox.stub(uut.adapters.ipfsFiles, 'getFileMetadata').resolves({ success: false, message: 'test error' })
        await uut.getCidMetadata({ cid: 'bafybeib2rphswe7clvclverw7xi7nejkpkh4mdfcurdmcgw7wcup7za6wy' })
      } catch (error) {
        assert.include(error.message, 'test error')
      }
    })
  })
  describe('#cid2json', () => {
    it('should get cid2json', async () => {
      uut.adapters.ipfs.ipfsCoordAdapter = {
        state: {
          selectedIpfsFileProvider: 'provider'
        }
      }
      sandbox.stub(uut.adapters.ipfsFiles, 'getFileMetadata').resolves({ fileMetadata: { dataPinned: true, filename: 'test.json' } })
      sandbox.stub(uut.adapters.ipfs.ipfs.fs, 'ls').callsFake(function * () {
        yield { name: 'test.json' }
      })
      sandbox.stub(JSON, 'parse').returns(true)
      const result = await uut.cid2json({ cid: 'bafybeib2rphswe7clvclverw7xi7nejkpkh4mdfcurdmcgw7wcup7za6wy' })
      assert.isObject(result)
      assert.property(result, 'success')
      assert.property(result, 'json')
    })

    it('should throw error if selectedIpfsFileProvider is not defined', async () => {
      try {
        uut.adapters.ipfs.ipfsCoordAdapter = {
          state: {
            selectedIpfsFileProvider: null
          }
        }
        await uut.cid2json({ cid: 'bafybeib2rphswe7clvclverw7xi7nejkpkh4mdfcurdmcgw7wcup7za6wy' })
        assert.fail('Unexpected code path')
      } catch (error) {
        assert.include(error.message, 'No IPFS File Provider Service is available yet. Try again in a few seconds')
      }
    })
    it('should throw error if file metadata cant be fetched', async () => {
      try {
        sandbox.stub(uut.adapters.ipfsFiles, 'getFileMetadata').resolves({ success: false })
        await uut.cid2json({ cid: 'bafybeib2rphswe7clvclverw7xi7nejkpkh4mdfcurdmcgw7wcup7za6wy' })
        assert.fail('Unexpected code path')
      } catch (error) {
        assert.include(error.message, 'Could not communicate with instance of ipfs-file-pin-service')
      }
    })
    it('should throw error if cid is not pinned', async () => {
      try {
        sandbox.stub(uut.adapters.ipfsFiles, 'getFileMetadata').resolves({ success: true, fileMetadata: { dataPinned: false } })
        await uut.cid2json({ cid: 'bafybeib2rphswe7clvclverw7xi7nejkpkh4mdfcurdmcgw7wcup7za6wy' })
        assert.fail('Unexpected code path')
      } catch (error) {
        assert.include(error.message, 'has not been pinned by ipfs-file-pin-service instance')
      }
    })
    it('should throw error if filename has no .json extension', async () => {
      try {
        sandbox.stub(uut.adapters.ipfsFiles, 'getFileMetadata').resolves({ success: true, fileMetadata: { dataPinned: true, filename: 'test' } })
        await uut.cid2json({ cid: 'bafybeib2rphswe7clvclverw7xi7nejkpkh4mdfcurdmcgw7wcup7za6wy' })
        assert.fail('Unexpected code path')
      } catch (error) {
        assert.include(error.message, 'does not resolve to a JSON file')
      }
    })
    it('should handle error if file cant be retrieved', async () => {
      try {
        sandbox.stub(uut.adapters.ipfsFiles, 'getFileMetadata').resolves({ fileMetadata: { dataPinned: true, filename: 'test.json' } })
        sandbox.stub(uut.adapters.ipfs.ipfs.fs, 'cat').throws(new Error('test error'))
        sandbox.stub(uut.adapters.ipfs.ipfs.fs, 'ls').callsFake(function * () {
          yield { name: 'test.json' }
        })
        await uut.cid2json({ cid: 'bafybeib2rphswe7clvclverw7xi7nejkpkh4mdfcurdmcgw7wcup7za6wy' })
        assert.fail('Unexpected code path')
      } catch (error) {
        assert.include(error.message, 'test error')
      }
    })

    it('should handle error if cid is a directory', async () => {
      try {
        sandbox.stub(uut.adapters.ipfsFiles, 'getFileMetadata').resolves({ fileMetadata: { dataPinned: true, filename: 'test.json' } })
        sandbox.stub(uut.adapters.ipfs.ipfs.fs, 'cat')
          .onCall(0).throws(new Error('test error'))
          .onCall(1).callsFake(function * () {
            yield { name: 'test.json' }
          })
        sandbox.stub(uut.adapters.ipfs.ipfs.fs, 'ls').callsFake(function * () {
          yield { name: 'test/directory/' }
        })
        await uut.cid2json({ cid: 'bafybeib2rphswe7clvclverw7xi7nejkpkh4mdfcurdmcgw7wcup7za6wy' })
      } catch (error) {
        assert.include(error.message, 'file does not resolve to a valid JSON file')
      }
    })
    it('should get content from cid/name.json format', async () => {
      sandbox.stub(uut.adapters.ipfsFiles, 'getFileMetadata').resolves({ fileMetadata: { dataPinned: true, filename: 'test.json' } })
      sandbox.stub(uut.adapters.ipfs.ipfs.fs, 'cat')
        .onCall(0).throws(new Error('test error'))
        .onCall(1).callsFake(function * () {
          yield Buffer.from('{"test": "test"}')
        })
      sandbox.stub(uut.adapters.ipfs.ipfs.fs, 'ls').callsFake(function * () {
        yield { name: 'test/directory/test.json' }
      })

      const result = await uut.cid2json({ cid: 'bafybeib2rphswe7clvclverw7xi7nejkpkh4mdfcurdmcgw7wcup7za6wy' })
      assert.isObject(result)
      assert.property(result, 'success')
      assert.property(result, 'json')
    })
    it('should handle if content cant be parsed', async () => {
      try {
        sandbox.stub(uut.adapters.ipfsFiles, 'getFileMetadata').resolves({ fileMetadata: { dataPinned: true, filename: 'test.json' } })
        sandbox.stub(uut.adapters.ipfs.ipfs.fs, 'ls').callsFake(function * () {
          yield { name: 'test.json' }
        })
        sandbox.stub(JSON, 'parse').throws(new Error())

        await uut.cid2json({ cid: 'bafybeib2rphswe7clvclverw7xi7nejkpkh4mdfcurdmcgw7wcup7za6wy' })
      } catch (error) {
        assert.include(error.message, 'not resolve to a valid JSON object')
      }
    })
  })
  describe('#pinClaim', () => {
    it('should process pinClaim', async () => {
      const result = await uut.pinClaim()
      assert.isObject(result)
      assert.property(result, 'success')
      assert.property(result, 'message')
    })

    it('should pass status and details through from the adapter (C-2)', async () => {
      sandbox.stub(uut.adapters.ipfsFiles, 'pinClaim').resolves({
        success: false,
        status: 422,
        message: 'Payment rejected',
        details: 'F4: Payment TX could not be fetched from the blockchain.'
      })

      const result = await uut.pinClaim({ proofOfBurnTxid: 'txid' })

      assert.isFalse(result.success)
      assert.equal(result.status, 422)
      assert.equal(result.message, 'Payment rejected')
      assert.include(result.details, 'F4:')
    })

    it('should omit details and status when the adapter did not supply them', async () => {
      sandbox.stub(uut.adapters.ipfsFiles, 'pinClaim').resolves({
        success: true,
        message: 'Pin claimed'
      })

      const result = await uut.pinClaim()

      assert.notProperty(result, 'details')
      assert.notProperty(result, 'status')
    })

    it('should pass an echoed proofOfBurnTxid through to the controller', async () => {
      const txid = 'be4b63156c93f58ed311d403d9f756deda9abbc81d0fef8fbe5d769538b4261c'
      sandbox.stub(uut.adapters.ipfsFiles, 'pinClaim').resolves({
        success: true,
        message: 'Pin claimed',
        proofOfBurnTxid: txid
      })

      const result = await uut.pinClaim({ paymentTxid: txid })

      assert.equal(result.proofOfBurnTxid, txid)
    })

    it('should handle error ', async () => {
      try {
        sandbox.stub(uut.adapters.ipfsFiles, 'pinClaim').throws(new Error('test error'))
        await uut.pinClaim()
      } catch (error) {
        assert.include(error.message, 'test error')
      }
    })
  })

  describe('#getPaymentAddress (C-5)', () => {
    it('should relay the provider quote untouched', async () => {
      const quote = {
        address: 'bitcoincash:qrhmpdplkmr2lwf8ekusaxzqntx7c9hp9utzcvkjcr',
        satsPerMb: 2000
      }
      sandbox.stub(uut.adapters.ipfsFiles, 'getPaymentAddress').resolves(quote)

      const result = await uut.getPaymentAddress()

      assert.deepEqual(result, quote)
    })

    it('should pass the registry epoch fields through', async () => {
      const quote = {
        address: 'bitcoincash:qrhmpdplkmr2lwf8ekusaxzqntx7c9hp9utzcvkjcr',
        satsPerMb: 2000,
        validFromHeight: 812345,
        registryTxid: 'be4b63156c93f58ed311d403d9f756deda9abbc81d0fef8fbe5d769538b4261c'
      }
      sandbox.stub(uut.adapters.ipfsFiles, 'getPaymentAddress').resolves(quote)

      const result = await uut.getPaymentAddress()

      assert.deepEqual(result, quote)
    })

    it('should throw a 503 when no provider has been selected yet', async () => {
      uut.adapters.ipfs.ipfsCoordAdapter.state.selectedIpfsFileProvider = null

      try {
        await uut.getPaymentAddress()
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 503)
        assert.include(err.message, 'No IPFS File Pin Service provider available yet.')
      }
    })

    it('should throw a 502 when the provider returns no document', async () => {
      sandbox.stub(uut.adapters.ipfsFiles, 'getPaymentAddress').resolves(undefined)

      try {
        await uut.getPaymentAddress()
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 502)
        assert.include(err.message, 'did not return a payment address')
      }
    })

    it('should relay a provider rejection with its status', async () => {
      sandbox.stub(uut.adapters.ipfsFiles, 'getPaymentAddress').resolves({
        success: false,
        status: 503,
        message: 'BCH payments are disabled (ACCEPT_BCH_PAYMENT=false).'
      })

      try {
        await uut.getPaymentAddress()
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 503)
        assert.include(err.message, 'ACCEPT_BCH_PAYMENT')
      }
    })

    it('should refuse to front an unusable quote', async () => {
      sandbox.stub(uut.adapters.ipfsFiles, 'getPaymentAddress').resolves({
        address: '',
        satsPerMb: 0
      })

      try {
        await uut.getPaymentAddress()
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 502)
        assert.include(err.message, 'unusable payment address')
      }
    })

    it('should handle adapter errors', async () => {
      sandbox.stub(uut.adapters.ipfsFiles, 'getPaymentAddress').rejects(new Error('test error'))

      try {
        await uut.getPaymentAddress()
        assert.fail('Unexpected result')
      } catch (err) {
        assert.include(err.message, 'test error')
      }
    })
  })

  describe('#getPinStatus (C-5)', () => {
    const cid = 'bafybeied3zdwdiro7fqytyha2yfband4lwcrtozmf6shynylt3kexh26dq'
    const pinStatus = {
      proofOfBurnTxid: 'be4b63156c93f58ed311d403d9f756deda9abbc81d0fef8fbe5d769538b4261c',
      cid,
      filename: 'mutable-67ccefcca67097473e78ca10.json',
      claimTxid: 'c71e2f2cdf8658d90c61ac6183b8ffeeb359779807b317386044705d8352f0f2',
      validClaim: true,
      dataPinned: true,
      fileSize: 12345,
      payoutAddress: 'bitcoincash:qrhmpdplkmr2lwf8ekusaxzqntx7c9hp9utzcvkjcr',
      satsPaid: 546
    }

    it('should relay the provider pin-status record untouched', async () => {
      const stub = sandbox.stub(uut.adapters.ipfsFiles, 'getPinStatus').resolves(pinStatus)

      const result = await uut.getPinStatus({ cid })

      assert.deepEqual(result, pinStatus)
      assert.isTrue(stub.calledOnceWith({ cid }))
    })

    it('should throw a 422 when the CID is missing', async () => {
      try {
        await uut.getPinStatus({})
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 422)
        assert.include(err.message, 'CID is undefined')
      }
    })

    it('should throw a 503 when no provider has been selected yet', async () => {
      uut.adapters.ipfs.ipfsCoordAdapter.state.selectedIpfsFileProvider = null

      try {
        await uut.getPinStatus({ cid })
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 503)
        assert.include(err.message, 'No IPFS File Pin Service provider available yet.')
      }
    })

    it('should throw a 502 when the provider returns no document', async () => {
      sandbox.stub(uut.adapters.ipfsFiles, 'getPinStatus').resolves(undefined)

      try {
        await uut.getPinStatus({ cid })
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 502)
        assert.include(err.message, 'did not return a pin status document')
      }
    })

    it('should relay a provider rejection with its status', async () => {
      sandbox.stub(uut.adapters.ipfsFiles, 'getPinStatus').resolves({
        success: false,
        status: 500,
        message: 'Internal pin-service error'
      })

      try {
        await uut.getPinStatus({ cid })
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 500)
        assert.include(err.message, 'Internal pin-service error')
      }
    })

    it('should answer 404 when the provider holds no record for the CID', async () => {
      sandbox.stub(uut.adapters.ipfsFiles, 'getPinStatus').resolves({})

      try {
        await uut.getPinStatus({ cid })
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 404)
        assert.include(err.message, `No pin status found for CID ${cid}.`)
      }
    })

    it('should handle adapter errors', async () => {
      sandbox.stub(uut.adapters.ipfsFiles, 'getPinStatus').rejects(new Error('test error'))

      try {
        await uut.getPinStatus({ cid })
        assert.fail('Unexpected result')
      } catch (err) {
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
      pinStatus: 'pinned',
      pinned: true,
      dataPinned: true,
      paid: 546,
      satsPaid: 546,
      endpoint: 'getPinByPayment',
      status: 200,
      message: 'pin claim backed by this payment txid'
    }

    it('should relay the provider document untouched', async () => {
      const stub = sandbox.stub(uut.adapters.ipfsFiles, 'getPinByPayment').resolves(paymentRecord)

      const result = await uut.getPinByPayment({ txid })

      // No re-shaping: direct and relayed documents stay field-identical.
      assert.deepEqual(result, paymentRecord)
      assert.strictEqual(result, paymentRecord)
      assert.isTrue(stub.calledOnceWith({ txid }))
    })

    it('should throw a 422 when the txid is missing', async () => {
      try {
        await uut.getPinByPayment({})
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 422)
        assert.include(err.message, 'txid is undefined')
      }
    })

    it('should throw a 503 when no provider has been selected yet', async () => {
      uut.adapters.ipfs.ipfsCoordAdapter.state.selectedIpfsFileProvider = null

      try {
        await uut.getPinByPayment({ txid })
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 503)
        assert.include(err.message, 'No IPFS File Pin Service provider available yet.')
      }
    })

    it('should throw a 502 when the provider returns nothing', async () => {
      sandbox.stub(uut.adapters.ipfsFiles, 'getPinByPayment').resolves(undefined)

      try {
        await uut.getPinByPayment({ txid })
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 502)
        assert.include(err.message, 'did not return a pin-by-payment document')
      }
    })

    it('should relay a provider rejection with its status', async () => {
      sandbox.stub(uut.adapters.ipfsFiles, 'getPinByPayment').resolves({
        success: false,
        status: 500,
        message: 'Internal pin-service error',
        endpoint: 'getPinByPayment'
      })

      try {
        await uut.getPinByPayment({ txid })
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 500)
        assert.include(err.message, 'Internal pin-service error')
      }
    })

    it('should pass a {success:false,status:404} provider rejection straight through', async () => {
      sandbox.stub(uut.adapters.ipfsFiles, 'getPinByPayment').resolves({
        success: false,
        status: 404,
        message: `No pin claim is backed by payment txid ${txid}.`,
        endpoint: 'getPinByPayment'
      })

      try {
        await uut.getPinByPayment({ txid })
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 404)
        assert.include(err.message, 'No pin claim is backed by payment txid')
      }
    })

    it('should answer 404 when the provider returns a document without a payment key', async () => {
      // e.g. an empty object, or an RPC envelope with no record fields.
      sandbox.stub(uut.adapters.ipfsFiles, 'getPinByPayment').resolves({})

      try {
        await uut.getPinByPayment({ txid })
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 404)
        assert.include(err.message, `No pin claim found for payment txid ${txid}.`)
      }
    })

    it('should accept a document that only carries the frozen wire key proofOfBurnTxid', async () => {
      const pin = { proofOfBurnTxid: txid, cid: 'bafybeied3zdwdiro7fqytyha2yfband4lwcrtozmf6shynylt3kexh26dq' }
      sandbox.stub(uut.adapters.ipfsFiles, 'getPinByPayment').resolves(pin)

      const result = await uut.getPinByPayment({ txid })

      assert.deepEqual(result, pin)
    })

    it('should handle adapter errors', async () => {
      sandbox.stub(uut.adapters.ipfsFiles, 'getPinByPayment').rejects(new Error('test error'))

      try {
        await uut.getPinByPayment({ txid })
        assert.fail('Unexpected result')
      } catch (err) {
        assert.include(err.message, 'test error')
      }
    })
  })

  describe('#getPinByClaim', () => {
    const claimTxid = 'dfc949bb9a9fbd1014ff77103789b44b47b5790b8f214fccf1ae5a37ccf53ebd'
    const paymentTxid = 'f6435837a19249ffaeb5ed1328672acfd0ef6bd76d388e6f8619f8fe292852e1'
    const claimRecord = {
      schemaVersion: 1,
      success: true,
      paymentTxid,
      proofOfBurnTxid: paymentTxid,
      claimTxid,
      cid: 'bafkreigsf4anvgxaqeovp4ne7ddca4arrsewykdftv6jfyewcpdy4ourti',
      pinStatus: 'pinned',
      pinned: true,
      dataPinned: true,
      paid: 546,
      satsPaid: 546,
      endpoint: 'getPinByClaim',
      status: 200,
      message: 'pin claim with this claim txid'
    }

    it('should relay the provider document untouched', async () => {
      const stub = sandbox.stub(uut.adapters.ipfsFiles, 'getPinByClaim').resolves(claimRecord)

      const result = await uut.getPinByClaim({ txid: claimTxid })

      assert.deepEqual(result, claimRecord)
      assert.strictEqual(result, claimRecord)
      assert.isTrue(stub.calledOnceWith({ txid: claimTxid }))
    })

    it('should throw a 422 when the txid is missing', async () => {
      try {
        await uut.getPinByClaim({})
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 422)
        assert.include(err.message, 'txid is undefined')
      }
    })

    it('should throw a 503 when no provider has been selected yet', async () => {
      uut.adapters.ipfs.ipfsCoordAdapter.state.selectedIpfsFileProvider = null

      try {
        await uut.getPinByClaim({ txid: claimTxid })
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 503)
        assert.include(err.message, 'No IPFS File Pin Service provider available yet.')
      }
    })

    it('should throw a 502 when the provider returns nothing', async () => {
      sandbox.stub(uut.adapters.ipfsFiles, 'getPinByClaim').resolves(undefined)

      try {
        await uut.getPinByClaim({ txid: claimTxid })
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 502)
        assert.include(err.message, 'did not return a pin-by-claim document')
      }
    })

    it('should relay a provider rejection with its status', async () => {
      sandbox.stub(uut.adapters.ipfsFiles, 'getPinByClaim').resolves({
        success: false,
        status: 503,
        message: 'Internal pin-service error',
        endpoint: 'getPinByClaim'
      })

      try {
        await uut.getPinByClaim({ txid: claimTxid })
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 503)
        assert.include(err.message, 'Internal pin-service error')
      }
    })

    it('should pass a {success:false,status:404} provider rejection straight through', async () => {
      sandbox.stub(uut.adapters.ipfsFiles, 'getPinByClaim').resolves({
        success: false,
        status: 404,
        message: `No pin claim has claim txid ${claimTxid}.`,
        endpoint: 'getPinByClaim'
      })

      try {
        await uut.getPinByClaim({ txid: claimTxid })
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 404)
        assert.include(err.message, 'No pin claim has claim txid')
      }
    })

    it('should answer 404 for a document without a claim key', async () => {
      // A payment-keyed document (or an empty RPC envelope) is not a
      // pin-by-claim record.
      sandbox.stub(uut.adapters.ipfsFiles, 'getPinByClaim').resolves({
        paymentTxid,
        proofOfBurnTxid: paymentTxid
      })

      try {
        await uut.getPinByClaim({ txid: claimTxid })
        assert.fail('Unexpected result')
      } catch (err) {
        assert.equal(err.status, 404)
        assert.include(err.message, `No pin claim found for claim txid ${claimTxid}.`)
      }
    })

    it('should handle adapter errors', async () => {
      sandbox.stub(uut.adapters.ipfsFiles, 'getPinByClaim').rejects(new Error('test error'))

      try {
        await uut.getPinByClaim({ txid: claimTxid })
        assert.fail('Unexpected result')
      } catch (err) {
        assert.include(err.message, 'test error')
      }
    })
  })
})
