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
  - an unknown amount is `null`, never `0`: a null total or fee is honest, a
    partial sum is not.
  - `pin` block keys mirror the pin-service record and results/final-map.json.
*/

export const SCHEMA_VERSION = 1
export const NETWORK = 'mainnet'
export const PIN_RECEIPT_BASE_URL = 'https://free-bch.fullstack.cash/ipfs/pin-by-payment/'
// The pin receipt index is one operator's view. A negative from it says "no
// receipt in this index", not "this tx is not a pin payment".
export const PIN_INDEX_SCOPE = 'single-operator'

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
    pinLookup  - 'found' | 'none-indexed' | 'unavailable'. Defaults to 'found'
                 when a pin block matched, else 'none-indexed'. 'none-indexed'
                 is a negative from one operator's receipt index (see
                 pinIndexScope), not a proof that the tx is not a pin payment.
                 'unavailable' means the pin relay failed: the tx is still a
                 chain fact, so the document is returned without the pin block.
    pinError   - short reason, emitted only with pinLookup: 'unavailable'
    includePin - false for ?pin=0: omit pinLookup/pin/pinIndexScope entirely.
    chainOnly  - true for ?pin=0: emit only chain-derived fields. `vin[]` omits
                 `valueSats` (prevout amounts are resolved by the wallet
                 service and a retry can fill them in) and the document omits
                 `feeSats`, so the bytes are immutable by construction.
                 Defaults to !includePin.
*/
export function projectTx (rawTx = {}, options = {}) {
  const tx = rawTx && typeof rawTx === 'object' ? rawTx : {}
  const { pin = null, pinLookup = null, pinError = null, includePin = true } = options
  const chainOnly = options.chainOnly === undefined
    ? !includePin
    : options.chainOnly === true

  const txid = normalizeTxid(tx.txid) || normalizeTxid(options.txid) || ''

  const vin = Array.isArray(tx.vin)
    ? tx.vin.map(input => projectVin(input, chainOnly))
    : []
  const vout = Array.isArray(tx.vout)
    ? tx.vout.map(projectVout).sort((a, b) => a.n - b.n)
    : []

  // A partial sum is worse than null: one unknown output value makes the whole
  // total unknown, and an unknown total makes the fee unknown.
  const outputValuesKnown = vout.every(out => Number.isInteger(out.valueSats))
  const totalOutSats = outputValuesKnown
    ? vout.reduce((sum, out) => sum + out.valueSats, 0)
    : null

  // The fee needs every output value and every resolved input value. Never 0
  // for "unknown". In chain-only mode there are no resolved input values.
  const inputValuesKnown = !chainOnly &&
    vin.every(input => Number.isInteger(input.valueSats))
  const feeSats = inputValuesKnown && totalOutSats !== null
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
    // Unknown stays null. A real mempool tx that upstream reports as 0 stays
    // 0; null is not evidence of the mempool.
    confirmations: firstNumber(tx.confirmations),
    timestamp,
    timestampIso: timestamp === null ? null : new Date(timestamp * 1000).toISOString(),
    // Both raw chain values, alongside the canonical `timestamp` above.
    time: firstNumber(tx.time),
    blocktime: firstNumber(tx.blocktime),
    size: firstNumber(tx.size),
    version: firstNumber(tx.version),
    locktime: firstNumber(tx.locktime),
    totalOutSats,
    ...(chainOnly ? {} : { feeSats }),
    vin,
    vout
  }

  if (!includePin) return doc

  const pinBlock = buildPinBlock(txid, pin)
  let resolvedLookup = 'none-indexed'
  if (pinLookup === 'unavailable') resolvedLookup = 'unavailable'
  else if (pinBlock) resolvedLookup = 'found'

  doc.pinLookup = resolvedLookup
  // The scope of the negative: 'single-operator' means one operator's receipt
  // index was searched and had no record. An entry that aged out would also
  // answer 'none-indexed', so it is not a claim about the chain.
  doc.pinIndexScope = resolvedLookup === 'none-indexed' ? PIN_INDEX_SCOPE : null
  doc.pin = resolvedLookup === 'found' ? pinBlock : null
  if (resolvedLookup === 'unavailable' && pinError) {
    doc.pinError = String(pinError)
  }

  return doc
}

/*
  ETag for this document.

  The chain-only variant (?pin=0) keys on the txid alone: it is chain-derived by
  construction (no provider-resolved input values, no fee), so those bytes
  never change and an edge can dedupe them forever.

  The default variant keys on the fields a client branches on - recordTime,
  pinStatus, dataPinned, validClaim - so a pin moving (pending -> pinned) or a
  claim being re-validated invalidates it. 'none' stands in for an unknown or
  absent piece; a document with no pin record at all is `<txid>:none`.
*/
export function txEtag (txid, pin, includePin = true) {
  const id = normalizeTxid(txid) || ''
  if (!includePin) return `"${id}"`

  if (!pin || typeof pin !== 'object') return `"${id}:none"`

  const recordTime = firstNumber(pin.recordTime, pin.time)
  const parts = [
    recordTime === null ? 'none' : String(recordTime),
    etagToken(firstString(pin.pinStatus)),
    etagToken(firstBoolean(pin.dataPinned, pin.pinned)),
    etagToken(firstBoolean(pin.validClaim))
  ]

  return `"${id}:${parts.join(':')}"`
}

// Inputs of the projected document: no scriptSig, no asm, no raw hex.
function projectVin (input = {}, chainOnly = false) {
  const vin = {
    txid: normalizeTxid(input.txid),
    vout: firstNumber(input.vout) || 0,
    address: firstString(input.address)
  }

  // Prevout values are resolved by the wallet service from a provider, so a
  // retry can turn null into a number. They are therefore not chain facts and
  // do not belong in the immutable (?pin=0) variant.
  if (!chainOnly) vin.valueSats = bchToSats(input.value)

  return vin
}

// Outputs of the projected document. `script_hex` is the contract; a nulldata
// output has no address, so `address` is null rather than omitted. The value
// comes from the tx itself, so it stays in the chain-only variant - as null
// when it is unknown, never as 0.
function projectVout (output = {}) {
  const spk = output.scriptPubKey && typeof output.scriptPubKey === 'object'
    ? output.scriptPubKey
    : {}
  const addresses = Array.isArray(spk.addresses) ? spk.addresses : []

  return {
    n: firstNumber(output.n) || 0,
    valueSats: bchToSats(output.value),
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

// One ETag component: a stable string, with 'none' for an unknown value.
function etagToken (value) {
  return value === null ? 'none' : String(value)
}
