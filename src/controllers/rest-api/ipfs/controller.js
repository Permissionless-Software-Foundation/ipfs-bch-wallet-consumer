/*
  REST API Controller library for the /ipfs route
*/

// Global npm libraries
import mime from 'mime-types'

// Local libraries
import wlogger from '../../../adapters/wlogger.js'
import config from '../../../../config/index.js'
import { validatePinClaimBody } from '../middleware/pin-claim-validation.js'
import { authorizeProviderSwitch } from '../middleware/provider-admin-auth.js'

class IpfsRESTControllerLib {
  constructor (localConfig = {}) {
    // Dependency Injection.
    this.adapters = localConfig.adapters
    if (!this.adapters) {
      throw new Error(
        'Instance of Adapters library required when instantiating /ipfs REST Controller.'
      )
    }
    this.useCases = localConfig.useCases
    if (!this.useCases) {
      throw new Error(
        'Instance of Use Cases library required when instantiating /ipfs REST Controller.'
      )
    }

    // Encapsulate dependencies
    // this.UserModel = this.adapters.localdb.Users
    // this.userUseCases = this.useCases.user
    this.config = localConfig.config || config

    // Bind 'this' object to all subfunctions
    this.getStatus = this.getStatus.bind(this)
    this.getPeers = this.getPeers.bind(this)
    this.getRelays = this.getRelays.bind(this)
    this.handleError = this.handleError.bind(this)
    this.connect = this.connect.bind(this)
    this.getThisNode = this.getThisNode.bind(this)
    this.viewFile = this.viewFile.bind(this)
    this.getService = this.getService.bind(this)
    this.getProviders = this.getProviders.bind(this)
    this.postProvider = this.postProvider.bind(this)
    this.getFileInfo = this.getFileInfo.bind(this)
    this.getPins = this.getPins.bind(this)
    this.getPaymentAddress = this.getPaymentAddress.bind(this)
    this.getPinStatus = this.getPinStatus.bind(this)
    this.getPinByPayment = this.getPinByPayment.bind(this)
    this.cid2json = this.cid2json.bind(this)
    this.downloadFile = this.downloadFile.bind(this)
    this.pinClaim = this.pinClaim.bind(this)
    this.pinClaimErrorStatus = this.pinClaimErrorStatus.bind(this)
  }

  /**
   * @api {get} /ipfs Get status on IPFS infrastructure
   * @apiPermission public
   * @apiName GetIpfsStatus
   * @apiGroup REST IPFS
   *
   * @apiExample Example usage:
   * curl -H "Content-Type: application/json" -X GET localhost:5001/ipfs
   *
   */
  async getStatus (ctx) {
    try {
      const status = await this.adapters.ipfs.getStatus()

      ctx.body = { status }
    } catch (err) {
      wlogger.error('Error in ipfs/controller.js/getStatus(): ')
      // ctx.throw(422, err.message)
      this.handleError(ctx, err)
    }
  }

  /**
   * @api {post} /ipfs/peers Get information on IPFS peers this node is connected to
   * @apiPermission public
   * @apiName GetIpfsPeers
   * @apiGroup REST IPFS
   *
   * @apiParam {Boolean} [showAll=false] Whether to include detailed peer data
   *
   * @apiExample Example usage:
   * curl -H "Content-Type: application/json" -X POST localhost:5001/ipfs/peers \
   *   -d '{"showAll": false}'
   *
   * @apiSuccess {Object[]} peers Array of peer objects
   * @apiSuccess {String} peers[].peer Peer ID
   * @apiSuccess {String} peers[].name Peer name
   * @apiSuccess {String} peers[].protocol Protocol used by the peer
   * @apiSuccess {String} peers[].version Peer version
   * @apiSuccess {String} peers[].connectionAddr Connection address
   * @apiSuccess {Object} [peers[].peerData] Detailed peer data (when showAll=true)
   */
  async getPeers (ctx) {
    try {
      const showAll = ctx.request.body.showAll

      const peers = await this.adapters.ipfs.getPeers(showAll)

      ctx.body = { peers }
    } catch (err) {
      wlogger.error('Error in ipfs/controller.js/getPeers(): ')
      // ctx.throw(422, err.message)
      this.handleError(ctx, err)
    }
  }

