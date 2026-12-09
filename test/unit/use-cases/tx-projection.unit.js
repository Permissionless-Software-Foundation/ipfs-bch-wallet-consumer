/*
  Unit tests for the pure tx projection used by the tx JSON route
  (GET /bch/tx/:txid). No I/O: the fixture documents are the shapes the wallet
  service returns, and the expected values were verified live against block
  980165.
*/

// Public npm libraries
import { assert } from 'chai'

// Local support libraries
import { projectTx, buildPinBlock, txEtag, bchToSats, normalizeTxid } from '../../../src/use-cases/tx-projection.js'
import {
  paymentTx,
  claimTx,
  pinRecord,
  PAYMENT_TXID,
  CLAIM_TXID,
  PAYMENT_ADDRESS,
  CID
} from '../mocks/tx-fixtures.js'

describe('#tx-projection', () => {
  describe('#bchToSats', () => {
    it('should convert BCH floats from the relay into integer satoshis', () => {
      assert.equal(bchToSats(5.46e-06), 546)
      assert.equal(bchToSats(0.00002), 2000)
      assert.equal(bchToSats(0.0047205), 472050)
      assert.equal(bchToSats(0.00474879), 474879)
      assert.equal(bchToSats(0), 0)
    })

    it('should return null for a missing or non-numeric value', () => {
      assert.isNull(bchToSats(undefined))
      assert.isNull(bchToSats(null))
      assert.isNull(bchToSats('0.001'))
      assert.isNull(bchToSats(NaN))
    })
  })

  describe('#normalizeTxid', () => {
    it('should trim and lowercase, and reject non-strings', () => {
      assert.equal(normalizeTxid(`  ${PAYMENT_TXID.toUpperCase()} `), PAYMENT_TXID)
      assert.isNull(normalizeTxid(''))
      assert.isNull(normalizeTxid(undefined))
    })
  })

  describe('#projectTx payment fixture', () => {
    it('should project the payment tx into schema v1', () => {
      const doc = projectTx(paymentTx)

      assert.equal(doc.schemaVersion, 1)
      assert.isTrue(doc.success)
      assert.equal(doc.network, 'mainnet')
      assert.equal(doc.txid, PAYMENT_TXID)
      assert.equal(doc.height, 980165)
      assert.equal(doc.blockhash, paymentTx.blockhash)
      assert.equal(doc.confirmations, 784)
      assert.equal(doc.timestamp, 1796338944)
      assert.equal(doc.timestampIso, '2026-12-03T23:02:24.000Z')
      assert.equal(doc.size, 259)
      assert.equal(doc.version, 2)
      assert.equal(doc.locktime, 0)
      assert.equal(doc.totalOutSats, 474596)
      assert.equal(doc.feeSats, 283)
      assert.deepEqual(doc.vin, [{
        txid: 'ff100463716816dbea3d034cea2d3205629359de2be79eedb8836b6f5e3a5d25',
        vout: 0,
        address: 'bitcoincash:qzm2gcvptzr8kwyauztxep5p2sh5qqawzggdq90tqr',
        valueSats: 474879
      }])
      assert.deepEqual(doc.vout[0], {
        n: 0,
        valueSats: 546,
        type: 'pubkeyhash',
        script_hex: '76a914efb0b43fb6c6afb927cdb90e98409acdec16e12f88ac',
        address: PAYMENT_ADDRESS
      })
      assert.equal(doc.vout[1].valueSats, 2000)
      assert.equal(doc.vout[2].valueSats, 472050)
      assert.equal(doc.pinLookup, 'not-pin-payment')
      assert.isNull(doc.pin)
    })

    it('should emit only integer satoshi amounts', () => {
      const doc = projectTx(paymentTx)

      assert.isTrue(doc.vin.every(input => Number.isInteger(input.valueSats)))
      assert.isTrue(doc.vout.every(out => Number.isInteger(out.valueSats)))
      assert.isTrue(Number.isInteger(doc.totalOutSats))
      assert.isTrue(Number.isInteger(doc.feeSats))
    })

    it('should drop asm, scriptSig and the whole-tx hex (no bloat)', () => {
      const json = JSON.stringify(projectTx(paymentTx))

      assert.notInclude(json, '"asm"')
      assert.notInclude(json, 'scriptSig')
      assert.notInclude(json, '"hex"')
      assert.notInclude(json, 'isValidSlp')
      assert.notInclude(json, '"reqSigs"')
    })

    it('should sort vout by n ascending and preserve n', () => {
      const shuffled = Object.assign({}, paymentTx, {
        vout: [paymentTx.vout[2], paymentTx.vout[0], paymentTx.vout[1]]
      })

      const doc = projectTx(shuffled)

      assert.deepEqual(doc.vout.map(out => out.n), [0, 1, 2])
      // The input document must not be mutated.
      assert.equal(paymentTx.vout[0].n, 0)
    })

    it('should project an unconfirmed tx with null block fields', () => {
      const unconfirmed = Object.assign({}, paymentTx)
      delete unconfirmed.height
      delete unconfirmed.blockhash
      delete unconfirmed.time
      delete unconfirmed.blocktime
      delete unconfirmed.confirmations

      const doc = projectTx(unconfirmed)

      assert.isNull(doc.height)
      assert.isNull(doc.blockhash)
      assert.equal(doc.confirmations, 0)
      assert.isNull(doc.timestamp)
      assert.isNull(doc.timestampIso)
      // Inputs are still resolvable, so the fee is still computed.
      assert.equal(doc.feeSats, 283)
    })

    it('should return a null fee when an input value is unknown', () => {
      const unknownInput = Object.assign({}, paymentTx, {
        vin: [{ txid: paymentTx.vin[0].txid, vout: 0 }]
      })

      const doc = projectTx(unknownInput)

      assert.isNull(doc.vin[0].valueSats)
      assert.isNull(doc.vin[0].address)
      assert.isNull(doc.feeSats)
      assert.equal(doc.totalOutSats, 474596)
    })

    it('should tolerate a document with no inputs or outputs', () => {
      const doc = projectTx({ txid: PAYMENT_TXID })

      assert.deepEqual(doc.vin, [])
      assert.deepEqual(doc.vout, [])
      assert.equal(doc.totalOutSats, 0)
      assert.equal(doc.feeSats, 0)
      assert.isNull(doc.height)
    })

    it('should tolerate sparse vin/vout entries', () => {
      const doc = projectTx({
        txid: PAYMENT_TXID,
        vin: [undefined],
        vout: [undefined]
      })

      assert.deepEqual(doc.vin, [{ txid: null, vout: 0, address: null, valueSats: null }])
      assert.deepEqual(doc.vout, [{ n: 0, valueSats: 0, type: null, script_hex: null, address: null }])
    })

    it('should tolerate a non-object document', () => {
      const doc = projectTx(null, { txid: PAYMENT_TXID })

      assert.equal(doc.txid, PAYMENT_TXID)
      assert.deepEqual(doc.vout, [])
    })

    it('should emit an empty txid when the document has none', () => {
      assert.equal(projectTx({}).txid, '')
    })
  })

  describe('#projectTx claim fixture', () => {
    it('should expose the OP_RETURN as script_hex on vout 0, with a null address', () => {
      const doc = projectTx(claimTx)

      assert.equal(doc.totalOutSats, 471550)
      assert.equal(doc.feeSats, 500)
      assert.equal(doc.vout[0].type, 'nulldata')
      assert.equal(doc.vout[0].valueSats, 0)
      assert.isNull(doc.vout[0].address)
      assert.match(doc.vout[0].script_hex, /^6a0400510000/)
    })
  })

  describe('#pin linkage block', () => {
    it('should report matchType payment when the payment txid was asked for', () => {
      const doc = projectTx(paymentTx, { pin: pinRecord })

      assert.equal(doc.pinLookup, 'found')
      assert.deepEqual(doc.pin, {
        matchType: 'payment',
        paymentTxid: PAYMENT_TXID,
        proofOfBurnTxid: PAYMENT_TXID,
        claimTxid: CLAIM_TXID,
        cid: CID,
        pinStatus: 'pinned',
        satsPaid: 546,
        payoutAddress: PAYMENT_ADDRESS,
        validClaim: true,
        dataPinned: true,
        filename: 'c8-paid-trial.txt',
        fileSize: 49,
        recordedAt: '2026-12-03T22:50:42.161Z',
        receiptUrl: `https://free-bch.fullstack.cash/ipfs/pin-by-payment/${PAYMENT_TXID}`
      })
    })

    it('should report matchType claim when the claim txid was asked for', () => {
      const doc = projectTx(claimTx, { pin: pinRecord })

      assert.equal(doc.pinLookup, 'found')
      assert.equal(doc.pin.matchType, 'claim')
      assert.equal(doc.pin.claimTxid, CLAIM_TXID)
    })

    it('should report not-pin-payment when no record was found', () => {
      const doc = projectTx(paymentTx, { pin: null })

      assert.equal(doc.pinLookup, 'not-pin-payment')
      assert.isNull(doc.pin)
      assert.notProperty(doc, 'pinError')
    })

    it('should ignore a record that belongs to another txid', () => {
      const other = Object.assign({}, pinRecord, {
        paymentTxid: CLAIM_TXID,
        proofOfBurnTxid: CLAIM_TXID,
        claimTxid: 'a'.repeat(64)
      })

      const doc = projectTx(paymentTx, { pin: other })

      assert.equal(doc.pinLookup, 'not-pin-payment')
      assert.isNull(doc.pin)
    })

    it('should degrade to unavailable instead of failing the document', () => {
      const doc = projectTx(claimTx, {
        pin: null,
        pinLookup: 'unavailable',
        pinError: 'request timed out'
      })

      assert.isTrue(doc.success)
      assert.equal(doc.pinLookup, 'unavailable')
      assert.isNull(doc.pin)
      assert.equal(doc.pinError, 'request timed out')
      // The tx half is untouched by the pin outage.
      assert.equal(doc.vout.length, 2)
      assert.equal(doc.height, 980165)
    })

    it('should omit the linkage block entirely for ?pin=0', () => {
      const doc = projectTx(paymentTx, { pin: pinRecord, includePin: false })

      assert.notProperty(doc, 'pinLookup')
      assert.notProperty(doc, 'pin')
      assert.equal(doc.vout.length, 3)
    })

    it('should derive recordedAt from recordTime when the record omits it', () => {
      const record = Object.assign({}, pinRecord)
      delete record.recordedAt

      const doc = projectTx(paymentTx, { pin: record })

      assert.equal(doc.pin.recordedAt, new Date(pinRecord.recordTime).toISOString())
    })

    it('should tolerate a record with sparse fields', () => {
      const sparse = { paymentTxid: PAYMENT_TXID }

      const block = buildPinBlock(PAYMENT_TXID, sparse)

      assert.equal(block.matchType, 'payment')
      assert.equal(block.proofOfBurnTxid, PAYMENT_TXID)
      assert.isNull(block.claimTxid)
      assert.isNull(block.cid)
      assert.isNull(block.pinStatus)
      assert.isNull(block.satsPaid)
      assert.isNull(block.dataPinned)
      assert.isNull(block.fileSize)
      assert.isNull(block.recordedAt)
    })

    it('should fall back to the frozen proofOfBurnTxid key for the payment txid', () => {
      const record = {
        proofOfBurnTxid: PAYMENT_TXID,
        paid: 546,
        pinned: true
      }

      const block = buildPinBlock(PAYMENT_TXID, record)

      assert.equal(block.matchType, 'payment')
      assert.equal(block.paymentTxid, PAYMENT_TXID)
      assert.equal(block.satsPaid, 546)
      assert.isTrue(block.dataPinned)
    })

    it('should return no block without a record or txid', () => {
      assert.isNull(buildPinBlock(PAYMENT_TXID, null))
      assert.isNull(buildPinBlock('', pinRecord))
    })

    it('should omit the receipt URL when the record omits the payment txid', () => {
      const block = buildPinBlock(CLAIM_TXID, { claimTxid: CLAIM_TXID })

      assert.equal(block.matchType, 'claim')
      assert.isNull(block.paymentTxid)
      assert.isNull(block.receiptUrl)
    })
  })

  describe('#txEtag', () => {
    it('should key the immutable variant on the txid alone', () => {
      assert.equal(txEtag(PAYMENT_TXID, pinRecord, false), `"${PAYMENT_TXID}"`)
    })

    it('should key the default variant on the pin record time', () => {
      assert.equal(
        txEtag(PAYMENT_TXID, pinRecord, true),
        `"${PAYMENT_TXID}:${pinRecord.recordTime}"`
      )
    })

    it('should use none when no pin record time is available', () => {
      assert.equal(txEtag(PAYMENT_TXID, null, true), `"${PAYMENT_TXID}:none"`)
      assert.equal(txEtag(PAYMENT_TXID, {}, true), `"${PAYMENT_TXID}:none"`)
      assert.equal(txEtag(PAYMENT_TXID, 'not-a-record', true), `"${PAYMENT_TXID}:none"`)
    })

    it('should fall back to a quoted empty id for a missing txid', () => {
      assert.equal(txEtag(undefined, null, false), '""')
    })
  })
})
