/*
  Rate limit
*/
/* eslint no-useless-catch: 0 */

// Local libraries
import { RateLimit as RateLimitLib } from 'koa2-ratelimit'

class RateLimit {
  constructor (options) {
    // Encapsulate dependencies
    this.RateLimitLib = RateLimitLib

    // Set default rate limit options.
    this.defaultOptions = {
      interval: { min: 1 },
      max: 60,
      onLimitReached: this.onLimitReached
    }

    // ctx obj
    this.context = {
      state: {
        user: ''
      },
      request: {
        ip: ''
      },
      user: '',
      set: () => {}
    }

    // console.log(
    //   `this.defaultOptions: ${JSON.stringify(this.defaultOptions, null, 2)}`
    // )
    // console.log(`options: ${JSON.stringify(options, null, 2)}`)

    // Set rate limit settings. Default values are overwritten if user passes
    // in an options object.
    this.rateLimitOptions = Object.assign({}, this.defaultOptions, options)
    // console.log(
    //   `this.rateLimitOptions: ${JSON.stringify(this.rateLimitOptions, null, 2)}`
    // )
    this.rateLimit = this.RateLimitLib.middleware(this.rateLimitOptions)
  }

  // This function is called when the user hits their rate limits.
  onLimitReached () {
    try {
      const error = new Error() // Establish provided options as the default options.
      error.message = 'Too many requests, please try again later.'
      error.status = 429
      throw error
    } catch (error) {
      // console.log("Error in onLimitReached()", error)
      throw error
    }
  }

  // This is the middleware function called by the router.
  async limiter (from) {
    try {
      if (!from || typeof from !== 'string') {
        throw new Error('from must be a string')
      }

      // Set context.limiter
      // This overrides the default koa behavior and adapts the rate limiter
      // to work with the JSON RPC over IPFS.
      this.context.state.user = from
      this.context.request.ip = from
      this.context.user = from

      await this.rateLimit(this.context, () => {})
      return true
    } catch (error) {
      console.error('Error in rate-limit.js/limiter()')
      throw error
    }
  }

  // Koa middleware adapter for public REST routes. Reuses the same limiter,
  // store and options as the JSON-RPC limiter, but operates on a real Koa
  // context. Returns false when the request was rate limited (ctx already
  // carries the 429 response), true when the caller may proceed.
  async httpLimiter (ctx) {
    try {
      if (!ctx || !ctx.request) {
        throw new Error('ctx.request is required')
      }

      let passed = false

      try {
        await this.rateLimit(ctx, async () => {
          passed = true
        })
      } catch (error) {
        // The JSON-RPC onLimitReached() throws a 429 error. For HTTP, answer
        // with a normal 429 response instead of bubbling to the error handler.
        if (error.status === 429) {
          ctx.status = 429
          ctx.body = { message: error.message }
          return false
        }
        throw error
      }

      return passed
    } catch (error) {
      console.error('Error in rate-limit.js/httpLimiter()')
      throw error
    }
  }
}

export default RateLimit