  /**
   * @api {post} /ipfs/relays Get data about the known Circuit Relays
   * @apiPermission public
   * @apiName GetIpfsRelays
   * @apiGroup REST IPFS
   *
   * @apiDescription Returns information about Circuit Relays, both v1 and v2, that this node knows about. V2 relays are hydrated with peer data from the connected peers list.
   *
   * @apiExample Example usage:
   * curl -H "Content-Type: application/json" -X POST localhost:5001/ipfs/relays
   *
   * @apiSuccess {Object} relays Object containing relay information
   * @apiSuccess {Object[]} relays.v2Relays Array of v2 Circuit Relay objects
   * @apiSuccess {String} relays.v2Relays[].ipfsId IPFS ID of the relay
   * @apiSuccess {String} relays.v2Relays[].name Name of the relay (hydrated from peer data)
   * @apiSuccess {String} relays.v2Relays[].description Description of the relay (hydrated from peer data)
   * @apiSuccess {Object[]} relays.v1Relays Array of v1 Circuit Relay configurations
   */
  // Get data about the known Circuit Relays. Hydrate with data from peers list.
  async getRelays (ctx) {
    try {
      const relays = await this.adapters.ipfs.getRelays()

      ctx.body = { relays }
    } catch (err) {
      wlogger.error('Error in ipfs/controller.js/getRelays(): ')
      // ctx.throw(422, err.message)
      this.handleError(ctx, err)
    }
  }

  /**
   * @api {post} /ipfs/connect Connect to a specific IPFS peer
   * @apiPermission public
   * @apiName ConnectToIpfsPeer
   * @apiGroup REST IPFS
   *
   * @apiDescription Attempts to establish a connection to a specific IPFS peer using the provided multiaddr. Optionally returns detailed information about the connection.
   *
   * @apiParam {String} multiaddr Multiaddress of the peer to connect to (required)
   * @apiParam {Boolean} [getDetails=false] Whether to return detailed connection information
   *
   * @apiExample Example usage:
   * curl -H "Content-Type: application/json" -X POST localhost:5001/ipfs/connect \
   *   -d '{"multiaddr": "/ip4/161.35.99.207/tcp/4001/p2p/12D3KooWDtj9cfj1SKuLbDNKvKRKSsGN8qivq9M8CYpLPDpcD5pu", "getDetails": false}'
   *
   * @apiSuccess {Boolean} success Indicates whether the connection attempt was successful
   * @apiSuccess {Object} [details] Additional connection details (when getDetails=true)
   */
  async connect (ctx) {
    try {
      const multiaddr = ctx.request.body.multiaddr
      const getDetails = ctx.request.body.getDetails

      // console.log('this.adapters.ipfs.ipfsCoordAdapter.ipfsCoord.adapters.ipfs: ', this.adapters.ipfs.ipfsCoordAdapter.ipfsCoord.adapters.ipfs)
      const result = await this.adapters.ipfs.ipfsCoordAdapter.ipfsCoord.adapters.ipfs.connectToPeer({ multiaddr, getDetails })
      // console.log('result: ', result)

      ctx.body = result
    } catch (err) {
      wlogger.error('Error in ipfs/controller.js/connect():', err)
      // ctx.throw(422, err.message)
      this.handleError(ctx, err)
    }
  }

