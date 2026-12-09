/*
  Unit tests for GET /bch/tx/:txid (tx JSON route) on the /bch REST controller.

  The contract asserted here is the one in the route spec: the schema v1
  document, the pin-receipt linkage with degradation, HTTP status ==
  body.status on every error, the Cache-Control matrix and the ETag/304 pair.
*/

// Public npm libraries
import { assert } from 'chai'
import sinon from 'sinon'

// Local support libraries
import adapters from '../../../mocks/adapters/index.js'
import UseCasesMock from '../../../mocks/use-cases/index.js'
import BchController from '../../../../../src/controllers/rest-api/bch/controller.js'
import { context } from '../../../mocks/ctx-mock.js'
import {
  paymentTx,
  claimTx,
  pinRecord,
  day1ClaimTx,
  day1PinRecord,
  PAYMENT_TXID,
  CLAIM_TXID,
  DAY1_PAYMENT_TXID,
  DAY1_CLAIM_TXID
} from '../../../mocks/tx-fixtures.js'

let uut
let sandbox

const paymentRelay = { status: 200, txData: [paymentTx] }
const claimRelay = { status: 200, txData: [claimTx] }
const day1ClaimRelay = { status: 200, txData: [day1ClaimTx] }

// Build a Koa context with a real request URL, so ctx.query works like it does
// in the server (the ctx-mock cannot answer a query string without one).
function mockCtx (txid, query = '') {
  const ctx = context({ url: `/bch/tx/${txid}${query}` })
  ctx.params = { txid }
  return ctx
}

function statusError (status, message) {
  const err = new Error(message)
  err.status = status
  return err
}

