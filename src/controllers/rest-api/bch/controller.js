/*
  REST API Controller library for the /bch route
*/

import wlogger from '../../../adapters/wlogger.js'
import config from '../../../../config/index.js'
import { validateTxidParam } from '../middleware/txid-validation.js'
import { authorizeProviderSwitch } from '../middleware/provider-admin-auth.js'
import { projectTx, txEtag, normalizeTxid } from '../../../use-cases/tx-projection.js'

// Cache-Control for a confirmed tx that carries the (mutable) pin block: the tx
// half never changes, but pinStatus can move (pending -> pinned).
const CACHE_CONFIRMED = 'public, max-age=300, stale-while-revalidate=86400'
// Cache-Control for a confirmed tx read with ?pin=0: those bytes never change.
const CACHE_IMMUTABLE = 'public, max-age=31536000, immutable'
// Errors and unconfirmed txs are never cacheable.
const CACHE_NONE = 'no-store'

const TXID_ERROR_MESSAGE = 'txid must be a 64-character hex transaction ID.'

// Stable machine-readable error codes, so an agent branches on `code` instead
// of on the prose in `message`.
const TX_ERROR_CODES = {
  422: 'TX_MALFORMED',
  404: 'TX_NOT_FOUND',
  429: 'RATE_LIMITED',
  500: 'INTERNAL',
  502: 'PROVIDER_DID_NOT_ANSWER'
}

// The wallet service relay reports "not found" as status 422 inside an HTTP
// 200 (its /bch/txData contract bug), so the message is what distinguishes a
// missing tx (404) from a broken relay (502).
const NOT_FOUND_PATTERN = /no such mempool|not found|must be of length/i

// let _this

class BchRESTControllerLib {
  constructor (localConfig = {}) {
    // Dependency Injection.
    this.adapters = localConfig.adapters
    if (!this.adapters) {
      throw new Error(
        'Instance of Adapters library required when instantiating /bch REST Controller.'
      )
    }
    this.useCases = localConfig.useCases
    if (!this.useCases) {
      throw new Error(
        'Instance of Use Cases library required when instantiating /bch REST Controller.'
      )
    }

    // Encapsulate dependencies
    this.config = config
  }

  /**
   * @api {get} /bch Get status on BCH infrastructure
   * @apiPermission public
   * @apiName GetBchStatus
   * @apiGroup REST BCH
   *
   * @apiExample Example usage:
   * curl -H "Content-Type: application/json" -X GET localhost:5001/bch
   *
   */
  async getStatus (ctx) {
    try {
      const status = await this.adapters.bch.getStatus()

      ctx.body = { status }
    } catch (err) {
      wlogger.error('Error in bch/controller.js/getStatus(): ')
      // ctx.throw(422, err.message)
      this.handleError(ctx, err)
    }
  }

  /**
   * @api {post} /bch/provider Provider
   * @apiPermission admin
   * @apiName Provider
   * @apiGroup REST BCH
   * @apiDescription Select a different BCH wallet service on the IPFS network,
   * for interacting with the BCH blockchain.
   *
   * This route changes the provider for every user of the consumer, so it is
   * latched shut unless the operator sets IPFS_PROVIDER_ADMIN_TOKEN. When the
   * token is set, the caller must present it in the `x-provider-admin-token`
   * header or as `Authorization: Bearer <token>`. The route is also refused
   * when the selection is frozen by an environment variable.
   *
   * @apiHeader {String} [x-provider-admin-token] Provider admin token.
   * @apiHeader {String} [Authorization] `Bearer <token>` alternative to the
   * x-provider-admin-token header.
   *
   * @apiExample Example usage:
   * curl -H "Content-Type: application/json" -H "x-provider-admin-token: $IPFS_PROVIDER_ADMIN_TOKEN" -X POST -d '{ "provider": "QmXtHADckCmT6jodpAgn3TcDQWjC29gQd2fKKHDTpo8DJT" }' localhost:5001/bch/provider
   *
   * @apiSuccess {Boolean} success True when the provider was selected.
   * @apiError (403) Forbidden Provider switching is disabled because
   * IPFS_PROVIDER_ADMIN_TOKEN is not set, or the selection is frozen by an
   * environment variable.
   * @apiError (401) Unauthorized A token is required and the request did not
   * present a matching one.
   * @apiError (422) UnprocessableEntity Unknown/undiscovered provider ID.
   */
  async postProvider (ctx) {
    try {
      // Auth first, and before any freeze check or state change: on a
      // public/shared consumer this route must be unusable unless the
      // operator explicitly unlocked it. Nothing is mutated on failure.
      const auth = authorizeProviderSwitch(ctx, this.config.ipfsProviderAdminToken)
      if (!auth.ok) {
        ctx.throw(auth.status, auth.message)
      }

      const body = ctx.request.body || {}
      const providerId = body.provider

      // Throw an error, if the provider has been set by an environment variable.
      if (this.config.freezeProvider) {
        throw new Error('Consumer has preferredProvider set in environment variable. Refusing to switch providers.')
      }

      await this.adapters.bch.selectProvider(providerId)

      ctx.body = {
        success: true
      }
    } catch (err) {
      wlogger.error('Error in bch/controller.js/postProvider(): ')
      // ctx.throw(422, err.message)
      this.handleError(ctx, err)
    }
  }