  /**
   * @api {get} /ipfs/node Get a copy of the thisNode object from helia-coord
   * @apiPermission public
   * @apiName GetThisNode
   * @apiGroup REST IPFS
   *
   * @apiExample Example usage:
   * curl -H "Content-Type: application/json" -X GET localhost:5001/ipfs/node
   *
   */
  async getThisNode (ctx) {
    try {
      const thisNode = this.adapters.ipfs.ipfsCoordAdapter.ipfsCoord.thisNode

      ctx.body = { thisNode }
    } catch (err) {
      wlogger.error('Error in ipfs/controller.js/getThisNode(): ')
      // ctx.throw(422, err.message)
      this.handleError(ctx, err)
    }
  }

  /**
   * @api {get} /ipfs/view/:cid Retrieve and display a file via its IPFS CID
   * @apiPermission public
   * @apiName GetCidView
   * @apiGroup REST IPFS
   *
   * @apiExample Example usage:
   * curl -H "Content-Type: application/json" -X GET localhost:5001/ipfs/view/bafkreieaqtdhfywyddomswogynzymukosqqgqo7lkt5lch2zwfnc55m6om
   *
   */
  async viewFile (ctx) {
    try {
      const { cid } = ctx.params

      // const file = await this.adapters.ipfs.ipfs.blockstore.get(cid)
      // return file

      // const cid = ctx.params.cid

      const { filename, readStream } = await this.useCases.ipfs.downloadCid({ cid })

      // ctx.body = ctx.req.pipe(readStream)

      // Lookup the mime type from the filename.
      const contentType = mime.lookup(filename)

      ctx.set('Content-Type', contentType)
      ctx.set(
        'Content-Disposition',
        // 'inline; filename="' + filename + '"'
        `inline; filename="${filename}"`
      )
      ctx.body = readStream
    } catch (err) {
      console.log('Error in ipfs/controller.js/viewFile(): ', err)
      this.handleError(ctx, err)
    }
  }

  /**
   * @api {get} /ipfs/download/:cid Download a file via its IPFS CID
   * @apiPermission public
   * @apiName GetCidDownload
   * @apiGroup REST IPFS
   * @apiDescription Download a file via its IPFS CID. Returns a readable stream.
   *
   * @apiExample Example usage:
   * curl -H "Content-Type: application/json" -X GET localhost:5001/ipfs/download/bafkreieaqtdhfywyddomswogynzymukosqqgqo7lkt5lch2zwfnc55m6om
   */
  async downloadFile (ctx) {
    try {
      const { cid } = ctx.params

      const { readStream } = await this.useCases.ipfs.downloadCid({ cid })

      ctx.body = readStream
    } catch (err) {
      console.log('Error in ipfs/controller.js/downloadFile(): ', err)
      this.handleError(ctx, err)
    }
  }

  /**
   * @api {get} /ipfs/service Get the IPFS ID for the File Pin service
   * @apiPermission public
   * @apiName GetService
   * @apiGroup REST IPFS
   * @apiDescription Get the IPFS ID for the ipfs-file-pin-service node that
   * this app is using to retrieve file data from.
   *
   * @apiExample Example usage:
   * curl -H "Content-Type: application/json" -X GET localhost:5015/ipfs/service
   *
   */
  async getService (ctx) {
    try {
      const selectedIpfsFileProvider = this.adapters.ipfs.ipfsCoordAdapter.state.selectedIpfsFileProvider

      ctx.body = {
        success: true,
        selectedIpfsFileProvider
      }
    } catch (err) {
      // wlogger.error('Error in ipfs/controller.js/getService(): ', err)
      console.log('Error in ipfs/controller.js/getService(): ', err)
      this.handleError(ctx, err)
    }
  }

