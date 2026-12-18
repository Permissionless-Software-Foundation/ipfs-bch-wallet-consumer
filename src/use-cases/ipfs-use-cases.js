/*
  Use cases for working with IPFS.
*/

// Global npm libraries
// import Wallet from 'minimal-slp-wallet'
// import { CID } from 'multiformats'
// import RetryQueue from '@chris.troutner/retry-queue'
// import { exporter } from 'ipfs-unixfs-exporter'
import { Duplex } from 'stream'
import { CID } from 'multiformats'

// Local libraries
// import PinEntity from '../entities/pin.js'
import config from '../../config/index.js'

// const PSF_TOKEN_ID = '38e97c5d7d3585a2cbf3f9580c82ca33985f9cb0845d4dcce220cb709f9538b0'

class IpfsUseCases {
  constructor (localConfig = {}) {
    // console.log('User localConfig: ', localConfig)
    this.adapters = localConfig.adapters
    if (!this.adapters) {
      throw new Error(
        'Instance of adapters must be passed in when instantiating IPFS Use Cases library.'
      )
    }

    // Encapsulate dependencies
    this.config = localConfig.config || config
    this.CID = CID

    // Bind 'this' object to all class subfunctions.
    this.downloadCid = this.downloadCid.bind(this)
    // this.downloadCid2 = this.downloadCid2.bind(this)
    this.getPsffppSatsPerMb = this.getPsffppSatsPerMb.bind(this)
    this.getCidMetadata = this.getCidMetadata.bind(this)
    this.cid2json = this.cid2json.bind(this)
    this.pinClaim = this.pinClaim.bind(this)
    this.getPaymentAddress = this.getPaymentAddress.bind(this)
    this.getPinStatus = this.getPinStatus.bind(this)
    this.getPinByClaim = this.getPinByClaim.bind(this)
    this.relayError = this.relayError.bind(this)

    // State
    this.currentSatsPerMb = null // Cached PSFFPP pin price, in sats per MB.
    this.lastPriceUpdate = null // Used to periodically refresh the pin price.
  }

  // Download a pinned file, given its CID.
  // Returns a readable stream.
  async downloadCid (inObj = {}) {
    try {
      let { cid } = inObj

      if (!cid) throw new Error('CID is undefined')

      // const Pins = this.adapters.localdb.Pins
      // let existingModel = await Pins.find({ cid })
      // existingModel = existingModel[0]
      // console.log('existingModel: ', existingModel)

      // if (!existingModel) {
      //   throw new Error(`Database model for CID ${cid} does not exist.`)
      // }
      //
      // if (!existingModel.dataPinned) {
      //   throw new Error('File has not been pinned. Not available.')
      // }

      const filename = await this.getCidMetadata({ cid })

      const helia = this.adapters.ipfs.ipfs

      const cidClass = this.CID.parse(cid)

      // Download the file from other nodes.
      await helia.blockstore.get(cidClass)

      // list cid content, to dermine if this is a file-based or directory-based CID.
      const contentArray = []
      for await (const file of helia.fs.ls(cid)) {
        contentArray.push(file)
      }

      // Handle directory-based CIDs. This is used by Token Tiger for mutable and immutable token data.
      /**
      *  If the cid is a directory
       * The next block of code sends a html page with a list of links with the file names into the directory.
       * Skipping this code delivers directly the first file detected in the directory.
       */
      const isDir = contentArray[0].path.match('/') // TODO : looking for a better way to detect if is a directory
      // 'listDir' is a flag to ignore this code on /download endpoint.
      if (isDir) {
        console.log('This CID is a directory. contentArray[0]: ', contentArray[0])
        cid = `${cid}/${contentArray[0].name}`

        // throw new Error('CID is a directory. Not supported yet.')
        // const stream = new Stream.Readable({ read () { } })
        // for (let i = 0; i < contentArray.length; i++) {
        //   const cont = contentArray[i]
        //   // List all paths excluding root path.
        //   if (cont.path !== cid) {
        //     // Add links to the gateway with the format  cid/:filename
        //     stream.push(`<a href='${this.config.domainName}/ipfs/view/${cid}/${cont.name}' >/${cont.name} ( CID:  ${cont.cid} )</a><hr />`)
        //   }
        // }

        // stream.push(null)
        // // return fileName as html because the controller the library <mime.lookup> sends it as html
        // return { readStream: stream }
      } else {
        console.log('This CID is not a directory.')
      }

      // Convert the file to a Buffer.
      const fileChunks = []
      for await (const chunk of helia.fs.cat(cid)) {
        fileChunks.push(chunk)
      }
      const fileBuf = Buffer.concat(fileChunks)

      // Convert the Buffer into a readable stream
      const bufferToStream = (myBuffer) => {
        const tmp = new Duplex()
        tmp.push(myBuffer)
        tmp.push(null)
        return tmp
      }
      const readStream = bufferToStream(fileBuf)

      // const filename = 'test.jpg'

      return { filename, readStream }
    } catch (err) {
      console.error('Error in use-cases/ipfs.js/dowloadCid()')
      throw err
    }
  }