  /**
   * @api {post} /bch/balance Balance
   * @apiName Balance
   * @apiGroup REST BCH
   * @apiDescription Returns the BCH balance for an array of addresses.
   *
   *  Given the 'addresses' property returns an array of objects
   *  with the following properties
   *
   *  - success : - Petition status
   *  - balances : [] - Balance of the provided addresses
   *    - balance : {} - Object with the balance types of an address
   *      - confirmed : - Confirmed balance
   *      - unconfirmed : - Unconfirmed Balance
   *    - address : "" - Address related to the balance
   *
   *  Note: For a single address pass the 'addresses' of string type
   *
   * @apiExample Example usage:
   * curl -H "Content-Type: application/json" -X POST -d '{ "addresses": ["bitcoincash:qrl2nlsaayk6ekxn80pq0ks32dya8xfclyktem2mqj"] }' localhost:5001/bch/balance
   *
   * @apiSuccessExample {json} Success-Response:
   *     HTTP/1.1 200 OK
   *     {
   *        "success":true,
   *        "balances":[
   *           {
   *              "balance":{
   *                 "confirmed":1000,
   *                 "unconfirmed":0
   *              },
   *              "address":"bitcoincash:qrl2nlsaayk6ekxn80pq0ks32dya8xfclyktem2mqj"
   *           }
   *        ]
   *     }
   *
   * @apiError UnprocessableEntity Missing required parameters
   *
   * @apiErrorExample {json} Error-Response:
   *     HTTP/1.1 422 Unprocessable Entity
   *     {
   *       "status": 422,
   *       "error": "Unprocessable Entity"
   *     }
   */
  async balance (ctx) {
    try {
      const addrs = ctx.request.body.addresses

      const data = await this.adapters.bch.getBalances(addrs)
      // console.log(`data: ${JSON.stringify(data, null, 2)}`)

      ctx.body = data
    } catch (err) {
      this.handleError(ctx, err)
    }
  }

  /**
   * @api {post} /bch/utxos UTXOs
   * @apiName UTXOs
   * @apiGroup REST BCH
   * @apiDescription This endpoint returns UTXOs held at an address, hydrated
   *  with token information.
   *
   *  Given an address, this endpoint will return an object with thre following
   *  properties:
   *
   *  - address: "" - the address these UTXOs are associated with
   *  - bchUtxos: [] - UTXOs confirmed to be spendable as normal BCH
   *  - nullUtxo: [] - UTXOs that did not pass SLP validation. Should be ignored and
   *    not spent, to be safe.
   *  - slpUtxos: {} - UTXOs confirmed to be colored as valid SLP tokens
   *    - type1: {}
   *      - tokens: [] - SLP token Type 1 tokens.
   *      - mintBatons: [] - SLP token Type 1 mint batons.
   *    - nft: {}
   *      - tokens: [] - NFT tokens
   *      - groupTokens: [] - NFT Group tokens, used to create NFT tokens.
   *      - groupMintBatons: [] - Minting baton to create more NFT Group tokens.
   *
   *
   * @apiExample Example usage:
   * curl -H "Content-Type: application/json" -X POST -d '{ "address": "bitcoincash:qrl2nlsaayk6ekxn80pq0ks32dya8xfclyktem2mqj" }' localhost:5001/bch/utxos
   *
   * @apiSuccessExample {json} Success-Response:
   *     HTTP/1.1 200 OK
   *     [
   *        {
   *           "address":"bitcoincash:qrl2nlsaayk6ekxn80pq0ks32dya8xfclyktem2mqj",
   *           "bchUtxos":[
   *              {
   *                 "height":631219,
   *                 "tx_hash":"ae2daa01c8172545b5edd205ea438706bcb74e63d4084a26b9ff2a46d46dc97f",
   *                 "tx_pos":0,
   *                 "value":1000,
   *                 "txid":"ae2daa01c8172545b5edd205ea438706bcb74e63d4084a26b9ff2a46d46dc97f",
   *                 "vout":0,
   *                 "isValid":false
   *              }
   *           ],
   *           "nullUtxos":[
   *
   *           ],
   *           "slpUtxos":{
   *              "type1":{
   *                 "mintBatons":[
   *
   *                 ],
   *                 "tokens":[
   *
   *                 ]
   *              },
   *              "nft":{
   *                 "groupMintBatons":[
   *
   *                 ],
   *                 "groupTokens":[
   *
   *                 ],
   *                 "tokens":[
   *
   *                 ]
   *              }
   *           }
   *        }
   *     ]
   *
   * @apiError UnprocessableEntity Missing required parameters
   *
   * @apiErrorExample {json} Error-Response:
   *     HTTP/1.1 422 Unprocessable Entity
   *     {
   *       "status": 422,
   *       "error": "Unprocessable Entity"
   *     }
   */
  async utxos (ctx) {
    try {
      const address = ctx.request.body.address
      // console.log('address: ', address)

      const utxos = await this.adapters.bch.getUtxos(address)
      // console.log(`utxos: ${JSON.stringify(utxos, null, 2)}`)

      ctx.body = [utxos]
    } catch (err) {
      this.handleError(ctx, err)
    }
  }