  /**
   * @api {get} /ipfs/providers List the discovered ipfs-file-pin-service providers
   * @apiPermission public
   * @apiName GetIpfsFileProviders
   * @apiGroup REST IPFS
   * @apiDescription Returns the ipfs-file-pin-service providers this node has
   * discovered, the currently selected provider, and whether the selection is
   * frozen by an environment variable.
   *
   * @apiExample Example usage:
   * curl -H "Content-Type: application/json" -X GET localhost:5015/ipfs/providers
   *
   * @apiSuccess {Object[]} providers Discovered pin-service providers.
   * @apiSuccess {String} providers[].provider IPFS ID of the provider.
   * @apiSuccess {String} providers[].name Name announced by the provider.
   * @apiSuccess {String} providers[].protocol Protocol of the provider.
   * @apiSuccess {String} providers[].version Version of the provider.
   * @apiSuccess {String} providers[].connectionAddr Multiaddr of the provider.
   * @apiSuccess {Object} providers[].peerData Raw ipfs-coord peer data.
   * @apiSuccess {String|null} selected IPFS ID of the selected provider.
   * @apiSuccess {Boolean} frozen True if env variables pin the selection.
   * @apiSuccess {String|null} envPreferred Provider ID pinned by
   * PREFERRED_IPFS_FILE_PROVIDER.
   */
  async getProviders (ctx) {
    try {
      const ipfsCoordAdapter = this.adapters.ipfs.ipfsCoordAdapter

      const providers = ipfsCoordAdapter.getIpfsFileProviders()
      const selected = ipfsCoordAdapter.state.selectedIpfsFileProvider || null
      const frozen = ipfsCoordAdapter.isIpfsFileProviderFrozen()
      const envPreferred = ipfsCoordAdapter.config.preferredIpfsFileProvider || null

      ctx.body = { providers, selected, frozen, envPreferred }
    } catch (err) {
      wlogger.error('Error in ipfs/controller.js/getProviders(): ', err.message)
      this.handleError(ctx, err)
    }
  }

  /**
   * @api {post} /ipfs/provider Select the ipfs-file-pin-service provider
   * @apiPermission admin
   * @apiName PostIpfsFileProvider
   * @apiGroup REST IPFS
   * @apiDescription Select which discovered ipfs-file-pin-service this node
   * proxies pin operations to, without a restart.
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
   * curl -H "Content-Type: application/json" -H "x-provider-admin-token: $IPFS_PROVIDER_ADMIN_TOKEN" -X POST -d '{ "provider": "QmXtHADckCmT6jodpAgn3TcDQWjC29gQd2fKKHDTpo8DJT" }' localhost:5015/ipfs/provider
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
      const body = ctx.request.body || {}
      const providerId = body.provider

      // Auth first, and before any freeze check or state change: on a
      // public/shared consumer this route must be unusable unless the
      // operator explicitly unlocked it. Nothing is mutated on failure.
      const auth = authorizeProviderSwitch(ctx, this.config.ipfsProviderAdminToken)
      if (!auth.ok) {
        ctx.throw(auth.status, auth.message)
      }

      const ipfsCoordAdapter = this.adapters.ipfs.ipfsCoordAdapter

      // Mirror /bch/provider: refuse to switch providers when an environment
      // variable pins the selection.
      if (ipfsCoordAdapter.isIpfsFileProviderFrozen()) {
        throw new Error('Consumer has PREFERRED_IPFS_FILE_PROVIDER or FREEZE_IPFS_FILE_PROVIDER set in environment variable. Refusing to switch file-pin providers.')
      }

      await ipfsCoordAdapter.selectIpfsFileProvider(providerId)

      ctx.body = { success: true }
    } catch (err) {
      wlogger.error('Error in ipfs/controller.js/postProvider(): ', err.message)
      this.handleError(ctx, err)
    }
  }

  /**
   * @api {get} /ipfs/file-info/:cid Get file pin info about a CID
   * @apiPermission public
   * @apiName GetFileInfo
   * @apiGroup REST IPFS
   * @apiDescription Get file metadata and pin status information give a CID.
   *
   * @apiExample Example usage:
   * curl -H "Content-Type: application/json" -X GET localhost:5015/ipfs/file-info/bafkreieaqtdhfywyddomswogynzymukosqqgqo7lkt5lch2zwfnc55m6om
   *
   */
  async getFileInfo (ctx) {
    try {
      const { cid } = ctx.params

      const ipfsFiles = this.adapters.ipfsFiles

      const metadata = await ipfsFiles.getFileMetadata({ cid })
      console.log('getCidMetadata() metadata: ', metadata)

      ctx.body = metadata
    } catch (err) {
      console.log('Error in ipfs/controller.js/getFileInfo(): ', err)
      this.handleError(ctx, err)
    }
  }

