# ipfs-bch-wallet-consumer

[![js-standard-style](https://img.shields.io/badge/code%20style-standard-brightgreen.svg)](http://standardjs.com) [![semantic-release](https://img.shields.io/badge/%20%20%F0%9F%93%A6%F0%9F%9A%80-semantic--release-e10079.svg)](https://github.com/semantic-release/semantic-release)

This is a REST API server based on [Koa](https://koajs.com/). It's essentially a mirror image of [ipfs-bch-wallet-service](https://github.com/Permissionless-Software-Foundation/ipfs-bch-wallet-service). Where ipfs-bch-wallet-service is intended to be coupled to [bch-api](https://github.com/Permissionless-Software-Foundation/bch-api) to _provide_ blockchain service, ipfs-bch-wallet-consumer provides a localized REST API for _consuming_ that blockchain service.

When started, this web server starts an [IPFS](https://ipfs.io) node and connects to an ipfs-bch-wallet-service server over the IPFS network. It then pipes that connection over its own localized REST API.

More details are available at [CashStack.info](https://CashStack.info).

- [Video: Using ipfs-bch-wallet-consumer](https://youtu.be/7ntMPuqAX64)

## Requirements

- node **^20.16.0**
- npm **^10.8.1**
- Docker **^24.0.7**
- Docker Compose **^1.27.4**

## Installation

### Development Environment

To run this software, you must have an instance of go-ipfs running in daemon mode, with the `--enable-pubsub-experiment` flag set. [Here are instruction for installing go-ipfs](https://gist.github.com/christroutner/a39f656850dc022b60f25c9663dd1cdd#install-ipfs).

Clone this repository and install npm dependencies. You'll also need to install MongoDB if you don't already have it installed:

```bash
git clone https://github.com/Permissionless-Software-Foundation/ipfs-bch-wallet-consumer
cd ipfs-bch-wallet-consumer
./install-mongo-sh
sudo npm install -g node-pre-gyp
npm install
cd shell-script
./local-external-ipfs-node.sh
```

### Production Environment

The [docker](./production/docker) directory contains a Dockerfile for building a production deployment.

```
docker-compose pull
docker-compose up -d
```

- You can bring the containers down with `docker-compose down`
- You can bring the containers back up with `docker-compose up -d`.

## Configuration

This program is intended to started with a Bash shell script. In that script, you can set the following environment variables:

```bash
# The IPFS ID of the service running ipfs-bch-wallet-service
export PREFERRED_P2WDB_PROVIDER=12D3KooWCNpwHbHmkNSJsqu3CQVVe3iW8g6e1gn3kWTPahj2igiy
```

### Configuration

This app is intended to be started via a bash shell script. See the environment variables used to configure this app in the [config/env/common.js file](./config/env/common.js).

## File Structure

The file layout of this repository differs from the koa-api-boilerplate. Instead, it follows the file layout of [Clean Architecture](https://christroutner.github.io/trouts-blog/blog/clean-architecture).

## Usage

- `npm start` Start server on live mode
- `npm run docs` Generate API documentation
- `npm test` Run mocha tests

## Pin-service relay routes

The public, read-only `/ipfs` routes below relay to the ipfs-file-pin-service
provider this node has selected over IPFS. They share one per-IP budget (the
`pin-read` limiter, 30 requests/minute) so a read costs the provider a single
IPFS RPC round trip.

| Route | Purpose |
|---|---|
| `GET /ipfs/payment-address` | The payout address and sats-per-MB rate to pay before submitting a pin claim. |
| `GET /ipfs/pin-status/:cid` | The pin-status record for a CID. |
| `GET /ipfs/pin-by-payment/:txid` | The pin claim bought by a BCH payment txid. |

### `GET /ipfs/pin-by-payment/:txid`

Answers "does this payment txid back a pin claim, for which CID, and is that
CID pinned?" in one machine-readable document: no browser or wallet needed.

```bash
curl -s https://free-bch.fullstack.cash/ipfs/pin-by-payment/52dd6c80fbdc93c79b2421fe3cb5e610f9ab41da629acc5fdf2943776445f6a9 | jq
```

- `txid` is a BCH payment txid: 64 hex characters, case-insensitive (the
  pin-service normalizes case). Anything else is rejected with `422` before it
  reaches the provider.
- The provider's document is relayed **untouched**, so this route and the
  provider's own `/ipfs/pin-by-payment/:txid` stay field-identical apart from
  the JSON-RPC envelope keys (`endpoint`, `status`, `message`).
- Branch on `pinStatus`, not on `status`: `pinned` (validated and the bytes are
  on the provider), `awaiting-pin` (validated, download/pin in flight),
  `pending` (intake recorded, validation not finished), `rejected` (the claim
  failed validation, so the payment buys nothing). The envelope `status` is
  always `200` on success.
- Errors: `422` malformed txid, `404` no pin claim is backed by this payment
  txid, `503` no provider selected yet, `502` the provider did not return a
  document (unreachable, timed out, or running a release that predates this
  endpoint). Every error status answers with the JSON envelope
  `{ "success": false, "status": <http status>, "message": "<reason>" }`, so a
  client can branch on `success` instead of sniffing the content type.
- The document is an **operator attestation** by the selected pin-service, not a
  proof: it carries the payment and claim txids so the claim can be checked
  independently on a block explorer.

## Transaction JSON route

A machine-parseable view of one BCH mainnet transaction, for scripts and
agents: no SPA and no browser needed. One `curl` answers "what did this tx pay,
and does it back a pin?".

| Route | Purpose |
|---|---|
| `GET /bch/tx/:txid` | Canonical. Decoded tx + pin-receipt linkage, as JSON with real HTTP status codes. |
| `GET /tx/:txid` | Promo alias, same handler (so the JSON URL has the same shape as the explorer page path). |

```bash
curl -s https://free-bch.fullstack.cash/bch/tx/52dd6c80fbdc93c79b2421fe3cb5e610f9ab41da629acc5fdf2943776445f6a9 | jq
```

- `txid` is a BCH txid: 64 hex characters, case-insensitive. Anything else is
  rejected with `422` before the wallet service is called.
- Outputs carry `script_hex` (not `asm`) and integer satoshis (`valueSats`), and
  `vout[]` is sorted by `n`. Bytes that make a decoded tx expensive to parse -
  `asm`, `vin[].scriptSig`, the whole-tx `hex` - are deliberately dropped.
- An unknown amount is `null`, never `0`. If any output value is unknown,
  `totalOutSats` is `null` (a partial sum would understate it) and so is
  `feeSats`; if any resolved input value is unknown, `feeSats` is `null`. Unknown
  `confirmations` are `null` too - a null confirmation is *not* a claim that the
  tx is in the mempool. `timestamp`/`timestampIso` are canonical, and the raw
  chain values are also exposed as `time` and `blocktime`.
- When the txid backs a known pin, `pinLookup` is `found` and `pin` describes the
  receipt (`matchType`, `cid`, `pinStatus`, `satsPaid`, `claimTxid`, ...).
  `matchType` is `payment` for the payment txid and `claim` for the claim txid,
  which is resolved through the claim's first input (`vin[0].txid` is the
  payment it spends).
- `pinLookup: "none-indexed"` is a **scoped negative**: the receipt index
  searched was one operator's (`pinIndexScope: "single-operator"`), so it means
  "no receipt in this index", not "this tx is not a pin payment" - an entry that
  aged out would look the same. `pinLookup: "unavailable"` means the index could
  not be reached.
- A pin-service outage never fails the request: the tx is a chain fact, so the
  document is still served with `pinLookup: "unavailable"` and a short
  `pinError`, and `pin: null`.
- `?pin=0` is the **chain-derived** variant: it omits the pin block, the
  provider-resolved input values (`vin[].valueSats`) and the derived `feeSats`,
  and it is marked immutable for a year. Dropping the provider facts is what
  makes "these bytes never change" true by construction, so this is the form to
  cache or cite. The default variant (`pin=1`) includes resolved inputs, the fee
  and the pin block, and is cacheable for five minutes because `pinStatus` can
  move. Unconfirmed txs and errors are `no-store`. Every success carries an
  `ETag` and answers `If-None-Match` with `304`; the default variant's ETag keys
  on the pin fields a client branches on (`recordTime`, `pinStatus`,
  `dataPinned`, `validClaim`), the `?pin=0` ETag on the txid alone.
- Errors use the same JSON envelope as the rest of the API, with HTTP status ==
  `body.status` and a stable machine-readable `code`, so a client can branch on
  the code instead of the prose: `422` malformed txid (`TX_MALFORMED`), `404` no
  such tx on the chain or in the mempool (`TX_NOT_FOUND`), `502` the BCH data
  provider did not answer (`PROVIDER_DID_NOT_ANSWER`), `429` the per-IP budget
  (30 requests/minute, a separate bucket from `pin-read`) is exhausted
  (`RATE_LIMITED`, with `Retry-After: 60`), `500` unexpected failure
  (`INTERNAL`).
- Like the pin routes, this is an **operator attestation**, not a proof: the tx
  can be checked independently on any block explorer.

## Documentation

API documentation is written inline and generated by [apidoc](http://apidocjs.com/). Docs can be generated with this command:
- `npm run docs`

Visit `http://localhost:5020/` to view docs

There is additional developer documentation in the [dev-docs directory](./dev-docs).

## Dependencies

This repository is forked from [ipfs-service-provider](https://github.com/Permissionless-Software-Foundation/ipfs-service-provider).

## IPFS

Snapshots pinned to IPFS will be listed here.

## License

[MIT](./LICENSE.md)