  /**
   * @api {post} /bch/utxosBulk UTXOs Bulk
   * @apiName UTXOs Bulk
   * @apiGroup REST BCH
   * @apiDescription This endpoint returns UTXOs held at an address, hydrated
   *  with token information.
   * @apiDescription This endpoint is the same as the /bch/utxos endpoint, but
   * it allows an array of up to 20 addresses to be queried at the same time.
   * This reduces the number of JSON RPC calls, and is very handy
   * for HD wallets that need to quickly scan a lot of addresses.
   *
   *  Given an address, this endpoint will return an object with thre following
   *  properties:
   *
   *  - addresses: [] - the addresses these UTXOs are associated with
   *  - bchUtxos: [] - UTXOs confirmed to be spendable as normal BCH
   *  - nullUtxo: [] - UTXOs that did not pass SLP validation. Should be ignored and
   *    not spent, to be safe.
   *  - slpUtxos: {} - UTXOs confirmed to be colored as valid SLP tokens
   *    - type1: {}
   *      - tokens: [] - SLP token Type 1 tokens.
   *      - mintBatons: [] - SLP token Type 1 mint batons.
   *    - nft: {}
   *      - tokens: [] - NFT tokens
   *      - groupTokens: [] - NFT Group tokens, used to create NFT tokens.
   *      - groupMintBatons: [] - Minting baton to create more NFT Group tokens.
   *
   *
   * @apiExample Example usage:
   * curl -H "Content-Type: application/json" -X POST -d '{ "address": "bitcoincash:qrl2nlsaayk6ekxn80pq0ks32dya8xfclyktem2mqj" }' localhost:5001/bch/utxos
   *
   * @apiSuccessExample {json} Success-Response:
   *     HTTP/1.1 200 OK
   *     [
   *        {
   *           "addresses": ["bitcoincash:qrl2nlsaayk6ekxn80pq0ks32dya8xfclyktem2mqj"],
   *           "bchUtxos":[
   *              {
   *                 "height":631219,
   *                 "tx_hash":"ae2daa01c8172545b5edd205ea438706bcb74e63d4084a26b9ff2a46d46dc97f",
   *                 "tx_pos":0,
   *                 "value":1000,
   *                 "txid":"ae2daa01c8172545b5edd205ea438706bcb74e63d4084a26b9ff2a46d46dc97f",
   *                 "vout":0,
   *                 "isValid":false
   *              }
   *           ],
   *           "nullUtxos":[
   *
   *           ],
   *           "slpUtxos":{
   *              "type1":{
   *                 "mintBatons":[
   *
   *                 ],
   *                 "tokens":[
   *
   *                 ]
   *              },
   *              "nft":{
   *                 "groupMintBatons":[
   *
   *                 ],
   *                 "groupTokens":[
   *
   *                 ],
   *                 "tokens":[
   *
   *                 ]
   *              }
   *           }
   *        }
   *     ]
   *
   * @apiError UnprocessableEntity Missing required parameters
   *
   * @apiErrorExample {json} Error-Response:
   *     HTTP/1.1 422 Unprocessable Entity
   *     {
   *       "status": 422,
   *       "error": "Unprocessable Entity"
   *     }
   */
  async utxosBulk (ctx) {
    try {
      const addrs = ctx.request.body.addresses
      // console.log('address: ', address)

      const utxos = await this.adapters.bch.getUtxosBulk(addrs)
      // console.log(`utxos: ${JSON.stringify(utxos, null, 2)}`)

      ctx.body = utxos
    } catch (err) {
      this.handleError(ctx, err)
    }
  }

  /**
   * @api {post} /bch/broadcast Broadcast
   * @apiName Broadcast
   * @apiGroup REST BCH
   * @apiDescription Broadcast a transaction to the BCH network.
   * The transaction should be encoded as a hexidecimal string.
   *
   * This endpoint will return a transaction id
   *
   * @apiExample Example usage:
   * curl -H "Content-Type: application/json" -X POST -d '{ "hex": "01000000010000000000000000000000000000000000000000000000000000000000000000ffffffff0704ffff001d0104ffffffff0100f2052a0100000043410496b538e853519c726a2c91e61ec11600ae1390813a627c66fb8be7947be63c52da7589379515d4e0a604f8141781e62294721166bf621e73a82cbf2342c858eeac00000000" }' localhost:5001/bch/broadcast
   *
   * @apiSuccessExample {json} Success-Response:
   *     HTTP/1.1 200 OK
   *     "951299775f68a599b95239bfc385423f87a33e11747c299a22ef9dcf3d1557ec"
   *
   * @apiError UnprocessableEntity Missing required parameters
   *
   * @apiErrorExample {json} Error-Response:
   *     HTTP/1.1 422 Unprocessable Entity
   *     {
   *       "status": 422,
   *       "error": "Unprocessable Entity"
   *     }
   */
  async broadcast (ctx) {
    try {
      const hex = ctx.request.body.hex

      const txid = await this.adapters.bch.broadcast(hex)
      // console.log(`txid: ${JSON.stringify(txid, null, 2)}`)

      ctx.body = txid
    } catch (err) {
      this.handleError(ctx, err)
    }
  }

  /**
   *
   * @api {post} /bch/txHistory TX History
   * @apiName TX History
   * @apiGroup REST BCH
   * @apiDescription This endpoint wraps the bchjs.Electrumx.transactions([]) function.
   * It returns the transaction history for an address. This list of TXIDs is
   * sorted and paginated.
   *
   * There are three possible inputs:
   * - address: (required) the address to query for a transaction history
   * - sortOrder: (optional) will sort results in 'DECENDING' (default) or 'ASCENDING' order.
   * - page: (optional) will return a 'page' of 100 results. Default is 0
   *
   *  Given the 'addresses' property returns an array of objects
   *  with the following properties
   *
   *  - success : - Petition status
   *  - transactions : [] - Transaction of the provided address
   *    - transactions: [] - Transaction details
   *      - height : - Reference to the blockchain size
   *      - tx_hash: "" - Transaction hash
   *    - address : "" - Address associated to the transactions
   *
   *  Note: For a single address pass the 'addresses' of string type
   *
   * @apiExample Example usage:
   * curl -H "Content-Type: application/json" -X POST -d '{ "address": "bitcoincash:qrl2nlsaayk6ekxn80pq0ks32dya8xfclyktem2mqj" }' localhost:5001/bch/txHistory
   *
   * @apiSuccessExample {json} Success-Response:
   *     HTTP/1.1 200 OK
   *     {
   *        "success":true,
   *        "transactions":[
   *           {
   *              "transactions":[
   *                 {
   *                    "height":631219,
   *                    "tx_hash":"ae2daa01c8172545b5edd205ea438706bcb74e63d4084a26b9ff2a46d46dc97f"
   *                 }
   *              ],
   *              "address":"bitcoincash:qrl2nlsaayk6ekxn80pq0ks32dya8xfclyktem2mqj"
   *           }
   *        ]
   *     }
   *
   * @apiError UnprocessableEntity Missing required parameters
   *
   * @apiErrorExample {json} Error-Response:
   *     HTTP/1.1 422 Unprocessable Entity
   *     {
   *       "status": 422,
   *       "error": "Unprocessable Entity"
   *     }
   */
  async txHistory (ctx) {
    try {
      // console.log('transactions REST API handler called.')
      // console.log(`body: ${JSON.stringify(ctx.request.body, null, 2)}`)

      const addr = ctx.request.body.address
      const sortOrder = ctx.request.body.sortOrder
      const page = ctx.request.body.page

      const data = await this.adapters.bch.getTransactions(
        addr,
        sortOrder,
        page
      )
      // console.log(`data: ${JSON.stringify(data, null, 2)}`)

      ctx.body = data
    } catch (err) {
      this.handleError(ctx, err)
    }
  }

