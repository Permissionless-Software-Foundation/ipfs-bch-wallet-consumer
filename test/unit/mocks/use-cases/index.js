/*
  Mocks for the use cases.
*/
/* eslint-disable */

class UserUseCaseMock {
  async createUser(userObj) {
    return {}
  }

  async getAllUsers() {
    return true
  }

  async getUser(params) {
    return true
  }

  async updateUser(existingUser, newData) {
    return true
  }

  async deleteUser(user) {
    return true
  }

  async authUser(login, passwd) {
    return {
      generateToken: () => {}
    }
  }
}

class BchUseCaseMock {
  rpcHandler() {
    return {}
  }

  async getStatus() {
    return {}
  }

  async getBalances() {
    return {}
  }

  async waitForRPCResponse() {
    return {}
  }
}

class UsageUseCaseMock {
  async cleanUsage() {
    return {}
  }

  async getRestSummary() {
    return true
  }

  async getTopIps(params) {
    return true
  }

  async getTopEndpoints(existingUser, newData) {
    return true
  }

  async clearUsage() {
    return true
  }

  async saveUsage() {
    return true
  }
}

class IpfsUseCaseMock {
  async downloadCid() {
    return {}
  }

  async cid2json() {
    return {}
  } 

  async getCidMetadata() {
    return {}
  }

  async getService() {
    return {}
  } 

  async pinClaim() {
    return {}
  }

  async getPaymentAddress() {
    return {
      address: 'bitcoincash:qrhmpdplkmr2lwf8ekusaxzqntx7c9hp9utzcvkjcr',
      satsPerMb: 2000
    }
  }

  async getPinStatus() {
    return {
      cid: 'bafybeied3zdwdiro7fqytyha2yfband4lwcrtozmf6shynylt3kexh26dq',
      dataPinned: true
    }
  }

  async getPsffppSatsPerMb() {
    return 5084
  }
}

class UseCasesMock {
  constuctor(localConfig = {}) {
    // this.user = new UserUseCaseMock(localConfig)
    // this.user = new UserUseCaseMock()
    // this.bch = new BchUseCaseMock()
  }

  user = new UserUseCaseMock()
  bch = new BchUseCaseMock()
  usage = new UsageUseCaseMock()
  ipfs = new IpfsUseCaseMock()
}

export default UseCasesMock;
