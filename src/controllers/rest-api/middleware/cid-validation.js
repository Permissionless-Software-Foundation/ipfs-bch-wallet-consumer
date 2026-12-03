/*
  Validation helper for public /ipfs routes that take a CID in the URL path.

  The CID is relayed over IPFS to the selected ipfs-file-pin-service, and the
  pin-service uses it as a database lookup key. Reject obvious garbage here so
  it never reaches the provider.

  The check is deliberately permissive: it only rejects values that cannot be a
  CID (empty, non-string, whitespace, or absurd length) instead of trying to
  re-implement the multiformats CID grammar. A CIDv0 is 46 characters and a
  CIDv1 is 59, so anything longer than 128 characters is not a CID.
*/

const MAX_CID_LENGTH = 128
const WHITESPACE_REGEX = /\s/

// Throw a 422 error if the CID path parameter is missing or malformed.
export function validateCidParam (cid) {
  if (!cid || typeof cid !== 'string') {
    throw badRequest('cid must be a non-empty string.')
  }

  if (cid.length > MAX_CID_LENGTH || WHITESPACE_REGEX.test(cid)) {
    throw badRequest('cid is not a valid IPFS CID.')
  }

  return true
}

function badRequest (message) {
  const err = new Error(message)
  err.status = 422
  return err
}
