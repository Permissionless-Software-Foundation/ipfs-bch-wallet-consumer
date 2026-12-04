/*
  Auth helper for runtime provider switching.

  POST /ipfs/provider changes which ipfs-file-pin-service this consumer proxies
  ALL pin operations to. On a public/shared consumer an unauthenticated caller
  could flip the provider and break every user of the node (griefing), so the
  route is latched shut by default and only unlocked by an operator token:

  - IPFS_PROVIDER_ADMIN_TOKEN unset/empty -> the switch is disabled (403).
  - Token set, caller presents it (x-provider-admin-token header or
    `Authorization: Bearer <token>`) -> the switch is allowed.
  - Token set, caller missing/incorrect -> 401, and no state is mutated.

  The token comparison is a constant-time comparison of SHA-256 digests, so
  neither the content nor the length of the configured token leaks via timing.
*/

import crypto from 'crypto'

// Header a caller can use to present the admin token.
const ADMIN_TOKEN_HEADER = 'x-provider-admin-token'

// Message shown when the route is latched shut (no token configured).
const DISABLED_MESSAGE =
  'provider switching disabled — set IPFS_PROVIDER_ADMIN_TOKEN'

// Message shown for a missing or incorrect token. Deliberately identical for
// both cases so the response cannot be used to probe token validity.
const UNAUTHORIZED_MESSAGE = 'invalid or missing provider admin token'

// Normalize a token value. Anything that is not a string, or that is empty
// after trimming, counts as 'not set'.
function normalizeToken (token) {
  return typeof token === 'string' ? token.trim() : ''
}

// Constant-time token comparison. Both inputs are normalized first, then
// hashed to fixed-length digests so the comparison takes the same time
// regardless of the length or content of either token.
function tokensMatch (presented, configured) {
  const presentedToken = normalizeToken(presented)
  const configuredToken = normalizeToken(configured)

  // An empty presented token never matches. This is not sensitive: it says
  // nothing about the configured token.
  if (!presentedToken) return false

  const presentedDigest = crypto
    .createHash('sha256')
    .update(presentedToken)
    .digest()
  const configuredDigest = crypto
    .createHash('sha256')
    .update(configuredToken)
    .digest()

  // Both digests are 32 bytes, so timingSafeEqual() never throws and runs in
  // constant time.
  return crypto.timingSafeEqual(presentedDigest, configuredDigest)
}

// Read a request header in a way that works with a real Koa context and with
// the lightweight mock context used by the unit tests.
function readHeader (ctx, name) {
  if (ctx && typeof ctx.get === 'function') {
    const value = ctx.get(name)
    if (value) return value
  }

  const headers =
    (ctx && ctx.request && (ctx.request.headers || ctx.request.header)) || {}

  // Node lower-cases incoming header names, but the mock context does not.
  const lowerName = name.toLowerCase()
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === lowerName) return headers[key]
  }

  return null
}

// Extract the token the caller presented, if any.
function getPresentedToken (ctx) {
  const headerToken = readHeader(ctx, ADMIN_TOKEN_HEADER)
  if (headerToken) return normalizeToken(headerToken)

  const authHeader = readHeader(ctx, 'authorization')
  if (!authHeader) return null

  const parts = String(authHeader).trim().split(/\s+/)
  if (parts.length !== 2) return null
  if (!/^Bearer$/i.test(parts[0])) return null

  return normalizeToken(parts[1])
}

// True when the operator has enabled runtime provider switching.
function isProviderSwitchEnabled (configuredToken) {
  return normalizeToken(configuredToken) !== ''
}

// Decide whether a provider switch request may proceed.
//
// Returns { ok: true } on success, or { ok: false, status, message } where
// status is the HTTP status to answer with. The caller must not mutate any
// state when ok is false.
function authorizeProviderSwitch (ctx, configuredToken) {
  // Default-deny. This is the protective latching for public deployments.
  if (!isProviderSwitchEnabled(configuredToken)) {
    return { ok: false, status: 403, message: DISABLED_MESSAGE }
  }

  const presented = getPresentedToken(ctx)

  // Token configured but no usable credential supplied.
  if (!presented) {
    return { ok: false, status: 401, message: UNAUTHORIZED_MESSAGE }
  }

  if (!tokensMatch(presented, configuredToken)) {
    return { ok: false, status: 401, message: UNAUTHORIZED_MESSAGE }
  }

  return { ok: true }
}

export {
  ADMIN_TOKEN_HEADER,
  DISABLED_MESSAGE,
  UNAUTHORIZED_MESSAGE,
  normalizeToken,
  tokensMatch,
  getPresentedToken,
  isProviderSwitchEnabled,
  authorizeProviderSwitch
}

export default authorizeProviderSwitch