  // Get the BCH price, in satoshis per megabyte, to pin 1MB of content to the
  // PSFFPP network.
  //
  // PS010 v2 (the BCH payment model) retired PSF-token pricing: a pin is paid
  // for by a BCH payment TX, so there is no on-chain PSF write price left to
  // look up. This replaces the deprecated psffpp getMcWritePrice() lookup.
  //
  // The rate is operator-configured (SATS_PER_MB, default 5084 sats/MB) and
  // served straight from config, mirroring the /price/psffpp endpoint in
  // psf-bch-api: answering a price request never needs an outbound call.
  //
  // psffpp 1.4.1 exports requiredSatsBCH({ fileSizeBytes, satsPerMb }), but it
  // is not a price source. It takes satsPerMb (plus a file size) as *input*
  // and returns the total claim cost. A quote endpoint has no file size, so
  // that helper can not replace the config read here.
  async getPsffppSatsPerMb (inObj = {}) {
    try {
      const now = new Date()
      const sixHours = 1000 * 60 * 60 * 6

      // The six-hour refresh cadence is retained from the deprecated
      // getMcWritePrice() path: the configured rate is re-read periodically
      // instead of being captured once at startup.
      if (
        this.currentSatsPerMb !== null &&
        this.lastPriceUpdate + sixHours > now.getTime()
      ) {
        return this.currentSatsPerMb
      }

      const satsPerMb = this.config.satsPerMb

      // Fail closed. A missing or nonsensical rate would quote an unpayable
      // pin, so throw rather than return a bad price. This is a configuration
      // error (server side), not a bad client request, so it is a 500.
      if (
        typeof satsPerMb !== 'number' ||
        !Number.isFinite(satsPerMb) ||
        satsPerMb <= 0
      ) {
        const err = new Error('SATS_PER_MB is not configured with a usable value.')
        err.status = 500
        throw err
      }

      this.currentSatsPerMb = satsPerMb
      this.lastPriceUpdate = now.getTime()

      return satsPerMb
    } catch (err) {
      console.error('Error in use-cases/ipfs-use-cases.js/getPsffppSatsPerMb()')
      throw err
    }
  }

  // Given a CID, this function will retrieve file metadata from the
  // ipfs-file-pin-service, using the IPFS JSON-RPC. This metadata includes
  // the filename, which can be used to infer mime-type, so that it can be
  // delivered to a web browser.
  async getCidMetadata (inObj = {}) {
    try {
      const { cid } = inObj

      const ipfsFiles = this.adapters.ipfsFiles

      const metadata = await ipfsFiles.getFileMetadata({ cid })
      console.log('getCidMetadata() metadata: ', metadata)

      if (metadata.success === false) {
        throw new Error(metadata.message)
      }

      const filename = metadata.fileMetadata.filename

      return filename
    } catch (err) {
      console.error('Error in getCidMetadata(): ', err)
      throw err
    }
  }