  /**
   * @api {get} /ipfs/pins Get info on latest 20 pinned files
   * @apiPermission public
   * @apiName GetPins
   * @apiGroup REST IPFS
   * @apiDescription Returns an array of the latest 20 pinned files.
   *
   * @apiExample Example usage:
   * curl -H "Content-Type: application/json" -X GET localhost:5015/ipfs/pins
   *
   */
  async getPins (ctx) {
    try {
      const { page } = ctx.params

      const ipfsFiles = this.adapters.ipfsFiles

      const pinData = await ipfsFiles.getPins({ page })
      console.log('getPins() pinData: ', pinData)

      ctx.body = pinData
    } catch (err) {
      console.log('Error in ipfs/controller.js/getPins(): ', err)
      this.handleError(ctx, err)
    }
  }

  /**
   * @api {get} /ipfs/payment-address Get the BCH address and rate to pay for a pin
   * @apiPermission public
   * @apiName GetPaymentAddress
   * @apiGroup REST IPFS
   * @apiDescription Returns the payout address and the sats-per-MB rate of the
   * selected ipfs-file-pin-service, relayed over IPFS. A client must pay this
   * quote before submitting a Pin Claim (PS010 v2.0.0 §6, step 1).
   *
   * The document is the provider's own /ipfs/payment-address response: address
   * and satsPerMb, plus validFromHeight and registryTxid when the provider's
   * optional pool registry is configured.
   *
   * @apiExample Example usage:
   * curl -H "Content-Type: application/json" -X GET localhost:5001/ipfs/payment-address
   *
   * @apiSuccess {String} address BCH address to pay.
   * @apiSuccess {Number} satsPerMb Price in satoshis per MB.
   * @apiSuccess {Number} [validFromHeight] First block height of the registry epoch.
   * @apiSuccess {String} [registryTxid] Announcement txid of the registry epoch.
   *
   * @apiSuccessExample {json} Success-Response:
   *     HTTP/1.1 200 OK
   *     {
   *       "address": "bitcoincash:qrhmpdplkmr2lwf8ekusaxzqntx7c9hp9utzcvkjcr",
   *       "satsPerMb": 2000
   *     }
   *
   * @apiError (503) ServiceUnavailable No provider is selected yet, or the
   * provider refuses to quote a payment (misconfiguration).
   * @apiError (502) BadGateway The provider did not return a usable quote.
   */
  async getPaymentAddress (ctx) {
    try {
      const paymentAddress = await this.useCases.ipfs.getPaymentAddress()

      ctx.body = paymentAddress
    } catch (err) {
      wlogger.error('Error in ipfs/controller.js/getPaymentAddress(): ', err.message)
      this.handleError(ctx, err)
    }
  }

