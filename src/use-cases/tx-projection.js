/*
  Pure projection of a raw BCH transaction document into the agent-parseable
  `tx` schema v1 served by GET /bch/tx/:txid (and its /tx/:txid alias).

  The input is the document `ipfs-bch-wallet-service` returns from its `txData`
  endpoint (bch-js `Transaction.get()`): a decoded tx with `vin[]` (resolved
  `address` + `value`, when available) and `vout[].scriptPubKey`
  (`{ asm, hex, type, addresses }`), plus `height`, `blockhash`,
  `confirmations`, `time`, `blocktime`, `size`, `version` and `locktime`.

  There is no I/O and no dependency here: every value is derived from the
  arguments, so the whole contract is assertable without a network or provider.

  Design notes. These are the schema promise; do not "improve" them without a
  schemaVersion bump:
  - `script_hex` is the contract (renamed from scriptPubKey.hex); `asm` is
    dropped, as are `vin[].scriptSig`, `vin[].scriptSig.hex` and the whole-tx
    `hex`. They are what makes the document cheap to parse and to transfer.
  - amounts are integer satoshis (`valueSats`), never BCH floats.
  - `pin` block keys mirror the pin-service record and results/final-map.json.
*/

export const SCHEMA_VERSION = 1
export const NETWORK = 'mainnet'
export const PIN_RECEIPT_BASE_URL = 'https://free-bch.fullstack.cash/ipfs/pin-by-payment/'

const SATS_PER_BCH = 1e8

// Convert a BCH amount (upstream ships floats) to integer satoshis. Returns
// null when there is no usable number, so a caller can tell "unknown" from
// "zero". Fixtures: 5.46e-06 -> 546, 4.7205e-03 -> 472050, 4.74879e-03 -> 474879.
export function bchToSats (value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return Math.round(value * SATS_PER_BCH)
}

// Trim and lowercase a txid, or null. Both the wallet service and the pin
// service are case-insensitive, but the documents we emit are normalized so
// clients can compare keys directly.
export function normalizeTxid (txid) {
  if (typeof txid !== 'string') return null
  const value = txid.trim().toLowerCase()
  return value || null
}

// Build the pin-receipt linkage block for a txid, or null when the record does
// not belong to that txid. `matchType` says which key matched: the payment
// txid itself, or the claim txid that names the payment in its OP_RETURN.
export function buildPinBlock (txid, pin) {
  if (!pin || typeof pin !== 'object') return null

  const query = normalizeTxid(txid)
  const paymentTxid = normalizeTxid(pin.paymentTxid) || normalizeTxid(pin.proofOfBurnTxid)
  const claimTxid = normalizeTxid(pin.claimTxid)

  let matchType = null
  if (paymentTxid && paymentTxid === query) matchType = 'payment'
  else if (claimTxid && claimTxid === query) matchType = 'claim'
  if (!matchType) return null

  const recordTime = firstNumber(pin.recordTime, pin.time)
  let recordedAt = null
  if (typeof pin.recordedAt === 'string') {
    recordedAt = pin.recordedAt
  } else if (recordTime !== null) {
    recordedAt = new Date(recordTime).toISOString()
  }

  return {
    matchType,
    paymentTxid,
    // Frozen PS010 key: the same value under the name the pin service and
    // final-map.json still use. Kept so a client can diff the two documents.
    proofOfBurnTxid: normalizeTxid(pin.proofOfBurnTxid) || paymentTxid,
    claimTxid,
    cid: firstString(pin.cid),
    pinStatus: firstString(pin.pinStatus),
    satsPaid: firstNumber(pin.satsPaid, pin.paid),
    payoutAddress: firstString(pin.payoutAddress),
    validClaim: firstBoolean(pin.validClaim),
    dataPinned: firstBoolean(pin.dataPinned, pin.pinned),
    filename: firstString(pin.filename),
    fileSize: firstNumber(pin.fileSize),
    recordedAt,
    receiptUrl: paymentTxid ? `${PIN_RECEIPT_BASE_URL}${paymentTxid}` : null
  }
}

