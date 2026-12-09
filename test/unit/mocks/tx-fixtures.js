/*
  Fixtures shared by the tx JSON route tests.

  Shapes are the documents ipfs-bch-wallet-service returns from `txData`
  (bch-js `Transaction.get()`), verified live against both txids in block
  980165. Values are the real ones from the PS010 v2 payment/claim pair; the
  long hex blobs (scriptSig, OP_RETURN tail, whole-tx hex) are abbreviated,
  because the route never emits them.
*/

export const PAYMENT_TXID = '52dd6c80fbdc93c79b2421fe3cb5e610f9ab41da629acc5fdf2943776445f6a9'
export const CLAIM_TXID = 'f7883287aac6eb6e4158b5ccd5032b1c3a94eff2a877d4a7ba1429f595f94bad'
export const PAYMENT_ADDRESS = 'bitcoincash:qrhmpdplkmr2lwf8ekusaxzqntx7c9hp9utzcvkjcr'
export const CHANGE_ADDRESS = 'bitcoincash:qzm2gcvptzr8kwyauztxep5p2sh5qqawzggdq90tqr'
export const BLOCK_HASH = '000000000000000000a5f10e7fb121f971a8c5f52e2bb07442fc5d978b32eeaa'
export const CID = 'bafkreigdjrcalphehng2fu7wa3ko3z6hzxn3guij3pficgwjjmi74sci44'

const SCRIPT_SIG = {
  asm: '3045022100... [ALL|FORKID] 04...',
  hex: '483045022100...'
}

// 546 sats to the pin payout address, 2000 sats to a change address, 472050
// back to the payer. Fee 283 sats.
export const paymentTx = {
  txid: PAYMENT_TXID,
  hash: PAYMENT_TXID,
  version: 2,
  size: 259,
  locktime: 0,
  vin: [
    {
      txid: 'ff100463716816dbea3d034cea2d3205629359de2be79eedb8836b6f5e3a5d25',
      vout: 0,
      scriptSig: SCRIPT_SIG,
      sequence: 4294967295,
      address: CHANGE_ADDRESS,
      value: 0.00474879
    }
  ],
  vout: [
    {
      value: 5.46e-06,
      n: 0,
      scriptPubKey: {
        asm: 'OP_DUP OP_HASH160 efb0b43fb6c6afb927cdb90e98409acdec16e12f OP_EQUALVERIFY OP_CHECKSIG',
        hex: '76a914efb0b43fb6c6afb927cdb90e98409acdec16e12f88ac',
        reqSigs: 1,
        type: 'pubkeyhash',
        addresses: [PAYMENT_ADDRESS]
      }
    },
    {
      value: 0.00002,
      n: 1,
      scriptPubKey: {
        asm: 'OP_DUP OP_HASH160 203b64... OP_EQUALVERIFY OP_CHECKSIG',
        hex: '76a914203b64bfbaa9e58333295b621159ddebc591ecb188ac',
        reqSigs: 1,
        type: 'pubkeyhash',
        addresses: ['bitcoincash:qqsrke9lh257tqen99dkyy2emh4uty0vky9y0z0lsr']
      }
    },
    {
      value: 0.0047205,
      n: 2,
      scriptPubKey: {
        asm: 'OP_DUP OP_HASH160 b6a461... OP_EQUALVERIFY OP_CHECKSIG',
        hex: '76a914b6a4618158867b389de0966c8681542f4003ae1288ac',
        reqSigs: 1,
        type: 'pubkeyhash',
        addresses: [CHANGE_ADDRESS]
      }
    }
  ],
  hex: '0200000001ff1004637168...',
  blockhash: BLOCK_HASH,
  confirmations: 784,
  time: 1796338944,
  blocktime: 1796338944,
  height: 980165,
  isValidSlp: false
}

// OP_RETURN claim (0x0051 0x0000 || payment txid || CID || filename), 471550
// sats back to the payer. Fee 500 sats. The script_hex is the verbatim live
// OP_RETURN, so the A2 prefix assertion is a real one.
export const claimTx = {
  txid: CLAIM_TXID,
  hash: CLAIM_TXID,
  version: 2,
  size: 318,
  locktime: 0,
  vin: [
    {
      txid: PAYMENT_TXID,
      vout: 2,
      scriptSig: SCRIPT_SIG,
      sequence: 4294967295,
      address: CHANGE_ADDRESS,
      value: 0.0047205
    }
  ],
  vout: [
    {
      value: 0,
      n: 0,
      scriptPubKey: {
        asm: 'OP_RETURN 20736 52dd6c80... 6261666b... 63382d70...',
        hex: `6a040051000020${PAYMENT_TXID}3b6261666b72656967646a7263616c706865686e67326675377761336b6f337a36687a786e336775696a337066696367776a6a6d69373473636934341163382d706169642d747269616c2e747874`,
        type: 'nulldata'
      }
    },
    {
      value: 0.0047155,
      n: 1,
      scriptPubKey: {
        asm: 'OP_DUP OP_HASH160 b6a461... OP_EQUALVERIFY OP_CHECKSIG',
        hex: '76a914b6a4618158867b389de0966c8681542f4003ae1288ac',
        reqSigs: 1,
        type: 'pubkeyhash',
        addresses: [CHANGE_ADDRESS]
      }
    }
  ],
  hex: '020000000152dd6c80...',
  blockhash: BLOCK_HASH,
  confirmations: 784,
  time: 1796338944,
  blocktime: 1796338944,
  height: 980165,
  isValidSlp: false
}

// The live pin-service record for the payment above (GET
// /ipfs/pin-by-payment/:txid), with the non-linkage keys the route ignores.
export const pinRecord = {
  schemaVersion: 1,
  success: true,
  paymentTxid: PAYMENT_TXID,
  proofOfBurnTxid: PAYMENT_TXID,
  cid: CID,
  filename: 'c8-paid-trial.txt',
  claimTxid: CLAIM_TXID,
  pinStatus: 'pinned',
  validClaim: true,
  dataPinned: true,
  pinned: true,
  satsPaid: 546,
  paid: 546,
  payoutAddress: PAYMENT_ADDRESS,
  paymentKind: 'bch-payment',
  fileSize: 49,
  recordTime: 1796338242161,
  recordedAt: '2026-12-03T22:50:42.161Z',
  endpoint: 'getPinByPayment',
  status: 200,
  message: 'pin claim backed by this payment txid'
}
