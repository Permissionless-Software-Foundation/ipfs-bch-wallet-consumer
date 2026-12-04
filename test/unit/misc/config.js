/*
  Unit tests for the config directory
*/

import { assert } from 'chai'

let currentEnv

describe('#config', () => {
  before(() => {
    // Backup the current environment setting.
    currentEnv = process.env.CONSUMER_ENV

    // Clear CONSUMER_ENV for the first test to ensure default behavior
    delete process.env.CONSUMER_ENV
  })

  after(() => {
    // Restore the environment setting before starting these tests.
    if (currentEnv) {
      process.env.CONSUMER_ENV = currentEnv
    } else {
      delete process.env.CONSUMER_ENV
    }
  })

  it('Should return development environment config by default', async () => {
    // Ensure CONSUMER_ENV is not set for this test
    delete process.env.CONSUMER_ENV
    const importedConfig = await import('../../../config/index.js?foo=bar0')
    const config = importedConfig.default
    // console.log('config: ', config)

    assert.equal(config.env, 'dev')
  })

  it('Should return test environment config', async () => {
    // Hack to dynamically import a library multiple times:
    // https://github.com/denoland/deno/issues/6946

    process.env.CONSUMER_ENV = 'test'

    const importedConfig2 = await import('../../../config/index.js?foo=bar1')
    const config = importedConfig2.default
    // console.log('config: ', config)

    assert.equal(config.env, 'test')
  })

  it('Should return prod environment config', async () => {
    process.env.CONSUMER_ENV = 'prod'

    process.env.WALLET_INTERFACE = 'web2'
    process.env.APISERVER = 'https://api.fullstack.cash/v5/'

    await import('../../../config/env/common.js?foo=bar2')
    const importedConfig3 = await import('../../../config/index.js?foo=bar2')
    const config = importedConfig3.default
    // console.log('config: ', config)

    assert.equal(config.env, 'prod')
  })

  it('Should map IPFS_PROVIDER_ADMIN_TOKEN into the config', async () => {
    const originalToken = process.env.IPFS_PROVIDER_ADMIN_TOKEN

    try {
      process.env.IPFS_PROVIDER_ADMIN_TOKEN = 'a-test-admin-token'

      const imported = await import('../../../config/env/common.js?foo=admin-token-set')

      assert.equal(imported.default.ipfsProviderAdminToken, 'a-test-admin-token')
    } finally {
      if (originalToken === undefined) {
        delete process.env.IPFS_PROVIDER_ADMIN_TOKEN
      } else {
        process.env.IPFS_PROVIDER_ADMIN_TOKEN = originalToken
      }
    }
  })

  it('Should default IPFS_PROVIDER_ADMIN_TOKEN to empty, latching the provider switch shut', async () => {
    const originalToken = process.env.IPFS_PROVIDER_ADMIN_TOKEN

    try {
      delete process.env.IPFS_PROVIDER_ADMIN_TOKEN

      const imported = await import('../../../config/env/common.js?foo=admin-token-unset')

      assert.equal(imported.default.ipfsProviderAdminToken, '')
      assert.equal(imported.default.ipfsProviderAdminToken.trim(), '')
    } finally {
      if (originalToken !== undefined) {
        process.env.IPFS_PROVIDER_ADMIN_TOKEN = originalToken
      }
    }
  })
})
