/*
  Validation helper for public /ipfs routes that take a BCH transaction ID in
  the URL path.

  The txid is relayed over IPFS to the selected ipfs-file-pin-service, and the
  pin-service uses it as a database lookup key (the payment txid that bought a
  pin). Reject obvious garbage here so it never reaches the provider.

  A BCH txid is the hex-encoded, byte-reversed double-SHA256 of the transaction,
  so it is always exactly 64 lowercase hex characters. The pin-service
  normalizes case itself (a pasted UPPERCASE txid must resolve), so uppercase is
  accepted here; only values that cannot be a txid are rejected.
*/

const TXID_REGEX = /^[0-9a-f]{64}$/i

// Throw a 422 error if the txid path parameter is missing or malformed.
export function validateTxidParam (txid) {
  if (!txid || typeof txid !== 'string') {
    throw badRequest('txid must be a non-empty string.')
  }

  if (!TXID_REGEX.test(txid)) {
    throw badRequest('txid must be a 64-character hex transaction ID.')
  }

  return true
}

function badRequest (message) {
  const err = new Error(message)
  err.status = 422
  return err
}