describe('#BCH-REST-Controller #getTx', () => {
  beforeEach(() => {
    const useCases = new UseCasesMock()
    uut = new BchController({ adapters, useCases })

    sandbox = sinon.createSandbox()
  })

  afterEach(() => sandbox.restore())

  describe('success', () => {
    it('should answer 200 with the projected document (A1)', async () => {
      sandbox.stub(uut.adapters.bch, 'getTransaction').resolves(paymentRelay)
      sandbox.stub(uut.useCases.ipfs, 'getPinByPayment').resolves(pinRecord)

      const ctx = mockCtx(PAYMENT_TXID)

      await uut.getTx(ctx)

      assert.equal(ctx.status, 200)
      assert.equal(ctx.body.success, true)
      assert.equal(ctx.body.schemaVersion, 1)
      assert.equal(ctx.body.height, 980165)
      assert.equal(ctx.body.feeSats, 283)
      assert.equal(ctx.body.totalOutSats, 474596)
      assert.equal(ctx.body.vout.length, 3)
      assert.equal(ctx.body.vout[0].script_hex, '76a914efb0b43fb6c6afb927cdb90e98409acdec16e12f88ac')
      assert.equal(ctx.body.vout[0].valueSats, 546)
      assert.equal(ctx.body.vout[0].address, 'bitcoincash:qrhmpdplkmr2lwf8ekusaxzqntx7c9hp9utzcvkjcr')
    })

    it('should lowercase the txid before calling the relay (A4)', async () => {
      const getTransaction = sandbox.stub(uut.adapters.bch, 'getTransaction').resolves(paymentRelay)
      sandbox.stub(uut.useCases.ipfs, 'getPinByPayment').resolves(pinRecord)

      const ctx = mockCtx(PAYMENT_TXID.toUpperCase())

      await uut.getTx(ctx)

      assert.equal(ctx.status, 200)
      assert.deepEqual(getTransaction.firstCall.args[0], [PAYMENT_TXID])
      assert.equal(ctx.body.txid, PAYMENT_TXID)
    })

    it('should project the claim tx and expose its OP_RETURN (A2)', async () => {
      sandbox.stub(uut.adapters.bch, 'getTransaction').resolves(claimRelay)
      sandbox.stub(uut.useCases.ipfs, 'getPinByPayment').resolves(pinRecord)

      const ctx = mockCtx(CLAIM_TXID)

      await uut.getTx(ctx)

      assert.equal(ctx.status, 200)
      assert.equal(ctx.body.vout[0].type, 'nulldata')
      assert.match(ctx.body.vout[0].script_hex, /^6a0400510000/)
    })
  })

  describe('pin linkage (A3)', () => {
    it('should attach the pin block for a payment txid', async () => {
      sandbox.stub(uut.adapters.bch, 'getTransaction').resolves(paymentRelay)
      sandbox.stub(uut.useCases.ipfs, 'getPinByPayment').resolves(pinRecord)

      const ctx = mockCtx(PAYMENT_TXID)

      await uut.getTx(ctx)

      assert.equal(ctx.body.pinLookup, 'found')
      assert.equal(ctx.body.pin.matchType, 'payment')
      assert.equal(ctx.body.pin.cid, 'bafkreigdjrcalphehng2fu7wa3ko3z6hzxn3guij3pficgwjjmi74sci44')
      assert.equal(ctx.body.pin.pinStatus, 'pinned')
      assert.equal(ctx.body.pin.satsPaid, 546)
    })

    it('should resolve a claim txid through the exact claimTxid lookup', async () => {
      sandbox.stub(uut.adapters.bch, 'getTransaction').resolves(day1ClaimRelay)
      const paymentStub = sandbox.stub(uut.useCases.ipfs, 'getPinByPayment')
      paymentStub.rejects(statusError(404, `No pin claim found for payment txid ${DAY1_CLAIM_TXID}.`))
      const claimStub = sandbox.stub(uut.useCases.ipfs, 'getPinByClaim').resolves(day1PinRecord)

      const ctx = mockCtx(DAY1_CLAIM_TXID)

      await uut.getTx(ctx)

      assert.equal(ctx.status, 200)
      assert.equal(paymentStub.callCount, 1)
      assert.isTrue(claimStub.calledOnceWith({ txid: DAY1_CLAIM_TXID }))
      assert.equal(ctx.body.pinLookup, 'found')
      assert.equal(ctx.body.pin.matchType, 'claim')
      assert.equal(ctx.body.pin.claimTxid, DAY1_CLAIM_TXID)
      assert.equal(ctx.body.pin.paymentTxid, DAY1_PAYMENT_TXID)
    })

    it('should not attach a receipt when the record claimTxid does not match the queried txid', async () => {
      sandbox.stub(uut.adapters.bch, 'getTransaction').resolves(claimRelay)
      sandbox.stub(uut.useCases.ipfs, 'getPinByPayment')
        .rejects(statusError(404, 'not found'))
      sandbox.stub(uut.useCases.ipfs, 'getPinByClaim')
        .resolves(Object.assign({}, pinRecord, { claimTxid: 'a'.repeat(64) }))

      const ctx = mockCtx(CLAIM_TXID)

      await uut.getTx(ctx)

      assert.equal(ctx.status, 200)
      assert.equal(ctx.body.pinLookup, 'none-indexed')
      assert.equal(ctx.body.pinIndexScope, 'single-operator')
      assert.isNull(ctx.body.pin)
    })

    it('should degrade to unavailable when the claim lookup returns 503, never fall through to OP_RETURN', async () => {
      sandbox.stub(uut.adapters.bch, 'getTransaction').resolves(day1ClaimRelay)
      const paymentStub = sandbox.stub(uut.useCases.ipfs, 'getPinByPayment')
      paymentStub.rejects(statusError(404, 'not found'))
      sandbox.stub(uut.useCases.ipfs, 'getPinByClaim')
        .rejects(statusError(503, 'No IPFS File Pin Service provider available yet. Try again in a few seconds.'))

      const ctx = mockCtx(DAY1_CLAIM_TXID)

      await uut.getTx(ctx)

      assert.equal(ctx.status, 200)
      assert.equal(ctx.body.pinLookup, 'unavailable')
      assert.include(ctx.body.pinError, 'No IPFS File Pin Service provider')
      assert.isNull(ctx.body.pin)
      // The chain-derived OP_RETURN fallback must not run on an outage.
      assert.equal(paymentStub.callCount, 1)
    })

    it('should answer 200 none-indexed when no pin record has the txid', async () => {
      sandbox.stub(uut.adapters.bch, 'getTransaction').resolves(paymentRelay)
      const pinStub = sandbox.stub(uut.useCases.ipfs, 'getPinByPayment')
      pinStub.rejects(statusError(404, `No pin claim found for payment txid ${PAYMENT_TXID}.`))

      const ctx = mockCtx(PAYMENT_TXID)

      await uut.getTx(ctx)

      assert.equal(ctx.status, 200)
      assert.equal(ctx.body.pinLookup, 'none-indexed')
      assert.equal(ctx.body.pinIndexScope, 'single-operator')
      assert.isNull(ctx.body.pin)
      // A non-claim tx must not trigger a second pin lookup.
      assert.isTrue(pinStub.calledOnce)
    })

    it('should degrade to pinLookup unavailable on a pin relay failure (A10)', async () => {
      sandbox.stub(uut.adapters.bch, 'getTransaction').resolves(claimRelay)
      sandbox.stub(uut.useCases.ipfs, 'getPinByPayment').rejects(statusError(502, 'request timed out'))

      const ctx = mockCtx(CLAIM_TXID)

      await uut.getTx(ctx)

      assert.equal(ctx.status, 200)
      assert.isTrue(ctx.body.success)
      assert.equal(ctx.body.pinLookup, 'unavailable')
      assert.equal(ctx.body.pinError, 'request timed out')
      assert.isNull(ctx.body.pin)
      // The tx half is intact.
      assert.equal(ctx.body.height, 980165)
      assert.equal(ctx.body.vout.length, 2)
    })

    it('should treat a 503 (no pin provider yet) as unavailable too', async () => {
      sandbox.stub(uut.adapters.bch, 'getTransaction').resolves(paymentRelay)
      sandbox.stub(uut.useCases.ipfs, 'getPinByPayment')
        .rejects(statusError(503, 'No IPFS File Pin Service provider available yet. Try again in a few seconds.'))

      const ctx = mockCtx(PAYMENT_TXID)

      await uut.getTx(ctx)

      assert.equal(ctx.status, 200)
      assert.equal(ctx.body.pinLookup, 'unavailable')
      assert.include(ctx.body.pinError, 'No IPFS File Pin Service provider')
    })

    it('should fall back to the OP_RETURN payment lookup only after a definite claim miss', async () => {
      sandbox.stub(uut.adapters.bch, 'getTransaction').resolves(day1ClaimRelay)
      const pinStub = sandbox.stub(uut.useCases.ipfs, 'getPinByPayment')
      pinStub.onFirstCall().rejects(statusError(404, 'not found'))
      pinStub.onSecondCall().resolves(day1PinRecord)
      const claimStub = sandbox.stub(uut.useCases.ipfs, 'getPinByClaim')
        .rejects(statusError(404, `No pin claim has claim txid ${DAY1_CLAIM_TXID}.`))

      const ctx = mockCtx(DAY1_CLAIM_TXID)

      await uut.getTx(ctx)

      assert.equal(ctx.status, 200)
      assert.isTrue(claimStub.calledOnceWith({ txid: DAY1_CLAIM_TXID }))
      assert.equal(pinStub.callCount, 2)
      assert.deepEqual(pinStub.secondCall.args[0], { txid: DAY1_PAYMENT_TXID })
      assert.equal(ctx.body.pinLookup, 'found')
      assert.equal(ctx.body.pin.matchType, 'claim')
      assert.equal(ctx.body.pin.claimTxid, DAY1_CLAIM_TXID)
    })

    it('should not fall back to vin[0].txid when the claim OP_RETURN cannot be decoded', async () => {
      // A claim-shaped tx with a broken Lokad prefix. The old decoder returned
      // vin[0].txid here, which is not the payment; the new decoder returns
      // null and the route answers none-indexed without a second lookup.
      const brokenClaim = Object.assign({}, day1ClaimTx, {
        vout: [
          Object.assign({}, day1ClaimTx.vout[0], {
            scriptPubKey: Object.assign({}, day1ClaimTx.vout[0].scriptPubKey, {
              hex: day1ClaimTx.vout[0].scriptPubKey.hex.replace('6a0400510000', '6a0400510001')
            })
          }),
          day1ClaimTx.vout[1]
        ]
      })
      sandbox.stub(uut.adapters.bch, 'getTransaction').resolves({ status: 200, txData: [brokenClaim] })
      const pinStub = sandbox.stub(uut.useCases.ipfs, 'getPinByPayment')
      pinStub.rejects(statusError(404, 'not found'))
      sandbox.stub(uut.useCases.ipfs, 'getPinByClaim')
        .rejects(statusError(404, 'No pin claim has this claim txid.'))

      const ctx = mockCtx(DAY1_CLAIM_TXID)

      await uut.getTx(ctx)

      assert.equal(ctx.status, 200)
      assert.equal(pinStub.callCount, 1)
      assert.equal(ctx.body.pinLookup, 'none-indexed')
      assert.isNull(ctx.body.pin)
    })

    it('should answer none-indexed when the claim payment lookup finds no record', async () => {
      sandbox.stub(uut.adapters.bch, 'getTransaction').resolves(claimRelay)
      const pinStub = sandbox.stub(uut.useCases.ipfs, 'getPinByPayment')
      pinStub.rejects(statusError(404, 'No pin claim found for this payment txid.'))
      sandbox.stub(uut.useCases.ipfs, 'getPinByClaim')
        .rejects(statusError(404, 'No pin claim has this claim txid.'))

      const ctx = mockCtx(CLAIM_TXID)

      await uut.getTx(ctx)

      assert.equal(ctx.status, 200)
      assert.equal(pinStub.callCount, 2)
      assert.equal(ctx.body.pinLookup, 'none-indexed')
      assert.isNull(ctx.body.pin)
    })

    it('should degrade to unavailable when the claim payment lookup fails', async () => {
      sandbox.stub(uut.adapters.bch, 'getTransaction').resolves(claimRelay)
      const pinStub = sandbox.stub(uut.useCases.ipfs, 'getPinByPayment')
      pinStub.onFirstCall().rejects(statusError(404, 'not found'))
      pinStub.onSecondCall().rejects(statusError(502, 'request timed out'))
      sandbox.stub(uut.useCases.ipfs, 'getPinByClaim')
        .rejects(statusError(404, 'No pin claim has this claim txid.'))

      const ctx = mockCtx(CLAIM_TXID)

      await uut.getTx(ctx)

      assert.equal(ctx.status, 200)
      assert.equal(ctx.body.pinLookup, 'unavailable')
      assert.equal(ctx.body.pinError, 'request timed out')
      assert.equal(ctx.body.vout.length, 2)
    })

    it('should default to pin=1 when the context cannot answer a query string', async () => {
      sandbox.stub(uut.adapters.bch, 'getTransaction').resolves(paymentRelay)
      sandbox.stub(uut.useCases.ipfs, 'getPinByPayment').resolves(pinRecord)

      // A Koa context without a request URL throws from ctx.query.
      const ctx = context()
      ctx.params = { txid: PAYMENT_TXID }

      await uut.getTx(ctx)

      assert.equal(ctx.status, 200)
      assert.equal(ctx.body.pinLookup, 'found')
    })
  })

  describe('?pin=0 immutable variant', () => {
    it('should omit the linkage block and skip the pin lookup', async () => {
      sandbox.stub(uut.adapters.bch, 'getTransaction').resolves(paymentRelay)
      const pinStub = sandbox.stub(uut.useCases.ipfs, 'getPinByPayment').resolves(pinRecord)

      const ctx = mockCtx(PAYMENT_TXID, '?pin=0')

      await uut.getTx(ctx)

      assert.equal(ctx.status, 200)
      assert.isFalse(pinStub.called)
      assert.notProperty(ctx.body, 'pinLookup')
      assert.notProperty(ctx.body, 'pinIndexScope')
      assert.notProperty(ctx.body, 'pin')
      assert.equal(ctx.body.vout.length, 3)
    })

    it('should be strictly chain-derived: no feeSats and no vin[].valueSats', async () => {
      sandbox.stub(uut.adapters.bch, 'getTransaction').resolves(paymentRelay)

      const ctx = mockCtx(PAYMENT_TXID, '?pin=0')

      await uut.getTx(ctx)

      assert.equal(ctx.status, 200)
      // Provider-resolved fields are what made these bytes mutable.
      assert.notProperty(ctx.body, 'feeSats')
      assert.isTrue(ctx.body.vin.every(input => !Object.prototype.hasOwnProperty.call(input, 'valueSats')))

      // Chain-derived fields are all still there.
      assert.equal(ctx.body.txid, PAYMENT_TXID)
      assert.equal(ctx.body.height, 980165)
      assert.equal(ctx.body.totalOutSats, 474596)
      assert.equal(ctx.body.vout[0].valueSats, 546)
      assert.equal(ctx.body.vin[0].txid, paymentTx.vin[0].txid)
      assert.equal(ctx.body.vin[0].vout, 0)
      assert.equal(ctx.body.timestamp, 1796338944)
    })

    it('should keep vin[].valueSats and feeSats in the default variant', async () => {
      sandbox.stub(uut.adapters.bch, 'getTransaction').resolves(paymentRelay)
      sandbox.stub(uut.useCases.ipfs, 'getPinByPayment').resolves(pinRecord)

      const ctx = mockCtx(PAYMENT_TXID)

      await uut.getTx(ctx)

      assert.equal(ctx.body.feeSats, 283)
      assert.equal(ctx.body.vin[0].valueSats, 474879)
    })

    it('should serve the immutable Cache-Control header and a txid-only ETag (A7)', async () => {
      sandbox.stub(uut.adapters.bch, 'getTransaction').resolves(paymentRelay)

      const ctx = mockCtx(PAYMENT_TXID, '?pin=0')

      await uut.getTx(ctx)

      assert.equal(ctx.response.get('Cache-Control'), 'public, max-age=31536000, immutable')
      assert.equal(ctx.response.get('ETag'), `"${PAYMENT_TXID}"`)
    })
  })

  describe('cache headers (A7)', () => {
    it('should serve a 300s Cache-Control and a pin-keyed ETag by default', async () => {
      sandbox.stub(uut.adapters.bch, 'getTransaction').resolves(paymentRelay)
      sandbox.stub(uut.useCases.ipfs, 'getPinByPayment').resolves(pinRecord)

      const ctx = mockCtx(PAYMENT_TXID)

      await uut.getTx(ctx)

      assert.equal(ctx.response.get('Cache-Control'), 'public, max-age=300, stale-while-revalidate=86400')
      assert.equal(
        ctx.response.get('ETag'),
        `"${PAYMENT_TXID}:${pinRecord.recordTime}:pinned:true:true"`
      )
    })

    it('should not cache an unconfirmed tx', async () => {
      const unconfirmed = Object.assign({}, paymentTx)
      delete unconfirmed.height
      sandbox.stub(uut.adapters.bch, 'getTransaction').resolves({ status: 200, txData: [unconfirmed] })
      sandbox.stub(uut.useCases.ipfs, 'getPinByPayment').resolves(pinRecord)

      const ctx = mockCtx(PAYMENT_TXID)

      await uut.getTx(ctx)

      assert.equal(ctx.status, 200)
      assert.isNull(ctx.body.height)
      assert.equal(ctx.response.get('Cache-Control'), 'no-store')
    })

    it('should answer 304 when If-None-Match matches the ETag', async () => {
      sandbox.stub(uut.adapters.bch, 'getTransaction').resolves(paymentRelay)
      sandbox.stub(uut.useCases.ipfs, 'getPinByPayment').resolves(pinRecord)

      const ctx = mockCtx(PAYMENT_TXID)
      ctx.request.headers['if-none-match'] = `W/"${PAYMENT_TXID}:${pinRecord.recordTime}:pinned:true:true"`

      await uut.getTx(ctx)

      assert.equal(ctx.status, 304)
      assert.isNull(ctx.body)
      // Cache headers must survive the 304.
      assert.equal(ctx.response.get('Cache-Control'), 'public, max-age=300, stale-while-revalidate=86400')
    })

    it('should answer 200 when If-None-Match does not match', async () => {
      sandbox.stub(uut.adapters.bch, 'getTransaction').resolves(paymentRelay)
      sandbox.stub(uut.useCases.ipfs, 'getPinByPayment').resolves(pinRecord)

      const ctx = mockCtx(PAYMENT_TXID)
      ctx.request.headers['if-none-match'] = '"stale-etag"'

      await uut.getTx(ctx)

      assert.equal(ctx.status, 200)
      assert.equal(ctx.body.txid, PAYMENT_TXID)
    })
  })

  describe('errors: HTTP status == body.status, JSON envelope only', () => {
    it('should reject a malformed txid with 422 without calling the relay (A5)', async () => {
      const getTransaction = sandbox.stub(uut.adapters.bch, 'getTransaction').resolves(paymentRelay)

      const ctx = mockCtx('abc')

      await uut.getTx(ctx)

      assert.equal(ctx.status, 422)
      assert.deepEqual(ctx.body, {
        success: false,
        status: 422,
        code: 'TX_MALFORMED',
        message: 'txid must be a 64-character hex transaction ID.'
      })
      assert.isFalse(getTransaction.called)
      assert.equal(ctx.response.get('Cache-Control'), 'no-store')
    })

    it('should reject a missing txid with 422', async () => {
      const ctx = mockCtx(PAYMENT_TXID)
      delete ctx.params

      await uut.getTx(ctx)

      assert.equal(ctx.status, 422)
      assert.equal(ctx.body.status, ctx.status)
      assert.equal(ctx.body.success, false)
    })

    it('should map the relay "no such mempool" 422-in-200 to 404 (A5)', async () => {
      sandbox.stub(uut.adapters.bch, 'getTransaction').resolves({
        success: false,
        status: 422,
        message: 'No such mempool or blockchain transaction. Use gettransaction for wallet transactions.',
        endpoint: 'txData'
      })

      const ctx = mockCtx(PAYMENT_TXID)

      await uut.getTx(ctx)

      assert.equal(ctx.status, 404)
      assert.deepEqual(ctx.body, {
        success: false,
        status: 404,
        code: 'TX_NOT_FOUND',
        message: `Transaction ${PAYMENT_TXID} was not found on the BCH mainnet chain or in the mempool.`
      })
      assert.equal(ctx.response.get('Cache-Control'), 'no-store')
    })

    it('should map a relay 422 with an unrelated message to 502, not pass it through', async () => {
      sandbox.stub(uut.adapters.bch, 'getTransaction').resolves({
        success: false,
        status: 422,
        message: 'Request failed with status code 400',
        endpoint: 'txData'
      })

      const ctx = mockCtx(PAYMENT_TXID)

      await uut.getTx(ctx)

      assert.equal(ctx.status, 502)
      assert.deepEqual(ctx.body, {
        success: false,
        status: 502,
        code: 'PROVIDER_DID_NOT_ANSWER',
        message: `BCH data provider did not answer for txid ${PAYMENT_TXID}. Try again in a few seconds.`
      })
      assert.notInclude(ctx.body.message, 'Request failed')
    })

    it('should answer 502 when the wallet service has no provider yet', async () => {
      sandbox.stub(uut.adapters.bch, 'getTransaction')
        .rejects(new Error('No BCH Wallet Service provider available yet.'))

      const ctx = mockCtx(PAYMENT_TXID)

      await uut.getTx(ctx)

      assert.equal(ctx.status, 502)
      assert.equal(ctx.body.status, 502)
      assert.notInclude(ctx.body.message, 'No BCH Wallet Service provider')
    })

    it('should answer 502 on an empty relay document', async () => {
      sandbox.stub(uut.adapters.bch, 'getTransaction').resolves({
        success: false,
        message: 'request timed out',
        data: ''
      })

      const ctx = mockCtx(PAYMENT_TXID)

      await uut.getTx(ctx)

      assert.equal(ctx.status, 502)
      assert.equal(ctx.body.status, 502)
    })

    it('should answer 502 when the relay returns no txData array', async () => {
      sandbox.stub(uut.adapters.bch, 'getTransaction').resolves({ status: 200 })

      const ctx = mockCtx(PAYMENT_TXID)

      await uut.getTx(ctx)

      assert.equal(ctx.status, 502)
    })

    it('should answer 502 when the relay returns no document at all', async () => {
      sandbox.stub(uut.adapters.bch, 'getTransaction').resolves(null)

      const ctx = mockCtx(PAYMENT_TXID)

      await uut.getTx(ctx)

      assert.equal(ctx.status, 502)
      assert.equal(ctx.body.status, 502)
    })

    it('should answer 502 on an empty txData array', async () => {
      sandbox.stub(uut.adapters.bch, 'getTransaction').resolves({ status: 200, txData: [] })

      const ctx = mockCtx(PAYMENT_TXID)

      await uut.getTx(ctx)

      assert.equal(ctx.status, 502)
      assert.equal(ctx.body.status, 502)
    })

    it('should answer 502 when the relay reports a failure without a message', async () => {
      sandbox.stub(uut.adapters.bch, 'getTransaction').resolves({ success: false })

      const ctx = mockCtx(PAYMENT_TXID)

      await uut.getTx(ctx)

      assert.equal(ctx.status, 502)
      assert.equal(ctx.body.status, 502)
    })

    it('should answer 500 with the envelope on an unexpected error', async () => {
      sandbox.stub(uut.adapters.bch, 'getTransaction').resolves(paymentRelay)
      sandbox.stub(uut.useCases.ipfs, 'getPinByPayment').resolves(pinRecord)
      sandbox.stub(uut, 'cacheControlFor').throws(new Error('boom'))

      const ctx = mockCtx(PAYMENT_TXID)

      await uut.getTx(ctx)

      assert.equal(ctx.status, 500)
      assert.deepEqual(ctx.body, {
        success: false,
        status: 500,
        code: 'INTERNAL',
        message: 'Internal server error.'
      })
      assert.notInclude(ctx.body.message, 'boom')
    })
  })
})
