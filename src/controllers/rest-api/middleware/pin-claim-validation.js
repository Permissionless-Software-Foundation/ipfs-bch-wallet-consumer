/*
  Validation helpers for the public /ipfs/pin-claim relay.

  Every call to that route costs the ipfs-file-pin-service a three second
  sleep plus two chain fetches, so malformed requests must be rejected here,
  before they are relayed.
*/

// A BCH transaction ID is a 32-byte hash, rendered as 64 hex characters.
// Legacy proof-of-burn txids are also 64-hex, so this is backward compatible.
const TXID_REGEX = /^[0-9a-fA-F]{64}$/

// Required string fields relayed to the pin-service. The payment reference is
// validated separately because it must also look like a txid.
const REQUIRED_STRINGS = ['cid', 'claimTxid', 'filename', 'address']

// Throw a 422 error if the pin-claim body is missing or malformed.
export function validatePinClaimBody (body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw badRequest('Request body must be a JSON object.')
  }

  // `paymentTxid` is the PS010 v2 canonical input name. `proofOfBurnTxid` is
  // accepted as a legacy alias; the pin-service wire key stays the latter.
  const paymentTxid = body.paymentTxid || body.proofOfBurnTxid

  if (
    !paymentTxid ||
    typeof paymentTxid !== 'string' ||
    !TXID_REGEX.test(paymentTxid)
  ) {
    throw badRequest(
      'paymentTxid (or legacy proofOfBurnTxid) must be a 64-character hex transaction ID.'
    )
  }

  for (const field of REQUIRED_STRINGS) {
    const value = body[field]
    if (!value || typeof value !== 'string') {
      throw badRequest(`${field} must be a non-empty string.`)
    }
  }

  return true
}

function badRequest (message) {
  const err = new Error(message)
  err.status = 422
  return err
}