  /**
   * @api {post} /bch/txData TX Data
   * @apiName txData
   * @apiGroup REST BCH
   * @apiDescription Get expanded transaction data for an array of transaction
   * IDs. Each call is limited to 20 TXIDs or less.
   *
   * Get data about specific transactions.
   * Given an array of transaction IDs this endpoint will return an array of objects
   * with the following properties
   *
   * - txid: "" - Transaction ID
   * - hash: "" - Transaction hash
   * - version: - Version number
   * - size: - Transaction size
   * - locktime: -
   * - vin: [] - Transaction inputs
   * - vout: [] - Transaction outputs
   * - hex: "" - hexadecimal script
   * - blockhash: "" - Reference to the block register
   * - confirmations : "" - Transaction confirmations
   * - time: - Execution time
   * - blocktime: - Execution time
   * - isValidSLPTx: - Determines if the transaction was under SLP
   *
   * @apiExample Example usage:
   * curl -H "Content-Type: application/json" -X POST -d '{ "txids": ["01517ff1587fa5ffe6f5eb91c99cf3f2d22330cd7ee847e928ce90ca95bf781b"] }' localhost:5001/bch/transaction
   *
   * @apiSuccessExample {json} Success-Response:
   *     HTTP/1.1 200 OK
   * [{
   *    "txid":"01517ff1587fa5ffe6f5eb91c99cf3f2d22330cd7ee847e928ce90ca95bf781b",
   *    "hash":"01517ff1587fa5ffe6f5eb91c99cf3f2d22330cd7ee847e928ce90ca95bf781b",
   *    "version":1,
   *    "size":272,
   *    "locktime":0,
   *    "vin":[
   *       {
   *          "txid":"4deef6de4b973706cd6e8fc8105a41a84be349e4e9717225ee5e7c63538e95e8",
   *          "vout":1,
   *          "scriptSig":{
   *             "asm":"3045022100fce6ef975fa7ec66e0ce0c51d839fd8f56510897252c0b238e7265974bc7c07202200d1d1429154e6775eecdc2829965650bc3ca714a86088d705bd58f8c034f2496[ALL|FORKID] 0467ff2df20f28bc62ad188525868f41d461f7dab3c1e500314cdb5218e5637bfd0f9c02eb5b3f383f698d28ff13547eaf05dd9216130861dd0216824e9d7337e3",
   *             "hex":"483045022100fce6ef975fa7ec66e0ce0c51d839fd8f56510897252c0b238e7265974bc7c07202200d1d1429154e6775eecdc2829965650bc3ca714a86088d705bd58f8c034f249641410467ff2df20f28bc62ad188525868f41d461f7dab3c1e500314cdb5218e5637bfd0f9c02eb5b3f383f698d28ff13547eaf05dd9216130861dd0216824e9d7337e3"
   *          },
   *          "sequence":4294967295,
   *          "address":"bitcoincash:qqrxa0h9jqnc7v4wmj9ysetsp3y7w9l36u8gnnjulq",
   *          "value":0.00001824
   *       }
   *    ],
   *    "vout":[
   *       {
   *          "value":0,
   *          "n":0,
   *          "scriptPubKey":{
   *             "asm":"OP_RETURN -385055325 46226800369048b83cea897639bb39273c8e4b883bd8c2a435bbe7a237cc433a",
   *             "hex":"6a045d7af3962046226800369048b83cea897639bb39273c8e4b883bd8c2a435bbe7a237cc433a",
   *             "type":"nulldata"
   *          }
   *       },
   *       {
   *          "value":0.0000155,
   *          "n":1,
   *          "scriptPubKey":{
   *             "asm":"OP_DUP OP_HASH160 066ebee590278f32aedc8a4865700c49e717f1d7 OP_EQUALVERIFY OP_CHECKSIG",
   *             "hex":"76a914066ebee590278f32aedc8a4865700c49e717f1d788ac",
   *             "reqSigs":1,
   *             "type":"pubkeyhash",
   *             "addresses":[
   *                "bitcoincash:qqrxa0h9jqnc7v4wmj9ysetsp3y7w9l36u8gnnjulq"
   *             ]
   *          }
   *       }
   *    ],
   *    "hex":"0100000001e8958e53637c5eee257271e9e449e34ba8415a10c88f6ecd0637974bdef6ee4d010000008b483045022100fce6ef975fa7ec66e0ce0c51d839fd8f56510897252c0b238e7265974bc7c07202200d1d1429154e6775eecdc2829965650bc3ca714a86088d705bd58f8c034f249641410467ff2df20f28bc62ad188525868f41d461f7dab3c1e500314cdb5218e5637bfd0f9c02eb5b3f383f698d28ff13547eaf05dd9216130861dd0216824e9d7337e3ffffffff020000000000000000276a045d7af3962046226800369048b83cea897639bb39273c8e4b883bd8c2a435bbe7a237cc433a0e060000000000001976a914066ebee590278f32aedc8a4865700c49e717f1d788ac00000000",
   *    "blockhash":"0000000000000000008e8d83cba6d45a9314bc2ef4538d4e0577c6bed8593536",
   *    "confirmations":97988,
   *    "time":1568338904,
   *    "blocktime":1568338904,
   *    "isValidSLPTx":false
   * }]
   *
   * @apiError UnprocessableEntity Missing required parameters
   *
   * @apiErrorExample {json} Error-Response:
   *     HTTP/1.1 422 Unprocessable Entity
   *     {
   *       "status": 422,
   *       "error": "Unprocessable Entity"
   *     }
   */
  async txData (ctx) {
    try {
      console.log(
        `txData called with this body data: ${JSON.stringify(
          ctx.request.body,
          null,
          2
        )}`
      )

      const txids = ctx.request.body.txids

      const data = await this.adapters.bch.getTransaction(txids)
      // console.log(`utxos: ${JSON.stringify(utxos, null, 2)}`)

      ctx.body = data
    } catch (err) {
      this.handleError(ctx, err)
    }
  }

