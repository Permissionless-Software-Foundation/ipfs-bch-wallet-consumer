/*
  Unit tests for the IPFS Files Adapter.
*/

import { assert } from 'chai'
import sinon from 'sinon'
import cloneDeep from 'lodash.clonedeep'
import adapters from '../mocks/adapters/index.js'
import IPFSFilesAdapter from '../../../src/adapters/ipfs-files/index.js'
// import IPFSMock from '../mocks/ipfs-mock.js'

import mockDataLib from '../mocks/adapters/ipfs-coord-mocks.js'
import mockDataRPC from '../mocks/use-cases/rest-api-mocks.js'

describe('#IPFS-Files', () => {
  let uut
  let sandbox
  let mockData

  beforeEach(() => {
    const ipfs = adapters.ipfs
    uut = new IPFSFilesAdapter({ ipfs })

    sandbox = sinon.createSandbox()

    mockData = cloneDeep(mockDataLib)
  })

  afterEach(() => {
    sandbox.restore()

    clearInterval(uut.pollBchServiceInterval)
    clearInterval(uut.pollP2wdbServiceInterval)
  })

  describe('#constructor', () => {
    it('should throw an error if ipfs instance is not included', () => {
      try {
        uut = new IPFSFilesAdapter()

        assert.fail('Unexpected code path')
      } catch (err) {
        assert.include(
          err.message,
          'An instance of IPFS must be passed when instantiating the IPFS Files Adapter library.'
        )
      }
    })
  })
  describe('#rpcHandler', () => {
    it('should add RPC data to queue', () => {
      const data = {
        payload: {
          id: '123'
        }
      }

      uut.rpcHandler(data)
    })
    it('should skip errors', async () => {
      try {
        sandbox.stub(uut.rpcDataQueue, 'push').throws(new Error('test error'))
        await uut.rpcHandler()
      } catch (err) {
        assert.fail('Unexpected code path')
      }
    })
  })
  describe('#getStatus', () => {
    it('should get the status from ipfs-coord', async () => {
      uut.ipfs.ipfsCoordAdapter.state.ipfsFileProviders = mockData.peers
      uut.ipfs.ipfsCoordAdapter.ipfsCoord.thisNode = { peerData: mockData.peerData }

      await uut.getStatus()
    })
    it('should handle error', async () => {
      try {
        uut.ipfs.ipfsCoordAdapter.ipfsCoord.thisNode = null
        await uut.getStatus()
        assert.fail('Unexpected code path')
      } catch (err) {
        assert.include(err.message, 'Cannot read')
      }
    })
  })
  describe('#selectProvider', () => {
    it('should select provider', async () => {
      await uut.selectProvider('providerId to select')
      assert.equal(uut.ipfs.ipfsCoordAdapter.config.selectedIpfsFileProvider, 'providerId to select')
    })
    it('should handle error', async () => {
      try {
        await uut.selectProvider()
        assert.fail('Unexpected code path')
      } catch (err) {
        assert.include(err.message, 'providerId must be a string!')
      }
    })
  })
  describe('#getFileMetadata', () => {
    it('should get file metadata', async () => {
      uut.ipfs.ipfsCoordAdapter.state.selectedIpfsFileProvider = mockData.peers[0]
      sandbox.stub(uut, 'waitForRPCResponse').resolves({
        success: true
      })
      const result = await uut.getFileMetadata({ cid: 'cid to get' })
      assert.equal(result.success, true)
    })
    it('should handle error if no cid is provided', async () => {
      try {
        await uut.getFileMetadata()
        assert.fail('Unexpected code path')
      } catch (err) {
        assert.include(err.message, 'getFileMetadata() cid input hash must be a string.')
      }
    })
    it('should handle error if no provider is selected', async () => {
      try {
        uut.ipfs.ipfsCoordAdapter.state.selectedIpfsFileProvider = null
        await uut.getFileMetadata({ cid: 'cid to get' })
        assert.fail('Unexpected code path')
      } catch (err) {
        assert.include(err.message, 'No IPFS File Pin Service provider available yet.')
      }
    })
  })
  describe('#getPins', () => {
    it('should get pins', async () => {
      uut.ipfs.ipfsCoordAdapter.state.selectedIpfsFileProvider = mockData.peers[0]
      sandbox.stub(uut, 'waitForRPCResponse').resolves({
        success: true
      })
      const result = await uut.getPins()
      assert.equal(result.success, true)
    })
    it('should handle error if no provider is selected', async () => {
      try {
        uut.ipfs.ipfsCoordAdapter.state.selectedIpfsFileProvider = null
        await uut.getPins()
        assert.fail('Unexpected code path')
      } catch (err) {
        assert.include(err.message, 'No IPFS File Pin Service provider available yet.')
      }
    })
  })
  describe('#waitForRPCResponse', () => {
    it('should resolve when data is received', async () => {
      // Mock dependencies
      uut.ipfs.ipfsCoordAdapter.wallet = {
        bchjs: {
          Util: {
            sleep: () => {}
          }
        }
      }

      // Mock data.
      const rpcId = '123'
      uut.rpcDataQueue.push(mockDataRPC.rpcData)

      const result = await uut.waitForRPCResponse(rpcId)
      // console.log('result: ', result)

      assert.property(result, 'success')
      assert.equal(result.success, true)
      assert.property(result, 'balances')
      assert.isArray(result.balances)
    })
    it('should return false if data is not found', async () => {
      // Mock dependencies
      uut.ipfs.ipfsCoordAdapter.wallet = {
        bchjs: {
          Util: {
            sleep: () => {}
          }
        }
      }

      // Mock data.
      const rpcId = '123'
      // Fill the queue with false values.
      for (let i = 0; i < 10; i++) {
        uut.rpcDataQueue.push({ payload: { id: '1234567890' } })
      }
      sandbox.stub(uut.ipfs.ipfsCoordAdapter.bchjs.Util, 'sleep').resolves()

      const result = await uut.waitForRPCResponse(rpcId)
      // console.log('result: ', result)

      assert.property(result, 'success')
      assert.isFalse(result.success)
    })
    it('should catch and throw an error', async () => {
      try {
        uut.ipfs.ipfsCoordAdapter.wallet = {
          bchjs: {
            Util: {
              sleep: () => {}
            }
          }
        }

        await uut.waitForRPCResponse()

        assert.fail('Unexpected code path')
      } catch (err) {
        // console.log('error: ', err)
        assert.include(err.message, 'rpcId can not be false or undefined')
      }
    })
  })
  describe('#pinClaim', () => {
    it('should process pinClaim', async () => {
      uut.ipfs.ipfsCoordAdapter.state.selectedIpfsFileProvider = mockData.peers[0]
      sandbox.stub(uut, 'waitForRPCResponse').resolves({
        success: true
      })
      const result = await uut.pinClaim({
        proofOfBurnTxid: 'proofOfBurnTxid to pin',
        cid: 'cid to pin',
        claimTxid: 'claimTxid to pin',
        filename: 'filename to pin',
        address: 'address to pin'
      })
      assert.equal(result.success, true)
    })
    it('should relay the BCH payment txid under the pin-service wire key proofOfBurnTxid', async () => {
      uut.ipfs.ipfsCoordAdapter.state.selectedIpfsFileProvider = mockData.peers[0]

      const sendStub = sandbox
        .stub(uut.ipfs.ipfsCoordAdapter.ipfsCoord.useCases.peer, 'sendPrivateMessage')
        .resolves()
      sandbox.stub(uut, 'waitForRPCResponse').resolves({ success: true })

      // PS010 v2: this is the BCH payment txid that paid for the pin. The
      // pin-service kept `proofOfBurnTxid` as its wire key, so the relay must
      // not rename it.
      const bchPaymentTxid = 'be4b63156c93f58ed311d403d9f756deda9abbc81d0fef8fbe5d769538b4261c'

      await uut.pinClaim({
        proofOfBurnTxid: bchPaymentTxid,
        cid: 'bafybeied3zdwdiro7fqytyha2yfband4lwcrtozmf6shynylt3kexh26dq',
        claimTxid: 'c71e2f2cdf8658d90c61ac6183b8ffeeb359779807b317386044705d8352f0f2',
        filename: 'mutable-67ccefcca67097473e78ca10.json',
        address: 'bitcoincash:qqs2wrahl6azn9qdyrmp9ygeejqvzr8ruv7e9m30fr'
      })

      assert.isTrue(sendStub.calledOnce)

      // The second argument is the JSON-RPC command, as a string.
      const rpcCmd = JSON.parse(sendStub.firstCall.args[1])

      assert.equal(rpcCmd.method, 'file-pin')
      assert.equal(rpcCmd.params.endpoint, 'pinClaim')
      assert.equal(rpcCmd.params.proofOfBurnTxid, bchPaymentTxid)
      // Guard against a well-meaning rename to `paymentTxid`.
      assert.notProperty(rpcCmd.params, 'paymentTxid')
    })
    it('should accept canonical paymentTxid and send it as proofOfBurnTxid', async () => {
      uut.ipfs.ipfsCoordAdapter.state.selectedIpfsFileProvider = mockData.peers[0]

      const sendStub = sandbox
        .stub(uut.ipfs.ipfsCoordAdapter.ipfsCoord.useCases.peer, 'sendPrivateMessage')
        .resolves()
      sandbox.stub(uut, 'waitForRPCResponse').resolves({ success: true })

      const paymentTxid = 'be4b63156c93f58ed311d403d9f756deda9abbc81d0fef8fbe5d769538b4261c'

      await uut.pinClaim({
        paymentTxid,
        cid: 'bafybeied3zdwdiro7fqytyha2yfband4lwcrtozmf6shynylt3kexh26dq',
        claimTxid: 'c71e2f2cdf8658d90c61ac6183b8ffeeb359779807b317386044705d8352f0f2',
        filename: 'mutable-67ccefcca67097473e78ca10.json',
        address: 'bitcoincash:qqs2wrahl6azn9qdyrmp9ygeejqvzr8ruv7e9m30fr'
      })

      assert.isTrue(sendStub.calledOnce)
      assert.equal(sendStub.firstCall.args[0], mockData.peers[0])

      const rpcCmd = JSON.parse(sendStub.firstCall.args[1])
      assert.equal(rpcCmd.method, 'file-pin')
      assert.equal(rpcCmd.params.endpoint, 'pinClaim')
      assert.equal(rpcCmd.params.proofOfBurnTxid, paymentTxid)
      assert.notProperty(rpcCmd.params, 'paymentTxid')
    })
    it('should throw an error naming both accepted keys when neither is provided', async () => {
      uut.ipfs.ipfsCoordAdapter.state.selectedIpfsFileProvider = mockData.peers[0]

      try {
        await uut.pinClaim({
          cid: 'bafybeied3zdwdiro7fqytyha2yfband4lwcrtozmf6shynylt3kexh26dq',
          claimTxid: 'c71e2f2cdf8658d90c61ac6183b8ffeeb359779807b317386044705d8352f0f2',
          filename: 'mutable-67ccefcca67097473e78ca10.json',
          address: 'bitcoincash:qqs2wrahl6azn9qdyrmp9ygeejqvzr8ruv7e9m30fr'
        })
        assert.fail('Unexpected code path')
      } catch (err) {
        assert.include(err.message, 'paymentTxid')
        assert.include(err.message, 'proofOfBurnTxid')
      }
    })
    it('should return the pin-service verdict untouched (C-2)', async () => {
      uut.ipfs.ipfsCoordAdapter.state.selectedIpfsFileProvider = mockData.peers[0]

      sandbox
        .stub(uut.ipfs.ipfsCoordAdapter.ipfsCoord.useCases.peer, 'sendPrivateMessage')
        .resolves()

      const verdict = {
        success: false,
        status: 422,
        message: 'Payment rejected',
        details: 'F4: Payment TX could not be fetched from the blockchain.'
      }
      sandbox.stub(uut, 'waitForRPCResponse').resolves(verdict)

      const result = await uut.pinClaim({
        proofOfBurnTxid: 'be4b63156c93f58ed311d403d9f756deda9abbc81d0fef8fbe5d769538b4261c',
        cid: 'bafybeied3zdwdiro7fqytyha2yfband4lwcrtozmf6shynylt3kexh26dq',
        claimTxid: 'c71e2f2cdf8658d90c61ac6183b8ffeeb359779807b317386044705d8352f0f2',
        filename: 'mutable-67ccefcca67097473e78ca10.json',
        address: 'bitcoincash:qqs2wrahl6azn9qdyrmp9ygeejqvzr8ruv7e9m30fr'
      })

      assert.deepEqual(result, verdict)
    })
    it('should handle error if no provider is selected', async () => {
      try {
        uut.ipfs.ipfsCoordAdapter.state.selectedIpfsFileProvider = null
        await uut.pinClaim({
          proofOfBurnTxid: 'proofOfBurnTxid to pin',
          cid: 'cid to pin',
          claimTxid: 'claimTxid to pin',
          filename: 'filename to pin',
          address: 'address to pin'
        })
        assert.fail('Unexpected code path')
      } catch (err) {
        assert.include(err.message, 'No IPFS File Provider Service is available yet. Try again in a few seconds.')
      }
    })
  })

  describe('#getPaymentAddress (C-5)', () => {
    it('should request the quote from the selected provider over IPFS', async () => {
      uut.ipfs.ipfsCoordAdapter.state.selectedIpfsFileProvider = mockData.peers[0]
      sandbox
        .stub(uut.ipfs.ipfsCoordAdapter.ipfsCoord.useCases.peer, 'sendPrivateMessage')
        .resolves()

      const quote = {
        address: 'bitcoincash:qrhmpdplkmr2lwf8ekusaxzqntx7c9hp9utzcvkjcr',
        satsPerMb: 2000
      }
      sandbox.stub(uut, 'waitForRPCResponse').resolves(quote)

      const result = await uut.getPaymentAddress()

      assert.deepEqual(result, quote)
    })

    it('should send a file-pin JSON-RPC command with the getPaymentAddress endpoint', async () => {
      uut.ipfs.ipfsCoordAdapter.state.selectedIpfsFileProvider = mockData.peers[0]
      const sendStub = sandbox
        .stub(uut.ipfs.ipfsCoordAdapter.ipfsCoord.useCases.peer, 'sendPrivateMessage')
        .resolves()
      sandbox.stub(uut, 'waitForRPCResponse').resolves({ address: 'bitcoincash:q', satsPerMb: 1 })

      await uut.getPaymentAddress()

      assert.isTrue(sendStub.calledOnce)
      const cmd = JSON.parse(sendStub.firstCall.args[1])
      assert.equal(cmd.method, 'file-pin')
      assert.equal(cmd.params.endpoint, 'getPaymentAddress')
      assert.equal(sendStub.firstCall.args[0], mockData.peers[0])
    })

    it('should handle error if no provider is selected', async () => {
      uut.ipfs.ipfsCoordAdapter.state.selectedIpfsFileProvider = null

      try {
        await uut.getPaymentAddress()
        assert.fail('Unexpected code path')
      } catch (err) {
        assert.include(err.message, 'No IPFS File Pin Service provider available yet.')
      }
    })
  })

  describe('#getPinStatus (C-5)', () => {
    const cid = 'bafybeied3zdwdiro7fqytyha2yfband4lwcrtozmf6shynylt3kexh26dq'

    it('should request the pin status from the selected provider over IPFS', async () => {
      uut.ipfs.ipfsCoordAdapter.state.selectedIpfsFileProvider = mockData.peers[0]
      const sendStub = sandbox
        .stub(uut.ipfs.ipfsCoordAdapter.ipfsCoord.useCases.peer, 'sendPrivateMessage')
        .resolves()

      const pinStatus = {
        proofOfBurnTxid: 'be4b63156c93f58ed311d403d9f756deda9abbc81d0fef8fbe5d769538b4261c',
        cid,
        dataPinned: true
      }
      sandbox.stub(uut, 'waitForRPCResponse').resolves(pinStatus)

      const result = await uut.getPinStatus({ cid })

      assert.deepEqual(result, pinStatus)

      const cmd = JSON.parse(sendStub.firstCall.args[1])
      assert.equal(cmd.method, 'file-pin')
      assert.equal(cmd.params.endpoint, 'getPinStatus')
      assert.equal(cmd.params.cid, cid)
    })

    it('should handle error if no cid is provided', async () => {
      try {
        await uut.getPinStatus()
        assert.fail('Unexpected code path')
      } catch (err) {
        assert.include(err.message, 'getPinStatus() cid input hash must be a string.')
      }
    })

    it('should handle error if no provider is selected', async () => {
      uut.ipfs.ipfsCoordAdapter.state.selectedIpfsFileProvider = null

      try {
        await uut.getPinStatus({ cid })
        assert.fail('Unexpected code path')
      } catch (err) {
        assert.include(err.message, 'No IPFS File Pin Service provider available yet.')
      }
    })
  })

  describe('#getPinByPayment (PR 2)', () => {
    const txid = '52dd6c80fbdc93c79b2421fe3cb5e610f9ab41da629acc5fdf2943776445f6a9'

    it('should request the payment-keyed pin record from the selected provider over IPFS', async () => {
      uut.ipfs.ipfsCoordAdapter.state.selectedIpfsFileProvider = mockData.peers[0]
      const sendStub = sandbox
        .stub(uut.ipfs.ipfsCoordAdapter.ipfsCoord.useCases.peer, 'sendPrivateMessage')
        .resolves()

      const pin = {
        schemaVersion: 1,
        paymentTxid: txid,
        proofOfBurnTxid: txid,
        cid: 'bafkreigdjrcalphehng2fu7wa3ko3z6hzxn3guij3pficgwjjmi74sci44',
        pinStatus: 'pinned',
        pinned: true
      }
      sandbox.stub(uut, 'waitForRPCResponse').resolves(pin)

      const result = await uut.getPinByPayment({ txid })

      // The provider document is returned untouched.
      assert.deepEqual(result, pin)

      assert.isTrue(sendStub.calledOnce)
      assert.equal(sendStub.firstCall.args[0], mockData.peers[0])

      const cmd = JSON.parse(sendStub.firstCall.args[1])
      assert.equal(cmd.method, 'file-pin')
      assert.equal(cmd.params.endpoint, 'getPinByPayment')
      assert.equal(cmd.params.txid, txid)
    })

    it('should build a { endpoint, txid } RPC payload', async () => {
      uut.ipfs.ipfsCoordAdapter.state.selectedIpfsFileProvider = mockData.peers[0]
      const sendStub = sandbox
        .stub(uut.ipfs.ipfsCoordAdapter.ipfsCoord.useCases.peer, 'sendPrivateMessage')
        .resolves()
      sandbox.stub(uut, 'waitForRPCResponse').resolves({ success: false, status: 404 })

      await uut.getPinByPayment({ txid })

      const cmd = JSON.parse(sendStub.firstCall.args[1])
      assert.deepEqual(cmd.params, { endpoint: 'getPinByPayment', txid })
    })

    it('should return a provider rejection untouched', async () => {
      uut.ipfs.ipfsCoordAdapter.state.selectedIpfsFileProvider = mockData.peers[0]
      sandbox
        .stub(uut.ipfs.ipfsCoordAdapter.ipfsCoord.useCases.peer, 'sendPrivateMessage')
        .resolves()

      const verdict = {
        success: false,
        status: 404,
        message: `No pin claim is backed by payment txid ${txid}.`,
        endpoint: 'getPinByPayment'
      }
      sandbox.stub(uut, 'waitForRPCResponse').resolves(verdict)

      const result = await uut.getPinByPayment({ txid })

      assert.deepEqual(result, verdict)
    })

    it('should handle error if no txid is provided', async () => {
      try {
        await uut.getPinByPayment()
        assert.fail('Unexpected code path')
      } catch (err) {
        assert.include(err.message, 'getPinByPayment() txid input must be a string.')
      }
    })

    it('should handle error if the txid is not a string', async () => {
      try {
        await uut.getPinByPayment({ txid: 123 })
        assert.fail('Unexpected code path')
      } catch (err) {
        assert.include(err.message, 'getPinByPayment() txid input must be a string.')
      }
    })

    it('should handle error if no provider is selected', async () => {
      uut.ipfs.ipfsCoordAdapter.state.selectedIpfsFileProvider = null

      try {
        await uut.getPinByPayment({ txid })
        assert.fail('Unexpected code path')
      } catch (err) {
        assert.include(err.message, 'No IPFS File Pin Service provider available yet.')
      }
    })
  })

  describe('#getPinByClaim', () => {
    const txid = 'dfc949bb9a9fbd1014ff77103789b44b47b5790b8f214fccf1ae5a37ccf53ebd'

    it('should request the claim-keyed pin record from the selected provider over IPFS', async () => {
      uut.ipfs.ipfsCoordAdapter.state.selectedIpfsFileProvider = mockData.peers[0]
      const sendStub = sandbox
        .stub(uut.ipfs.ipfsCoordAdapter.ipfsCoord.useCases.peer, 'sendPrivateMessage')
        .resolves()

      const pin = {
        schemaVersion: 1,
        paymentTxid: 'f6435837a19249ffaeb5ed1328672acfd0ef6bd76d388e6f8619f8fe292852e1',
        claimTxid: txid,
        cid: 'bafkreigsf4anvgxaqeovp4ne7ddca4arrsewykdftv6jfyewcpdy4ourti',
        pinStatus: 'pinned',
        pinned: true
      }
      sandbox.stub(uut, 'waitForRPCResponse').resolves(pin)

      const result = await uut.getPinByClaim({ txid })

      // The provider document is returned untouched.
      assert.deepEqual(result, pin)

      assert.isTrue(sendStub.calledOnce)
      assert.equal(sendStub.firstCall.args[0], mockData.peers[0])

      const cmd = JSON.parse(sendStub.firstCall.args[1])
      assert.equal(cmd.method, 'file-pin')
      assert.equal(cmd.params.endpoint, 'getPinByClaim')
      assert.equal(cmd.params.txid, txid)
    })

    it('should build a { endpoint, txid } RPC payload', async () => {
      uut.ipfs.ipfsCoordAdapter.state.selectedIpfsFileProvider = mockData.peers[0]
      const sendStub = sandbox
        .stub(uut.ipfs.ipfsCoordAdapter.ipfsCoord.useCases.peer, 'sendPrivateMessage')
        .resolves()
      sandbox.stub(uut, 'waitForRPCResponse').resolves({ success: false, status: 404 })

      await uut.getPinByClaim({ txid })

      const cmd = JSON.parse(sendStub.firstCall.args[1])
      assert.deepEqual(cmd.params, { endpoint: 'getPinByClaim', txid })
    })

    it('should return a provider rejection untouched', async () => {
      uut.ipfs.ipfsCoordAdapter.state.selectedIpfsFileProvider = mockData.peers[0]
      sandbox
        .stub(uut.ipfs.ipfsCoordAdapter.ipfsCoord.useCases.peer, 'sendPrivateMessage')
        .resolves()

      const verdict = {
        success: false,
        status: 404,
        message: `No pin claim has claim txid ${txid}.`,
        endpoint: 'getPinByClaim'
      }
      sandbox.stub(uut, 'waitForRPCResponse').resolves(verdict)

      const result = await uut.getPinByClaim({ txid })

      assert.deepEqual(result, verdict)
    })

    it('should handle error if no txid is provided', async () => {
      try {
        await uut.getPinByClaim()
        assert.fail('Unexpected code path')
      } catch (err) {
        assert.include(err.message, 'getPinByClaim() txid input must be a string.')
      }
    })

    it('should handle error if the txid is not a string', async () => {
      try {
        await uut.getPinByClaim({ txid: 123 })
        assert.fail('Unexpected code path')
      } catch (err) {
        assert.include(err.message, 'getPinByClaim() txid input must be a string.')
      }
    })

    it('should handle error if no provider is selected', async () => {
      uut.ipfs.ipfsCoordAdapter.state.selectedIpfsFileProvider = null

      try {
        await uut.getPinByClaim({ txid })
        assert.fail('Unexpected code path')
      } catch (err) {
        assert.include(err.message, 'No IPFS File Pin Service provider available yet.')
      }
    })
  })
})