  /**
   * @api {get} /ipfs/pin-status/:cid Get the pin status of a CID
   * @apiPermission public
   * @apiName GetPinStatus
   * @apiGroup REST IPFS
   * @apiDescription Returns the pin-status record held by the selected
   * ipfs-file-pin-service for a CID, relayed over IPFS. The document is the
   * same one the provider serves from its own /ipfs/pin-status/:cid.
   *
   * @apiParam {String} cid CID of the file to look up.
   *
   * @apiExample Example usage:
   * curl -H "Content-Type: application/json" -X GET localhost:5001/ipfs/pin-status/bafybeied3zdwdiro7fqytyha2yfband4lwcrtozmf6shynylt3kexh26dq
   *
   * @apiSuccess {String} proofOfBurnTxid BCH payment txid for this pin.
   * @apiSuccess {String} cid CID of the pinned file.
   * @apiSuccess {String} filename Filename of the pinned file.
   * @apiSuccess {String} claimTxid Pin Claim txid.
   * @apiSuccess {Boolean} validClaim Whether the claim was validated.
   * @apiSuccess {Boolean} dataPinned Whether the data has been pinned.
   * @apiSuccess {Number} [fileSize] Size of the file in bytes.
   * @apiSuccess {String} [payoutAddress] Address the pin was paid to.
   * @apiSuccess {Number} [satsPaid] Satoshis paid for the pin.
   *
   * @apiError (404) NotFound The provider holds no pin status for this CID.
   * @apiError (503) ServiceUnavailable No provider is selected yet.
   * @apiError (502) BadGateway The provider did not return a pin-status document.
   */
  async getPinStatus (ctx) {
    try {
      const { cid } = ctx.params

      const pinStatus = await this.useCases.ipfs.getPinStatus({ cid })

      ctx.body = pinStatus
    } catch (err) {
      wlogger.error('Error in ipfs/controller.js/getPinStatus(): ', err.message)
      this.handleError(ctx, err)
    }
  }

  /**
   * @api {get} /ipfs/pin-by-payment/:txid Get the pin claim backed by a payment txid
   * @apiPermission public
   * @apiName GetPinByPayment
   * @apiGroup REST IPFS
   * @apiDescription Returns the pin claim that a BCH payment txid bought, held
   * by the selected ipfs-file-pin-service and relayed over IPFS. The document
   * is the same one the provider serves from its own
   * /ipfs/pin-by-payment/:txid, so a payment txid can be checked for the CID it
   * pinned (and whether that CID is pinned) without a browser.
   *
   * `pinStatus` is the discriminator to branch on: `pinned`, `awaiting-pin`,
   * `pending` or `rejected`. Do not read the JSON-RPC envelope `status` field
   * (always 200) as the pin state.
   *
   * @apiParam {String} txid BCH payment txid (64 hex characters, case-insensitive).
   *
   * @apiExample Example usage:
   * curl -H "Content-Type: application/json" -X GET localhost:5001/ipfs/pin-by-payment/52dd6c80fbdc93c79b2421fe3cb5e610f9ab41da629acc5fdf2943776445f6a9
   *
   * @apiSuccess {Number} schemaVersion Document schema version (currently 1).
   * @apiSuccess {String} paymentTxid The payment that bought the pin.
   * @apiSuccess {String} proofOfBurnTxid Same value, under the pin-service wire/DB key.
   * @apiSuccess {String} cid CID this payment pinned.
   * @apiSuccess {String} filename Claimed filename (not trusted content).
   * @apiSuccess {String} claimTxid Claim OP_RETURN txid that names the payment.
   * @apiSuccess {String} pinStatus One of pinned | awaiting-pin | pending | rejected.
   * @apiSuccess {Boolean} validClaim Whether the claim was validated (null = not yet evaluated).
   * @apiSuccess {Boolean} dataPinned Whether the provider holds the bytes.
   * @apiSuccess {Boolean} pinned Alias of dataPinned.
   * @apiSuccess {Number} satsPaid Satoshis the payment paid to payoutAddress.
   * @apiSuccess {Number} paid Alias of satsPaid.
   * @apiSuccess {String} payoutAddress Address the payment was validated against.
   * @apiSuccess {String} paymentKind bch-payment (Phase 1) or bch-pool (registry tier).
   * @apiSuccess {String} address Claim submitter address.
   * @apiSuccess {Number} [fileSize] Size of the file in bytes.
   * @apiSuccess {Number} recordTime Claim intake time, ms epoch.
   * @apiSuccess {Number} time Alias of recordTime.
   * @apiSuccess {String} recordedAt recordTime as an ISO 8601 UTC timestamp.
   * @apiSuccess {String} [lighthouseStatus] Lighthouse mirror state.
   * @apiSuccess {String} [lighthouseCid] CID confirmed on Lighthouse.
   * @apiSuccess {String} downloadLink Provider download link for the CID.
   * @apiSuccess {String} viewLink Provider view link for the CID.
   * @apiSuccess {String} [registryTxid] Registry epoch announcement txid, when pool-tier.
   * @apiSuccess {Number} [epochValidFromHeight] Registry epoch start height, when pool-tier.
   * @apiSuccess {Number} [epochSatsPerMb] Rate in force when the claim was accepted.
   *
   * @apiError (422) UnprocessableEntity The txid is not 64 hex characters.
   * @apiError (404) NotFound The provider holds no pin claim for this payment txid.
   * @apiError (503) ServiceUnavailable No provider is selected yet.
   * @apiError (502) BadGateway The provider did not return a pin-by-payment document.
   *
   * @apiErrorExample {json} Error envelope:
   *     { "success": false, "status": 404, "message": "No pin claim found for payment txid ..." }
   */
  async getPinByPayment (ctx) {
    try {
      const { txid } = ctx.params

      const pin = await this.useCases.ipfs.getPinByPayment({ txid })

      ctx.body = pin
    } catch (err) {
      wlogger.error('Error in ipfs/controller.js/getPinByPayment(): ', err.message)

      // The use case throws Errors carrying an HTTP status (404 unknown
      // payment txid, 422 malformed/missing txid, 503 no provider selected,
      // 502 relay failure). Answer with a JSON error envelope instead of
      // handleError(), which ctx.throw()s and makes Koa render a plain-text
      // body that HTTP clients cannot parse as JSON.
      const status = err.status || 422
      ctx.status = status
      ctx.body = {
        success: false,
        status,
        message: err.message || 'The ipfs-file-pin-service returned an error.'
      }
    }
  }

