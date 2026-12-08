/*
  Unit tests for the txid path-parameter validation helper.
*/

import { assert } from 'chai'

import { validateTxidParam } from '../../../../../src/controllers/rest-api/middleware/txid-validation.js'

const TXID = '52dd6c80fbdc93c79b2421fe3cb5e610f9ab41da629acc5fdf2943776445f6a9'

describe('#txid-validation', () => {
  it('should accept a 64-character hex txid', () => {
    assert.isTrue(validateTxidParam(TXID))
  })

  it('should accept an UPPERCASE txid', () => {
    assert.isTrue(validateTxidParam(TXID.toUpperCase()))
  })

  it('should reject a missing txid with a 422', () => {
    try {
      validateTxidParam()
      assert.fail('Unexpected result')
    } catch (err) {
      assert.equal(err.status, 422)
      assert.include(err.message, 'txid must be a non-empty string.')
    }
  })

  it('should reject a non-string txid with a 422', () => {
    try {
      validateTxidParam(12345)
      assert.fail('Unexpected result')
    } catch (err) {
      assert.equal(err.status, 422)
      assert.include(err.message, 'txid must be a non-empty string.')
    }
  })

  it('should reject a 63-character txid with a 422', () => {
    try {
      validateTxidParam(TXID.slice(1))
      assert.fail('Unexpected result')
    } catch (err) {
      assert.equal(err.status, 422)
      assert.include(err.message, '64-character hex')
    }
  })

  it('should reject a 65-character txid with a 422', () => {
    try {
      validateTxidParam(`${TXID}0`)
      assert.fail('Unexpected result')
    } catch (err) {
      assert.equal(err.status, 422)
      assert.include(err.message, '64-character hex')
    }
  })

  it('should reject a non-hex txid with a 422', () => {
    try {
      validateTxidParam('g'.repeat(64))
      assert.fail('Unexpected result')
    } catch (err) {
      assert.equal(err.status, 422)
      assert.include(err.message, '64-character hex')
    }
  })

  it('should reject a txid with a trailing space with a 422', () => {
    try {
      validateTxidParam(`${TXID} `)
      assert.fail('Unexpected result')
    } catch (err) {
      assert.equal(err.status, 422)
      assert.include(err.message, '64-character hex')
    }
  })
})