  /**
   * @api {REST} /bch/pubkey PubKey
   * @apiPermission public
   * @apiName PubKey
   * @apiGroup REST BCH
   * @apiDescription Get the public key from an address.
   * Given an address the endpoint will return an object with the
   * following properties
   *
   *  - jsonrpc: "" - jsonrpc version
   *  - id: "" - jsonrpc id
   *  - result: {} - Result of the petition with the RPC information
   *      - success: - Request status
   *      - publickey: - Address public key
   *
   * @apiExample Example usage:
   * curl -H "Content-Type: application/json" -X POST -d '{ "txid": "01517ff1587fa5ffe6f5eb91c99cf3f2d22330cd7ee847e928ce90ca95bf781b" }' localhost:5001/bch/pubkey
   *
   * @apiSuccessExample {json} Success-Response:
   *  {
   *     "jsonrpc":"2.0",
   *     "id":"555",
   *     "result":{
   *        "method":"bch",
   *        "reciever":"QmU86vLVbUY1UhziKB6rak7GPKRA2QHWvzNm2AjEvXNsT6",
   *        "value":{
   *          "success": true,
   *          "status": 200,
   *          "endpoint": "pubkey",
   *          "pubkey": {
   *            "success": true,
   *            "publicKey": "033f267fec0f7eb2b27f8c2e3052b3d03b09d36b47de4082ffb638ffb334ef0eee"
   *          }
   *        }
   *     }
   *  }
   */
  async pubKey (ctx) {
    try {
      const address = ctx.request.body.address

      const data = await this.adapters.bch.getPubKey(address)
      console.log(`pubkey data: ${JSON.stringify(data, null, 2)}`)

      ctx.body = data
    } catch (err) {
      this.handleError(ctx, err)
    }
  }

  /**
   * @api {REST} /bch/utxoIsValid utxoIsValid
   * @apiPermission public
   * @apiName utxoIsValid
   * @apiGroup REST BCH
   * @apiDescription Verify if UTXO is valid
   * Given a UTXO object (txid and vout), a full node is queried to verify that
   * the UTXO still exists in the mempool (true), or if it has been spent (false).
   *
   *  - jsonrpc: "" - jsonrpc version
   *  - id: "" - jsonrpc id
   *  - result: {} - Result of the petition with the RPC information
   *      - success: - Request status
   *      - isValid: - Boolean: true or false
   *
   * @apiExample Example usage:
   * {"jsonrpc":"2.0","id":"555","method":"bch","params":{ "endpoint": "utxoIsValid", "utxo": {"tx_hash": "17754221b29f189532d4fc2ae89fb467ad2dede30fdec4854eb2129b3ba90d7a", "tx_pos": 0}}}
   *
   * @apiSuccessExample {json} Success-Response:
   *  {
   *     "jsonrpc":"2.0",
   *     "id":"555",
   *     "result":{
   *        "method":"bch",
   *        "reciever":"QmU86vLVbUY1UhziKB6rak7GPKRA2QHWvzNm2AjEvXNsT6",
   *        "value":{
   *          "success": true,
   *          "status": 200,
   *          "endpoint": "utxoIsValid",
   *          "isValid": true
   *        }
   *     }
   *
   *  }
   */
  async utxoIsValid (ctx) {
    try {
      const utxo = ctx.request.body.utxo

      const data = await this.adapters.bch.utxoIsValid(utxo)
      // console.log(`utxoIsValid data: ${JSON.stringify(data, null, 2)}`)

      ctx.body = data
    } catch (err) {
      this.handleError(ctx, err)
    }
  }

  /**
    * @api {REST} /bch getTokenData
    * @apiPermission public
    * @apiName getTokenData
    * @apiGroup REST BCH
    * @apiDescription Get data associated with a token
    *
    * Given a token ID, this endpoint will retrieve the IPFS CIDs associated with
    * the tokens mutable and immutable data. This is extension of the PS002
    * specification for mutable data for tokens:
    * https://github.com/Permissionless-Software-Foundation/specifications/blob/master/ps002-slp-mutable-data.md
    *
    *
    * @apiExample Example usage:
    * curl -H "Content-Type: application/json" -X POST -d '{ "tokenId": "43eddfb11c9941edffb8c8815574bb0a43969a7b1de39ad14cd043eaa24fd38d", "withTxHistory": true }' https://bc01-ca-bch-consumer.fullstackcash.nl/bch/getTokenData
    */
  async getTokenData (ctx) {
    try {
      const tokenId = ctx.request.body.tokenId
      const withTxHistory = !!ctx.request.body.withTxHistory

      const data = await this.adapters.bch.getTokenData(tokenId, withTxHistory)
      console.log(`getTokenData data: ${JSON.stringify(data, null, 2)}`)

      ctx.body = data
    } catch (err) {
      this.handleError(ctx, err)
    }
  }