  // Given a CID, this function will retrieve a JSON object from the
  // ipfs-file-pin-service, using the IPFS JSON-RPC.
  async cid2json (inObj = {}) {
    try {
      const { cid } = inObj
      console.log('cid2json() cid: ', cid)

      // Throw an error if ipfs-bch-wallet-consumer has not yet connected to an instance of ipfs-file-pin-service.
      const ipfsFileProvider = this.adapters.ipfs.ipfsCoordAdapter.state.selectedIpfsFileProvider
      if (!ipfsFileProvider) {
        throw new Error('No IPFS File Provider Service is available yet. Try again in a few seconds.')
      }

      // Throw an error if ipfs-bch-wallet-consumer can not communicate with the ipfs-file-pin-service.
      const ipfsFiles = this.adapters.ipfsFiles
      const metadata = await ipfsFiles.getFileMetadata({ cid })
      if (metadata.success === false) {
        throw new Error(`Could not communicate with instance of ipfs-file-pin-service ${ipfsFileProvider}. Try again in a few seconds.`)
      }

      // Throw an error if the file is not pinned.
      const fileMetadata = metadata.fileMetadata
      if (!fileMetadata.dataPinned) {
        throw new Error(`CID ${cid} has not been pinned by ipfs-file-pin-service instance ${ipfsFileProvider}`)
      }
      // console.log('fileMetadata: ', fileMetadata)

      // Throw an error if this is not a JSON file
      const filename = fileMetadata.filename

      if (!filename.endsWith('.json')) {
        throw new Error(`CID ${cid} does not resolve to a JSON file.`)
      }

      // Retrieve the CID content and store it in a Buffer.
      const helia = this.adapters.ipfs.ipfs
      const fileChunks = []

      // list cid content. This is used to determine if the CID is a file or a directory.
      const contentArray = []
      for await (const file of helia.fs.ls(cid)) {
        contentArray.push(file)
      }
      // console.log('contentArray: ', contentArray)

      try {
        // Handle CIDs that are files.
        for await (const chunk of helia.fs.cat(cid)) {
          fileChunks.push(chunk)
        }
      } catch (err) {
        // Extra logic here to look at the filename of the first file and make sure
        // it ends in .json.
        const name = contentArray[0].name
        if (!name.endsWith('.json')) {
          throw new Error(`CID ${cid} is a directory and its first file does not resolve to a valid JSON file.`)
        }

        // Handle CIDs that are directorys containing a JSON file. (TokenTiger.com tokens)
        for await (const chunk of helia.fs.cat(`${cid}/${name}`)) {
          fileChunks.push(chunk)
        }
      }

      const fileBuf = Buffer.concat(fileChunks)

      // Convert the Buffer into a string.
      const jsonStr = fileBuf.toString()

      // Parse the string into a JSON object.
      let json = null
      try {
        json = JSON.parse(jsonStr)
      } catch (err) {
        throw new Error(`CID ${cid} does not resolve to a valid JSON object.`)
      }

      return {
        success: true,
        json
      }
    } catch (err) {
      console.error('Error in ipfs-use-cases.js/cid2json(): ', err.message)
      throw err
    }
  }

  // Ask the selected ipfs-file-pin-service for the BCH pin quote (PS010 v2
  // §6, step 1). The provider's document is relayed untouched: { address,
  // satsPerMb } in the Phase-1 config mode, plus validFromHeight and
  // registryTxid when its pool registry is enabled.
  async getPaymentAddress () {
    try {
      // Fail fast, with a server-side status, if this node has not yet
      // selected a provider.
      const selectedProvider = this.adapters.ipfs.ipfsCoordAdapter.state.selectedIpfsFileProvider
      if (!selectedProvider) {
        const err = new Error('No IPFS File Pin Service provider available yet. Try again in a few seconds.')
        err.status = 503
        throw err
      }

      const quote = await this.adapters.ipfsFiles.getPaymentAddress()

      // A missing answer means the provider does not speak this endpoint (yet)
      // or went quiet. That is a gateway-side failure, not a client error.
      if (!quote || typeof quote !== 'object') {
        const err = new Error(`ipfs-file-pin-service instance ${selectedProvider} did not return a payment address. Try again in a few seconds.`)
        err.status = 502
        throw err
      }

      // Pass a provider rejection (e.g. F7-style 503 misconfiguration) through.
      if (quote.success === false) {
        throw this.relayError(quote, 503)
      }

      // Never front an unusable quote: a client would pay an address or a rate
      // that does not exist.
      if (
        typeof quote.address !== 'string' ||
        !quote.address ||
        !Number.isFinite(Number(quote.satsPerMb)) ||
        Number(quote.satsPerMb) <= 0
      ) {
        const err = new Error(`ipfs-file-pin-service instance ${selectedProvider} returned an unusable payment address.`)
        err.status = 502
        throw err
      }

      return quote
    } catch (err) {
      console.error('Error in ipfs-use-cases.js/getPaymentAddress(): ', err.message)
      throw err
    }
  }

