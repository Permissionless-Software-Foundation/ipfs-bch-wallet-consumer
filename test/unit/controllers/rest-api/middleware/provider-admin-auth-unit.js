/*
  Unit tests for the provider-admin auth middleware that gates
  POST /ipfs/provider.
*/

// Public npm libraries
import { assert } from 'chai'

// Local libraries
import {
  ADMIN_TOKEN_HEADER,
  DISABLED_MESSAGE,
  UNAUTHORIZED_MESSAGE,
  normalizeToken,
  tokensMatch,
  getPresentedToken,
  isProviderSwitchEnabled,
  authorizeProviderSwitch
} from '../../../../../src/controllers/rest-api/middleware/provider-admin-auth.js'
import { context as mockContext } from '../../../../unit/mocks/ctx-mock.js'

describe('#provider-admin-auth', () => {
  const TOKEN = 'a-long-random-admin-token'

  describe('#normalizeToken', () => {
    it('should treat a non-string as unset', () => {
      assert.equal(normalizeToken(undefined), '')
      assert.equal(normalizeToken(null), '')
      assert.equal(normalizeToken(123), '')
      assert.equal(normalizeToken({}), '')
    })

    it('should treat blank strings as unset', () => {
      assert.equal(normalizeToken(''), '')
      assert.equal(normalizeToken('   '), '')
      assert.equal(normalizeToken('\t\n'), '')
    })

    it('should trim surrounding whitespace', () => {
      assert.equal(normalizeToken(`  ${TOKEN}  `), TOKEN)
    })
  })

  describe('#tokensMatch', () => {
    it('should match identical tokens', () => {
      assert.isTrue(tokensMatch(TOKEN, TOKEN))
    })

    it('should match tokens that differ only in surrounding whitespace', () => {
      assert.isTrue(tokensMatch(` ${TOKEN}\n`, TOKEN))
    })

    it('should not match different tokens', () => {
      assert.isFalse(tokensMatch('wrong-token', TOKEN))
    })

    it('should not match a prefix of the configured token', () => {
      assert.isFalse(tokensMatch(TOKEN.slice(0, 10), TOKEN))
    })

    it('should not match a token that starts with the configured token', () => {
      assert.isFalse(tokensMatch(`${TOKEN}-suffix`, TOKEN))
    })

    it('should not match case variations', () => {
      assert.isFalse(tokensMatch(TOKEN.toUpperCase(), TOKEN))
    })

    it('should not match an empty presented token', () => {
      assert.isFalse(tokensMatch('', TOKEN))
      assert.isFalse(tokensMatch(undefined, TOKEN))
      assert.isFalse(tokensMatch('   ', TOKEN))
    })

    it('should not match when both tokens are empty', () => {
      // isProviderSwitchEnabled() is what blocks the empty-token case; an empty
      // presented token can never match anything.
      assert.isFalse(tokensMatch('', ''))
      assert.isFalse(tokensMatch('   ', '   '))
    })
  })

  describe('#isProviderSwitchEnabled', () => {
    it('should be disabled when the token is unset', () => {
      assert.isFalse(isProviderSwitchEnabled(''))
      assert.isFalse(isProviderSwitchEnabled(undefined))
      assert.isFalse(isProviderSwitchEnabled(null))
      assert.isFalse(isProviderSwitchEnabled('   '))
    })

    it('should be enabled when the token is set', () => {
      assert.isTrue(isProviderSwitchEnabled(TOKEN))
    })
  })

  describe('#getPresentedToken', () => {
    it('should return null when no header is present', () => {
      const ctx = mockContext()

      assert.isNull(getPresentedToken(ctx))
    })

    it('should read the x-provider-admin-token header', () => {
      const ctx = mockContext()
      ctx.request.header[ADMIN_TOKEN_HEADER] = TOKEN

      assert.equal(getPresentedToken(ctx), TOKEN)
    })

    it('should read the Authorization Bearer header', () => {
      const ctx = mockContext()
      ctx.request.header.authorization = `Bearer ${TOKEN}`

      assert.equal(getPresentedToken(ctx), TOKEN)
    })

    it('should accept a case-insensitive Bearer scheme', () => {
      const ctx = mockContext()
      ctx.request.header.authorization = `bearer ${TOKEN}`

      assert.equal(getPresentedToken(ctx), TOKEN)
    })

    it('should ignore a non-Bearer Authorization header', () => {
      const ctx = mockContext()
      ctx.request.header.authorization = `Basic ${TOKEN}`

      assert.isNull(getPresentedToken(ctx))
    })

    it('should ignore a malformed Authorization header', () => {
      const ctx = mockContext()
      ctx.request.header.authorization = `Bearer ${TOKEN} extra`

      assert.isNull(getPresentedToken(ctx))
    })

    it('should prefer the x-provider-admin-token header over Authorization', () => {
      const ctx = mockContext()
      ctx.request.header[ADMIN_TOKEN_HEADER] = TOKEN
      ctx.request.header.authorization = 'Bearer other-token'

      assert.equal(getPresentedToken(ctx), TOKEN)
    })
  })

  describe('#authorizeProviderSwitch', () => {
    it('should deny with 403 when the token is not configured (default latch)', () => {
      const ctx = mockContext()
      ctx.request.header[ADMIN_TOKEN_HEADER] = TOKEN

      for (const unset of ['', undefined, null, '   ']) {
        const result = authorizeProviderSwitch(ctx, unset)

        assert.isFalse(result.ok)
        assert.equal(result.status, 403)
        assert.equal(result.message, DISABLED_MESSAGE)
        assert.include(result.message, 'IPFS_PROVIDER_ADMIN_TOKEN')
      }
    })

    it('should allow with a matching x-provider-admin-token header', () => {
      const ctx = mockContext()
      ctx.request.header[ADMIN_TOKEN_HEADER] = TOKEN

      assert.deepEqual(authorizeProviderSwitch(ctx, TOKEN), { ok: true })
    })

    it('should allow with a matching Authorization Bearer token', () => {
      const ctx = mockContext()
      ctx.request.header.authorization = `Bearer ${TOKEN}`

      assert.deepEqual(authorizeProviderSwitch(ctx, TOKEN), { ok: true })
    })

    it('should deny with 401 when no token is presented', () => {
      const ctx = mockContext()

      const result = authorizeProviderSwitch(ctx, TOKEN)

      assert.isFalse(result.ok)
      assert.equal(result.status, 401)
      assert.equal(result.message, UNAUTHORIZED_MESSAGE)
    })

    it('should deny with 401 when the wrong token is presented', () => {
      const ctx = mockContext()
      ctx.request.header[ADMIN_TOKEN_HEADER] = 'wrong-token'

      const result = authorizeProviderSwitch(ctx, TOKEN)

      assert.isFalse(result.ok)
      assert.equal(result.status, 401)
      assert.equal(result.message, UNAUTHORIZED_MESSAGE)
    })

    it('should use the same message for missing and wrong tokens', () => {
      const missingCtx = mockContext()
      const wrongCtx = mockContext()
      wrongCtx.request.header[ADMIN_TOKEN_HEADER] = 'wrong-token'

      const missing = authorizeProviderSwitch(missingCtx, TOKEN)
      const wrong = authorizeProviderSwitch(wrongCtx, TOKEN)

      assert.equal(missing.status, wrong.status)
      assert.equal(missing.message, wrong.message)
    })

    it('should not throw on a request with no headers at all', () => {
      const result = authorizeProviderSwitch({}, TOKEN)

      assert.isFalse(result.ok)
      assert.equal(result.status, 401)
    })

    it('should read headers from a plain request object (no Koa ctx.get)', () => {
      // Header names are case-insensitive.
      const ctx = {
        request: { headers: { 'X-Provider-Admin-Token': TOKEN } }
      }

      assert.deepEqual(authorizeProviderSwitch(ctx, TOKEN), { ok: true })
    })

    it('should read the request.header alias when request.headers is absent', () => {
      const ctx = {
        request: { header: { authorization: `Bearer ${TOKEN}` } }
      }

      assert.deepEqual(authorizeProviderSwitch(ctx, TOKEN), { ok: true })
    })

    it('should deny a plain request object with no matching header', () => {
      const ctx = { request: { headers: { 'x-provider-admin-token': 'wrong' } } }

      const result = authorizeProviderSwitch(ctx, TOKEN)

      assert.isFalse(result.ok)
      assert.equal(result.status, 401)
    })
  })
})