  /**
    * @api {REST} /bch getTokenData2
    * @apiPermission public
    * @apiName getTokenData2
    * @apiGroup REST BCH
    * @apiDescription Get token icon and other media
    *
    * Get the icon for a token, given it's token ID.
    * This function expects a string input of a token ID property.
    * This function returns an object with a tokenIcon property that contains
    * the URL to the icon.
    *
    * The output object always have these properties:
    * - tokenIcon: A url to the token icon, if it exists.
    * - tokenStats: Data about the token from psf-slp-indexer.
    * - optimizedTokenIcon: An alternative, potentially more optimal, url to the token icon, if it exists.
    * - iconRepoCompatible: true if the token icon is available via token.bch.sx
    * - ps002Compatible: true if the token icon is compatible with PS007 specification.
    *
    * @apiExample Example usage:
    * curl -H "Content-Type: application/json" -X POST -d '{ "tokenId": "43eddfb11c9941edffb8c8815574bb0a43969a7b1de39ad14cd043eaa24fd38d" }' https://bc01-ca-bch-consumer.fullstackcash.nl/bch/getTokenData2
    * curl -H "Content-Type: application/json" -X POST -d '{ "tokenId": "43eddfb11c9941edffb8c8815574bb0a43969a7b1de39ad14cd043eaa24fd38d", "updateCache": true }' https://bc01-ca-bch-consumer.fullstackcash.nl/bch/getTokenData2
    */
  async getTokenData2 (ctx) {
    try {
      const tokenId = ctx.request.body.tokenId
      const updateCache = ctx.request.body.updateCache
      console.log('getTokenData2() updateCache: ', updateCache)

      const data = await this.adapters.bch.getTokenData2(tokenId, updateCache)
      console.log(`getTokenData2 data: ${JSON.stringify(data, null, 2)}`)

      ctx.body = data
    } catch (err) {
      this.handleError(ctx, err)
    }
  }

  /**
   * @api {get} /bch/service Get the IPFS ID for the Wallet service
   * @apiPermission public
   * @apiName getService
   * @apiGroup REST BCH
   * @apiDescription Get the IPFS ID for the ipfs-bch-wallet-service node that
   * this app is using to retrieve blockchain data from.
   *
   * @apiExample Example usage:
   * curl -H "Content-Type: application/json" -X GET localhost:5015/bch/service
   *
   */
  async getService (ctx) {
    try {
      const selectedServiceProvider = this.adapters.ipfs.ipfsCoordAdapter.state.selectedServiceProvider

      ctx.body = {
        success: true,
        selectedServiceProvider
      }
    } catch (err) {
      // wlogger.error('Error in ipfs/controller.js/viewFile(): ', err)
      console.log('Error in ipfs/controller.js/getService(): ', err)
      this.handleError(ctx, err)
    }
  }