  // Given a CID, return the pin-status record held by the selected
  // ipfs-file-pin-service. The document is the same one the provider serves
  // from its own GET /ipfs/pin-status/:cid (proofOfBurnTxid, cid, filename,
  // claimTxid, validClaim, dataPinned, fileSize, payoutAddress, satsPaid, ...),
  // and it is relayed untouched.
  async getPinStatus (inObj = {}) {
    try {
      const { cid } = inObj

      if (!cid) {
        const err = new Error('CID is undefined')
        err.status = 422
        throw err
      }

      // Fail fast, with a server-side status, if this node has not yet
      // selected a provider.
      const selectedProvider = this.adapters.ipfs.ipfsCoordAdapter.state.selectedIpfsFileProvider
      if (!selectedProvider) {
        const err = new Error('No IPFS File Pin Service provider available yet. Try again in a few seconds.')
        err.status = 503
        throw err
      }

      const pinStatus = await this.adapters.ipfsFiles.getPinStatus({ cid })

      // No document at all: the RPC timed out, or the provider does not answer
      // this endpoint yet. Either way it is a gateway-side failure, so do not
      // claim the CID is unknown.
      if (!pinStatus || typeof pinStatus !== 'object') {
        const err = new Error(`ipfs-file-pin-service instance ${selectedProvider} did not return a pin status document for CID ${cid}. Try again in a few seconds.`)
        err.status = 502
        throw err
      }

      // Pass a provider rejection through instead of masking it as a record.
      if (pinStatus.success === false) {
        throw this.relayError(pinStatus, 502)
      }

      // A document without a CID is not a pin-status record. The provider's own
      // REST route answers "not found" for an unknown CID, so 404 as well.
      if (!pinStatus.cid) {
        const err = new Error(`No pin status found for CID ${cid}.`)
        err.status = 404
        throw err
      }

      return pinStatus
    } catch (err) {
      console.error('Error in ipfs-use-cases.js/getPinStatus(): ', err.message)
      throw err
    }
  }

  // Given a BCH payment txid, return the pin claim that payment bought, as
  // held by the selected ipfs-file-pin-service. The document is the same one
  // the provider serves from its own GET /ipfs/pin-by-payment/:txid
  // (schemaVersion, paymentTxid, cid, claimTxid, pinStatus, pinned, paid, ...)
  // and it is relayed untouched, so direct and relayed documents stay
  // field-identical apart from the JSON-RPC envelope keys.
  async getPinByPayment (inObj = {}) {
    try {
      const { txid } = inObj

      if (!txid) {
        const err = new Error('txid is undefined')
        err.status = 422
        throw err
      }

      // Fail fast, with a server-side status, if this node has not yet
      // selected a provider.
      const selectedProvider = this.adapters.ipfs.ipfsCoordAdapter.state.selectedIpfsFileProvider
      if (!selectedProvider) {
        const err = new Error('No IPFS File Pin Service provider available yet. Try again in a few seconds.')
        err.status = 503
        throw err
      }

      const pin = await this.adapters.ipfsFiles.getPinByPayment({ txid })

      // No document at all: the RPC timed out, or the provider does not answer
      // this endpoint yet (it may predate the route). Either way it is a
      // gateway-side failure, so do not claim the payment txid is unknown.
      if (!pin || typeof pin !== 'object') {
        const err = new Error(`ipfs-file-pin-service instance ${selectedProvider} did not return a pin-by-payment document for txid ${txid}. Try again in a few seconds.`)
        err.status = 502
        throw err
      }

      // Pass a provider rejection through instead of masking it as a record.
      if (pin.success === false) {
        throw this.relayError(pin, 502)
      }

      // A document without a payment txid is not a pin-by-payment record. The
      // provider's own REST route answers "not found" for an unknown payment
      // txid, so 404 as well. Both the canonical `paymentTxid` and the frozen
      // wire/DB key `proofOfBurnTxid` satisfy this guard.
      if (!pin.paymentTxid && !pin.proofOfBurnTxid) {
        const err = new Error(`No pin claim found for payment txid ${txid}.`)
        err.status = 404
        throw err
      }

      return pin
    } catch (err) {
      console.error('Error in ipfs-use-cases.js/getPinByPayment(): ', err.message)
      throw err
    }
  }