  /**
   * @api {get} /ipfs/cid2json/:cid Given a CID, retrieve a JSON object
   * @apiPermission public
   * @apiName GetCid2Json
   * @apiGroup REST IPFS
   * @apiDescription Given a CID, retrieve a JSON object.
   * If the CID does not resolves to a JSON file, then an error is thrown.
   *
   * @apiExample Example usage:
   * curl -H "Content-Type: application/json" -X GET localhost:5015/ipfs/cid2json/bafkreigbgrvpagnmrqz2vhofifrqobigsxkdvnvikf5iqrkrbwrzirazhm
   *
   */
  async cid2json (ctx) {
    try {
      const { cid } = ctx.params

      const json = await this.useCases.ipfs.cid2json({ cid })

      ctx.body = json
    } catch (err) {
      console.log('Error in ipfs/controller.js/cid2json(): ', err.message)
      this.handleError(ctx, err)
    }
  }

  /**
   * @api {post} /ipfs/pin-claim Process pin claim.
   * @apiPermission public
   * @apiName PinClaim
   * @apiGroup REST IPFS
   * @apiDescription Process pin claim.
   *
   * `paymentTxid` is the PS010 v2 canonical name for the BCH payment txid
   * that paid for the pin. The legacy `proofOfBurnTxid` key is still accepted
   * as an alias. The field name sent to ipfs-file-pin-service remains
   * `proofOfBurnTxid`, its frozen wire/DB key.
   *
   * @apiExample Example usage:
   * curl -H "Content-Type: application/json" -X POST -d '{ "paymentTxid": "be4b63156c93f58ed311d403d9f756deda9abbc81d0fef8fbe5d769538b4261c", "cid": "bafybeied3zdwdiro7fqytyha2yfband4lwcrtozmf6shynylt3kexh26dq", "claimTxid": "c71e2f2cdf8658d90c61ac6183b8ffeeb359779807b317386044705d8352f0f2", "filename": "mutable-67ccefcca67097473e78ca10.json", "address": "bitcoincash:qqs2wrahl6azn9qdyrmp9ygeejqvzr8ruv7e9m30fr" }' http://localhost:5001/ipfs/pin-claim   *
   *
   * @apiParam {String} paymentTxid BCH payment txid (64 hex). Legacy
   * `proofOfBurnTxid` is accepted as an alias.
   *
   * @apiSuccess {String} [proofOfBurnTxid] Echo of the pin-service wire/DB key.
   * @apiSuccess {String} [paymentTxid] Same value as `proofOfBurnTxid`,
   * under the PS010 v2 canonical name.
   *
   * @apiError UnprocessableEntity Missing/invalid fields (including a
   * non-64-hex `paymentTxid`) or a rejected pin claim (F2/F4/F6/F8).
   *
   * @apiError (503) ServiceUnavailable The pin-service is misconfigured (F7).
   */
  async pinClaim (ctx) {
    try {
      const body = ctx.request.body || {}

      // Fail fast on a missing or malformed payment reference. Relaying it
      // would cost the pin-service a 3s sleep and two chain fetches, and
      // JSON.stringify() would silently drop an undefined value.
      validatePinClaimBody(body)

      // Normalize the accepted input names (`paymentTxid` canonical, legacy
      // `proofOfBurnTxid` alias) before relaying. The adapter will still send
      // the frozen `proofOfBurnTxid` wire key to the pin-service.
      const paymentTxid = body.paymentTxid || body.proofOfBurnTxid
      const normalizedBody = { ...body, paymentTxid }

      const result = await this.useCases.ipfs.pinClaim(normalizedBody)

      // Preserve the existing response shape for callers, adding `details`
      // only when the pin-service supplied it. If the service echoed its
      // wire/DB key, expose it under the canonical name too.
      const response = {
        success: result.success === true,
        message: result.message || result.details
      }
      if (result.details !== undefined) {
        response.details = result.details
      }
      if (result.proofOfBurnTxid !== undefined) {
        response.proofOfBurnTxid = result.proofOfBurnTxid
        response.paymentTxid = result.paymentTxid !== undefined
          ? result.paymentTxid
          : result.proofOfBurnTxid
      }

      // The pin-service verdict is authoritative. Never answer 2xx for a
      // rejection, even though the old use case dropped the verdict details.
      const verdict = `${result.details || ''} ${result.message || ''}`
      const rejected = result.success !== true || /\bF[1-9]\b/.test(verdict)

      if (rejected) {
        response.success = false
        ctx.status = this.pinClaimErrorStatus(result)
      } else {
        ctx.status = 200
      }

      ctx.body = response
    } catch (err) {
      console.log('Error in ipfs/controller.js/pinClaim(): ', err.message)
      this.handleError(ctx, err)
    }
  }