  /**
   * @api {get} /bch/tx/:txid Transaction JSON
   * @apiPermission public
   * @apiName GetTx
   * @apiGroup REST BCH
   * @apiDescription Agent-parseable JSON for one BCH mainnet transaction:
   * decoded `vin[]`/`vout[]` with `script_hex` per output and integer
   * satoshis, plus - when the txid backs a known pin - a pin-receipt linkage
   * block. One `curl`, no browser and no SPA needed.
   *
   * The same document is served by the promo alias `GET /tx/:txid`.
   *
   * Query parameters:
   * - `pin=0` is the **chain-derived** variant: it omits the pin linkage block
   *   and every provider-resolved field (`vin[].valueSats`, `feeSats`), so it is
   *   immutable by construction and safe to cache or cite forever.
   * - `pin=1` (default) includes provider-resolved input values, the derived
   *   fee and the pin-receipt block.
   *
   * Response fields (schemaVersion 1, additive changes only): `txid`,
   * `network`, `height`, `blockhash`, `confirmations`, `timestamp`,
   * `timestampIso`, `time`, `blocktime`, `size`, `version`, `locktime`,
   * `totalOutSats`, `feeSats` (not in the `pin=0` variant), `vin[]` (`txid`,
   * `vout`, `address`, `valueSats` - the last only when `pin=1`), `vout[]`
   * (`n`, `valueSats`, `type`, `script_hex`, `address`), `pinLookup`
   * (`found` | `none-indexed` | `unavailable`), `pinIndexScope`
   * (`single-operator`, set only when `pinLookup` is `none-indexed`; the
   * negative is scoped to this operator's receipt index, it does not mean the tx
   * is not a pin payment) and `pin`.
   *
   * An unknown amount is `null`, never `0`: an unresolved output value makes
   * `totalOutSats` and `feeSats` `null`, and an unresolved input value makes
   * `feeSats` `null`. Unknown confirmations are `null` too.
   *
   * A pin-lookup failure never fails the request: the tx is a chain fact and
   * the pin record is a service fact, so the document is still returned, with
   * `pinLookup: "unavailable"` and a short `pinError`.
   *
   * @apiParam {String} txid BCH txid (64 hex characters, case-insensitive).
   * @apiParam {Number} [pin=1] Set `0` for the chain-only, immutable variant.
   *
   * @apiExample Example usage:
   * curl -s https://free-bch.fullstack.cash/bch/tx/52dd6c80fbdc93c79b2421fe3cb5e610f9ab41da629acc5fdf2943776445f6a9 | jq
   * curl -s "https://free-bch.fullstack.cash/tx/52dd6c80fbdc93c79b2421fe3cb5e610f9ab41da629acc5fdf2943776445f6a9?pin=0" | jq
   *
   * @apiSuccessExample {json} Success-Response:
   *     HTTP/1.1 200 OK
   *     {
   *       "schemaVersion": 1,
   *       "success": true,
   *       "network": "mainnet",
   *       "txid": "52dd6c80fbdc93c79b2421fe3cb5e610f9ab41da629acc5fdf2943776445f6a9",
   *       "height": 980165,
   *       "confirmations": 784,
   *       "timestamp": 1796338944,
   *       "timestampIso": "2026-12-03T23:02:24.000Z",
   *       "time": 1796338944,
   *       "blocktime": 1796338944,
   *       "totalOutSats": 474596,
   *       "feeSats": 283,
   *       "vin": [ { "txid": "ff10...5d25", "vout": 0,
   *                  "address": "bitcoincash:qzm2...", "valueSats": 474879 } ],
   *       "vout": [
   *         { "n": 0, "valueSats": 546, "type": "pubkeyhash",
   *           "script_hex": "76a914efb0b43fb6c6afb927cdb90e98409acdec16e12f88ac",
   *           "address": "bitcoincash:qrhmpdplkmr2lwf8ekusaxzqntx7c9hp9utzcvkjcr" }
   *       ],
   *       "pinLookup": "found",
   *       "pinIndexScope": null,
   *       "pin": { "matchType": "payment", "cid": "bafkrei...", "pinStatus": "pinned" }
   *     }
   *
   * @apiError (422) UnprocessableEntity The txid is not 64 hex characters (`TX_MALFORMED`).
   * @apiError (404) NotFound The tx is not on the BCH mainnet chain or in the mempool (`TX_NOT_FOUND`).
   * @apiError (502) BadGateway The BCH data provider did not answer (`PROVIDER_DID_NOT_ANSWER`).
   * @apiError (429) TooManyRequests Per-IP budget exhausted, 30/minute (`RATE_LIMITED`).
   * @apiError (500) InternalServerError Unexpected failure (`INTERNAL`).
   *
   * @apiErrorExample {json} Error envelope:
   *     { "success": false, "status": 404, "code": "TX_NOT_FOUND", "message": "Transaction <txid> was not found on the BCH mainnet chain or in the mempool." }
   */
  async getTx (ctx) {
    let txid = ''

    try {
      // Reuse the shared txid validation the public /ipfs routes use, so the
      // path parameter is normalized and rejected identically.
      const rawTxid = ctx && ctx.params ? ctx.params.txid : null
      validateTxidParam(rawTxid)
      txid = rawTxid.trim().toLowerCase()
    } catch (err) {
      this.sendTxError(ctx, 422, TXID_ERROR_MESSAGE)
      return
    }

    const includePin = this.pinParam(ctx) !== '0'

    try {
      const rawTx = await this.fetchTxDocument(txid)

      const pinResult = includePin
        ? await this.lookupPin(txid, rawTx)
        : { pin: null, pinLookup: 'none-indexed' }

      // ?pin=0 is chain-only on purpose: the resolved input values and the fee
      // are provider facts that a retry can change, so they must not be cached
      // forever.
      const doc = projectTx(rawTx, {
        txid,
        pin: pinResult.pin,
        pinLookup: pinResult.pinLookup,
        pinError: pinResult.pinError,
        includePin,
        chainOnly: !includePin
      })

      // A confirmed tx is immutable; an unconfirmed one is not cacheable.
      const confirmed = typeof doc.height === 'number'
      const etag = txEtag(doc.txid, pinResult.pin, includePin)

      ctx.set('ETag', etag)
      ctx.set('Cache-Control', this.cacheControlFor(confirmed, includePin))

      // Answer conditional requests. With ?pin=0 the ETag keys on the txid
      // alone: the chain-only document is immutable by construction.
      const ifNoneMatch = ctx.request && ctx.request.headers
        ? ctx.request.headers['if-none-match']
        : null
      if (this.etagMatches(ifNoneMatch, etag)) {
        ctx.status = 304
        ctx.body = null
        return
      }

      // Set the status before the body so Koa cannot answer 200 for an error
      // and the two can never disagree.
      ctx.status = 200
      ctx.body = doc
    } catch (err) {
      wlogger.error(`Error in bch/controller.js/getTx(): ${err.message}`)

      if (err.status === 404) {
        this.sendTxError(ctx, 404, `Transaction ${txid} was not found on the BCH mainnet chain or in the mempool.`)
      } else if (err.status === 502) {
        this.sendTxError(ctx, 502, `BCH data provider did not answer for txid ${txid}. Try again in a few seconds.`)
      } else {
        this.sendTxError(ctx, 500, 'Internal server error.')
      }
    }
  }

  // Fetch the decoded tx document from the wallet service relay
  // (adapters.bch.getTransaction -> the provider's /bch/txData). Returns the raw
  // document or throws an Error carrying the HTTP status this route answers
  // with: 404 when the chain has no such tx, 502 for any relay/provider
  // failure. Upstream messages are never passed through to the client.
  async fetchTxDocument (txid) {
    let relay

    try {
      relay = await this.adapters.bch.getTransaction([txid])
    } catch (err) {
      const message = err && err.message ? err.message : ''
      throw txError(NOT_FOUND_PATTERN.test(message) ? 404 : 502, message)
    }

    // A relay timeout yields a document-less value.
    if (!relay || typeof relay !== 'object') {
      throw txError(502, 'empty relay response')
    }

    // The relay reports its own errors inside an HTTP 200 as
    // { success: false, status, message }, including "no such mempool or
    // blockchain transaction" as a 422.
    const relayFailed = relay.success === false ||
      (typeof relay.status === 'number' && relay.status !== 200)
    if (relayFailed) {
      const message = relay.message || ''
      throw txError(NOT_FOUND_PATTERN.test(message) ? 404 : 502, message)
    }

    if (!Array.isArray(relay.txData) || !relay.txData.length ||
      !relay.txData[0] || typeof relay.txData[0] !== 'object') {
      throw txError(502, 'relay returned no tx data')
    }

    return relay.txData[0]
  }