  // Given a PS010 claim txid, return the pin claim whose claimTxid matches, as
  // held by the selected ipfs-file-pin-service. The document is the same one
  // the provider serves from its own GET /ipfs/pin-by-payment/:txid (the
  // payment-keyed route and the claim-keyed RPC return the same projection).
  //
  // A claim names its payment in an OP_RETURN; it does not spend it, so this
  // exact-match lookup is the authoritative claim→receipt path.
  async getPinByClaim (inObj = {}) {
    try {
      const { txid } = inObj

      if (!txid) {
        const err = new Error('txid is undefined')
        err.status = 422
        throw err
      }

      // Fail fast, with a server-side status, if this node has not yet
      // selected a provider.
      const selectedProvider = this.adapters.ipfs.ipfsCoordAdapter.state.selectedIpfsFileProvider
      if (!selectedProvider) {
        const err = new Error('No IPFS File Pin Service provider available yet. Try again in a few seconds.')
        err.status = 503
        throw err
      }

      const pin = await this.adapters.ipfsFiles.getPinByClaim({ txid })

      // No document at all: the RPC timed out, or the provider does not answer
      // this endpoint yet (it may predate the route). Either way it is a
      // gateway-side failure, so do not claim the claim txid is unknown.
      if (!pin || typeof pin !== 'object') {
        const err = new Error(`ipfs-file-pin-service instance ${selectedProvider} did not return a pin-by-claim document for txid ${txid}. Try again in a few seconds.`)
        err.status = 502
        throw err
      }

      // Pass a provider rejection through instead of masking it as a record.
      if (pin.success === false) {
        throw this.relayError(pin, 502)
      }

      // A document without a claim txid is not a pin-by-claim record. The
      // provider's own route answers "not found" for an unknown claim txid, so
      // 404 as well.
      if (typeof pin.claimTxid !== 'string' || !pin.claimTxid) {
        const err = new Error(`No pin claim found for claim txid ${txid}.`)
        err.status = 404
        throw err
      }

      return pin
    } catch (err) {
      console.error('Error in ipfs-use-cases.js/getPinByClaim(): ', err.message)
      throw err
    }
  }

  // Convert a pin-service error document (as returned by its JSON-RPC router
  // catch block: { success: false, status, message }) into an Error carrying
  // the matching HTTP status.
  relayError (response = {}, fallbackStatus = 502) {
    const err = new Error(response.message || 'The ipfs-file-pin-service returned an error.')
    err.status = Number(response.status) || fallbackStatus
    return err
  }

  // Relay a Pin Claim to the selected ipfs-file-pin-service. The adapter
  // accepts `paymentTxid` (PS010 v2 canonical) or legacy `proofOfBurnTxid`
  // and sends the frozen `proofOfBurnTxid` wire key to the pin-service.
  async pinClaim (inObj = {}) {
    try {
      // Throw an error if ipfs-bch-wallet-consumer can not communicate with the ipfs-file-pin-service.
      const metadata = await this.adapters.ipfsFiles.pinClaim(inObj)

      // Pass the pin-service verdict through instead of dropping it. The
      // controller needs `status`/`details` to answer a rejection with a
      // non-2xx HTTP status.
      const outObj = {
        success: metadata.success,
        message: metadata.message
      }
      if (metadata.details !== undefined) {
        outObj.details = metadata.details
      }
      if (metadata.status !== undefined) {
        outObj.status = metadata.status
      }
      if (metadata.proofOfBurnTxid !== undefined) {
        outObj.proofOfBurnTxid = metadata.proofOfBurnTxid
      }
      if (metadata.paymentTxid !== undefined) {
        outObj.paymentTxid = metadata.paymentTxid
      }

      return outObj
    } catch (err) {
      console.error('Error in ipfs-use-cases.js/pinClaim(): ', err)
      throw err
    }
  }
  // async downloadCid2 (inObj = {}) {
  //   try {
  //     const { cid } = inObj
  //
  //     // console.log(`downloadFile() retrieving this CID: ${cid}, with fileName: ${fileName}, and path: ${path}`)
  //
  //     const blockstore = this.adapters.ipfs.ipfs.blockstore
  //     const entry = await this.exporter(cid, blockstore)
  //
  //     console.info(entry.cid) // Qmqux
  //     console.log('entry: ', entry)
  //     // console.info(entry.unixfs.fileSize()) // 4
  //
  //     // const filePath = `${path}/${fileName}`
  //     // console.log(`filePath: ${filePath}`)
  //     // const writableStream = this.fs.createWriteStream(filePath)
  //     //
  //     // writableStream.on('error', this.writeStreamError)
  //     //
  //     // writableStream.on('finish', this.writeStreamFinished)
  //     //
  //
  //     const fileChunks = []
  //     for await (const buf of entry.content()) {
  //       fileChunks.push(buf)
  //     }
  //     const fileBuf = Buffer.concat(fileChunks)
  //
  //     //
  //     // writableStream.end()
  //
  //     // Convert the Buffer into a readable stream
  //     const bufferToStream = (myBuffer) => {
  //       const tmp = new Duplex()
  //       tmp.push(myBuffer)
  //       tmp.push(null)
  //       return tmp
  //     }
  //     const readStream = bufferToStream(fileBuf)
  //
  //     const filename = 'test.jpg'
  //
  //     return { filename, readStream }
  //
  //     // return { cid }
  //   } catch (err) {
  //     console.error('Error in ipfs-use-cases.js/downloadCid()')
  //     throw err
  //   }
  // }
}

export default IpfsUseCases