/*
  Project a raw tx document into schema v1.

  options:
    txid       - the txid that was requested (fallback if the document omits it)
    pin        - the pin-service record backing this tx, or null
    pinLookup  - 'found' | 'not-pin-payment' | 'unavailable'. Defaults to
                 'found' when a pin block matched, else 'not-pin-payment'.
                 'unavailable' means the pin relay failed: the tx is still a
                 chain fact, so the document is returned without the pin block.
    pinError   - short reason, emitted only with pinLookup: 'unavailable'
    includePin - false for ?pin=0: omit pinLookup/pin entirely, so the
                 tx-only document is byte-identical forever (immutable cache).
*/
export function projectTx (rawTx = {}, options = {}) {
  const tx = rawTx && typeof rawTx === 'object' ? rawTx : {}
  const { pin = null, pinLookup = null, pinError = null, includePin = true } = options

  const txid = normalizeTxid(tx.txid) || normalizeTxid(options.txid) || ''

  const vin = Array.isArray(tx.vin) ? tx.vin.map(projectVin) : []
  const vout = Array.isArray(tx.vout)
    ? tx.vout.map(projectVout).sort((a, b) => a.n - b.n)
    : []

  const totalOutSats = vout.reduce((sum, out) => sum + out.valueSats, 0)
  const inputValuesKnown = vin.every(input => input.valueSats !== null)
  const feeSats = inputValuesKnown
    ? vin.reduce((sum, input) => sum + input.valueSats, 0) - totalOutSats
    : null

  const timestamp = firstNumber(tx.time, tx.blocktime)

  const doc = {
    schemaVersion: SCHEMA_VERSION,
    success: true,
    network: NETWORK,
    txid,
    height: firstNumber(tx.height),
    blockhash: firstString(tx.blockhash),
    confirmations: firstNumber(tx.confirmations) || 0,
    timestamp,
    timestampIso: timestamp === null ? null : new Date(timestamp * 1000).toISOString(),
    size: firstNumber(tx.size),
    version: firstNumber(tx.version),
    locktime: firstNumber(tx.locktime),
    totalOutSats,
    feeSats,
    vin,
    vout
  }

  if (!includePin) return doc

  const pinBlock = buildPinBlock(txid, pin)
  let resolvedLookup = 'not-pin-payment'
  if (pinLookup === 'unavailable') resolvedLookup = 'unavailable'
  else if (pinBlock) resolvedLookup = 'found'

  doc.pinLookup = resolvedLookup
  doc.pin = resolvedLookup === 'found' ? pinBlock : null
  if (resolvedLookup === 'unavailable' && pinError) {
    doc.pinError = String(pinError)
  }

  return doc
}

/*
  ETag for this document. The immutable variant (?pin=0) keys on the txid
  alone, so an edge can dedupe it forever. The default variant also keys on the
  pin record time, so a pin moving (pending -> pinned) invalidates it.
*/
export function txEtag (txid, pin, includePin = true) {
  const id = normalizeTxid(txid) || ''
  if (!includePin) return `"${id}"`

  const recordTime = pin && typeof pin === 'object'
    ? firstNumber(pin.recordTime, pin.time)
    : null

  return `"${id}:${recordTime === null ? 'none' : recordTime}"`
}

// Inputs of the projected document: no scriptSig, no asm, no raw hex.
function projectVin (input = {}) {
  return {
    txid: normalizeTxid(input.txid),
    vout: firstNumber(input.vout) || 0,
    address: firstString(input.address),
    valueSats: bchToSats(input.value)
  }
}

// Outputs of the projected document. `script_hex` is the contract; a nulldata
// output has no address, so `address` is null rather than omitted.
function projectVout (output = {}) {
  const spk = output.scriptPubKey && typeof output.scriptPubKey === 'object'
    ? output.scriptPubKey
    : {}
  const addresses = Array.isArray(spk.addresses) ? spk.addresses : []
  const valueSats = bchToSats(output.value)

  return {
    n: firstNumber(output.n) || 0,
    valueSats: valueSats === null ? 0 : valueSats,
    type: firstString(spk.type),
    script_hex: firstString(spk.hex),
    address: firstString(addresses[0])
  }
}

// First argument that is a finite number, else null. Spelled out (rather than
// ?? ) because these upstream documents mix null, absent and string values.
function firstNumber (...values) {
  for (const value of values) {
    if (typeof value === 'number' && Number.isFinite(value)) return value
  }
  return null
}

function firstString (...values) {
  for (const value of values) {
    if (typeof value === 'string' && value) return value
  }
  return null
}

function firstBoolean (...values) {
  for (const value of values) {
    if (typeof value === 'boolean') return value
  }
  return null
}