  // Translate a pin-service rejection into an HTTP status. F7 is a pin-service
  // misconfiguration (503); payment rejections such as F2/F4/F6/F8 are client
  // visible 422s. Any other 4xx/5xx status from the pin-service is preserved.
  pinClaimErrorStatus (result = {}) {
    const verdict = `${result.details || ''} ${result.message || ''}`

    if (/\bF7\b/.test(verdict) || Number(result.status) === 503) return 503
    if (/\bF[1-9]\b/.test(verdict)) return 422

    const status = Number(result.status)
    if (Number.isInteger(status) && status >= 400 && status <= 599) {
      return status
    }

    return 422
  }

  // DRY error handler
  handleError (ctx, err) {
    // console.log('handleError() err.status: ', err.status)
    // console.log('handleError() err.message: ', err.message)

    // If an HTTP status is specified by the buisiness logic, use that.
    if (err.status) {
      if (err.message) {
        ctx.throw(err.status, err.message)
      } else {
        ctx.throw(err.status)
      }
    } else {
      // console.log(`handleError() err.message: ${err.message}`)
      // By default use a 422 error if the HTTP status is not specified.
      ctx.throw(422, err.message)
    }
  }
}

// module.exports = IpfsRESTControllerLib
export default IpfsRESTControllerLib