  // Look up the pin receipt this txid backs, degrading instead of failing: the
  // tx is a chain fact and the pin record is a service fact, so a pin-service
  // outage must still answer 200 with the full tx document.
  //
  // A miss answers the scoped negative `none-indexed` (plus pinIndexScope:
  // 'single-operator'), never "this tx is not a pin payment": the receipt index
  // is one operator's view, and an entry that aged out would also miss here.
  //
  // PS010 pins are keyed on the payment txid. A claim txid is resolved by the
  // pin-service's exact claimTxid lookup (getPinByClaim): a claim names its
  // payment in its OP_RETURN and does not spend it, so vin[0].txid is not the
  // payment. Only when that lookup definitely misses (404) do we decode the
  // claim OP_RETURN and fall back to the payment-keyed lookup.
  //
  // `unavailable` is not `miss`: a provider 503/timeout/error must never fall
  // through to a chain-derived answer. The record is accepted as a claim match
  // only when its claimTxid is the txid that was asked for.
  async lookupPin (txid, rawTx) {
    // (a) The txid may itself be the payment txid that keys the pin.
    try {
      const pin = await this.useCases.ipfs.getPinByPayment({ txid })
      return { pin, pinLookup: 'found' }
    } catch (err) {
      // 404: no pin record has this payment txid, so try the claim paths below.
      // Anything else (502 timeout, 503 no provider) is a service outage.
      if (err.status !== 404) {
        return { pin: null, pinLookup: 'unavailable', pinError: err.message }
      }
    }

    // (b) The authoritative claim path: an exact match on the record's
    // claimTxid. A non-404 here is an outage, NOT a miss, so it must not fall
    // through to the chain-derived OP_RETURN answer.
    try {
      const pin = await this.useCases.ipfs.getPinByClaim({ txid })
      if (!pin || normalizeTxid(pin.claimTxid) !== normalizeTxid(txid)) {
        return { pin: null, pinLookup: 'none-indexed' }
      }

      return { pin, pinLookup: 'found' }
    } catch (err) {
      if (err.status !== 404) {
        return { pin: null, pinLookup: 'unavailable', pinError: err.message }
      }
    }

    // (c) Only after a definite claim miss: decode the claim OP_RETURN and ask
    // for the payment-keyed record. The claimTxid guard keeps an unrelated
    // payment receipt from attaching to this tx.
    const paymentTxid = claimPaymentTxid(rawTx)
    if (!paymentTxid || paymentTxid === txid) {
      return { pin: null, pinLookup: 'none-indexed' }
    }

    try {
      const pin = await this.useCases.ipfs.getPinByPayment({ txid: paymentTxid })
      if (!pin || normalizeTxid(pin.claimTxid) !== normalizeTxid(txid)) {
        return { pin: null, pinLookup: 'none-indexed' }
      }

      return { pin, pinLookup: 'found' }
    } catch (err) {
      if (err.status === 404) {
        return { pin: null, pinLookup: 'none-indexed' }
      }

      return { pin: null, pinLookup: 'unavailable', pinError: err.message }
    }
  }

  // Read the ?pin query parameter. Defensive because a Koa context without a
  // request URL (as in some test doubles) cannot answer a query string, and
  // the default must still be pin=1.
  pinParam (ctx) {
    try {
      return ctx && ctx.query ? ctx.query.pin : undefined
    } catch (err) {
      return undefined
    }
  }

  cacheControlFor (confirmed, includePin) {
    if (!confirmed) return CACHE_NONE
    return includePin ? CACHE_CONFIRMED : CACHE_IMMUTABLE
  }

  // If-None-Match may be a list, and may be weak.
  etagMatches (header, etag) {
    if (typeof header !== 'string' || !header) return false

    return header
      .split(',')
      .map(value => value.trim())
      .some(value => value === etag || value === `W/${etag}`)
  }

  // Write the campaign error envelope: HTTP status == body.status, a stable
  // machine-readable `code`, JSON only, never cacheable. The envelope is
  // written directly instead of via ctx.throw()/handleError(), which makes Koa
  // render a plain-text body that HTTP clients cannot parse as JSON.
  sendTxError (ctx, status, message, code = TX_ERROR_CODES[status] || 'INTERNAL') {
    if (ctx.set) ctx.set('Cache-Control', CACHE_NONE)

    ctx.status = status
    ctx.body = { success: false, status, code, message }
  }

  // DRY error handler
  handleError (ctx, err) {
    // If an HTTP status is specified by the buisiness logic, use that.
    if (err.status) {
      if (err.message) {
        ctx.throw(err.status, err.message)
      } else {
        ctx.throw(err.status)
      }
    } else {
      // By default use a 422 error if the HTTP status is not specified.
      ctx.throw(422, err.message)
    }
  }
}

// Decode field 2 (the payment txid) from a PS010 §5.1 claim OP_RETURN:
// script prefix `6a04 00510000`, then a 32-byte push holding the raw payment
// txid, then the CID and filename pushes. A claim names its payment in this
// OP_RETURN; it does not spend the payment. The nulldata-on-vout-0 guard keeps
// every ordinary tx (and every non-pin payment) to a single pin lookup.
// Returns null when the claim cannot be decoded, never a wrong txid.
function claimPaymentTxid (rawTx) {
  if (!rawTx || !Array.isArray(rawTx.vout) || !rawTx.vout.length) return null

  const firstOut = rawTx.vout.find(out => out && out.n === 0) || rawTx.vout[0]
  const spk = firstOut && firstOut.scriptPubKey
  if (!spk || spk.type !== 'nulldata') return null

  const scriptHex = typeof spk.hex === 'string' ? spk.hex.trim() : ''
  // 12 hex chars for the prefix, then the field-2 push: 0x20 (32 bytes) and
  // the 64 hex chars of the payment txid.
  if (!/^6a0400510000/i.test(scriptHex)) return null
  if (scriptHex.length < 14 + 64) return null
  if (scriptHex.slice(12, 14).toLowerCase() !== '20') return null

  const paymentTxid = scriptHex.slice(14, 14 + 64).toLowerCase()
  if (!/^[0-9a-f]{64}$/.test(paymentTxid)) return null

  return paymentTxid
}

// An Error carrying the HTTP status this route must answer with.
function txError (status, message) {
  const err = new Error(message)
  err.status = status
  return err
}

// module.exports = BchRESTControllerLib
export default BchRESTControllerLib
