/*
  Mocks for the Adapter library.
*/
class BlockstoreMock {
  constructor () {
    this.get = async () => {}
  }
}
class FsMock {
  constructor () {
    this.ls = async function* () {
      yield { path: 'test.txt', cid: 'QmS4ghgMgfFvqPjB4WKXHaN15ZyT4K4JYZxY5X5x5x5x5' }
    }
    this.cat = async function* () {
      yield Buffer.from('test data')
    }
  }
}
class IpfsAdapter {
  constructor () {
    this.ipfs = {
      blockstore: new BlockstoreMock(),
      fs: new FsMock(),
      files: {
        stat: () => {}
      }
    }
  }
}

class IpfsCoordAdapter {
  constructor () {
    this.config = {}
    this.ipfsCoord = {
      adapters: {
        ipfs: {
          connectToPeer: async () => {}
        }
      },
      useCases: {
        peer: {
          sendPrivateMessage: () => {}
        }
      },
      thisNode: {
        peerData: []
      }
    },

    this.peerInputHandler = () => {}

    this.state = {
      serviceProviders: [],
      serviceProvidersByType: '',
      ipfsFileProviders: [],
      selectedIpfsFileProvider:'',
      manualIpfsFileProviderSelection: false
    }

    this.getIpfsFileProviders = () => []
    this.isIpfsFileProviderFrozen = () => false
    this.selectIpfsFileProvider = async () => true
  }
}

const ipfs = {
  ipfsAdapter: new IpfsAdapter(),
  ipfsCoordAdapter: new IpfsCoordAdapter(),
  getStatus: async () => {},
  getPeers: async () => {},
  getRelays: async () => {}
}
ipfs.ipfs = ipfs.ipfsAdapter.ipfs

const localdb = {
  Users: class Users {
    static findById () {}
    static find () {}
    static findOne () {
      return {
        validatePassword: localdb.validatePassword
      }
    }

    async save () {
      return {}
    }

    generateToken () {
      return '123'
    }

    toJSON () {
      return {}
    }

    async remove () {
      return true
    }

    async validatePassword () {
      return true
    }
  },

  Usage: class Usage {
    static findById () {}
    static find () {}
    static findOne () {
      return {
        validatePassword: localdb.validatePassword
      }
    }

    async save () {
      return {}
    }

    generateToken () {
      return '123'
    }

    toJSON () {
      return {}
    }

    async remove () {
      return true
    }

    async validatePassword () {
      return true
    }
    static async deleteMany(){
      return true
    }
  },

  validatePassword: () => {
    return true
  }
}

class BchUseCaseMock {
  rpcHandler () {
    return {}
  }

  async getStatus () {
    return {}
  }

  async getBalances () {
    return {}
  }

  async getUtxos () {
    return {}
  }

  async getUtxosBulk () {
    return {}
  }

  async broadcast () {
    return {}
  }

  async getTransaction () {
    return {}
  }

  async getTransactions () {
    return {}
  }

  async getPubKey () {
    return {}
  }

  async utxoIsValid() {
    return {}
  }

  async getTokenData() {
    return {}
  }

  async getTokenData2() {
    return {}
  }

  async waitForRPCResponse () {
    return {}
  }
  async selectProvider (){
    return true
  }
}
const bch = new BchUseCaseMock()
const wallet = {
  bchWallet: bch

}

const ipfsFiles = {
  pinClaim: () => {
    return {
      success: true,
      message: 'Pin claimed'
    }
  },
  getFileMetadata: () => {
    return {
      success: true,
      message: 'Files metadata'
    }
  },
  getPins: () => {
    return {
      success: true,
      message: 'Pins'
    }
  },
  getPaymentAddress: () => {
    return {
      address: 'bitcoincash:qrhmpdplkmr2lwf8ekusaxzqntx7c9hp9utzcvkjcr',
      satsPerMb: 2000
    }
  },
  getPinStatus: () => {
    return {
      cid: 'bafybeied3zdwdiro7fqytyha2yfband4lwcrtozmf6shynylt3kexh26dq',
      dataPinned: true
    }
  },
  getPinByPayment: () => {
    return {
      schemaVersion: 1,
      paymentTxid: '52dd6c80fbdc93c79b2421fe3cb5e610f9ab41da629acc5fdf2943776445f6a9',
      proofOfBurnTxid: '52dd6c80fbdc93c79b2421fe3cb5e610f9ab41da629acc5fdf2943776445f6a9',
      cid: 'bafkreigdjrcalphehng2fu7wa3ko3z6hzxn3guij3pficgwjjmi74sci44',
      pinStatus: 'pinned',
      pinned: true
    }
  },
  getPinByClaim: () => {
    return {
      schemaVersion: 1,
      paymentTxid: '52dd6c80fbdc93c79b2421fe3cb5e610f9ab41da629acc5fdf2943776445f6a9',
      proofOfBurnTxid: '52dd6c80fbdc93c79b2421fe3cb5e610f9ab41da629acc5fdf2943776445f6a9',
      cid: 'bafkreigdjrcalphehng2fu7wa3ko3z6hzxn3guij3pficgwjjmi74sci44',
      claimTxid: 'f7883287aac6eb6e4158b5ccd5032b1c3a94eff2a877d4a7ba1429f595f94bad',
      pinStatus: 'pinned',
      pinned: true
    }
  },
  rpcHandler: () => {
    return {
      success: true,
      message: 'RPC handler'
    }
  }
}
const p2wdb = {
  getStatus: async () => {},
  selectProvider: async () => {},
  getEntryByHash: async () => {},
  writeEntry: async () => {}
}
export default { ipfs, localdb, bch, wallet, ipfsFiles, p2wdb }
