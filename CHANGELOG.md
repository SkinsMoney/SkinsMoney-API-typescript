# skinsmoney-typescript

## 3.0.0

### Major Changes

- Rewrite for the current SkinsMoney API. The client authenticates with the API token (`Authorization: Bearer`) instead of the old service hash signature, which the API no longer accepts. Adds the buy endpoints, white-label deposits, wallet balance and history, and `verifyIpnSignature`. Drops axios and crypto-js; uses the built-in fetch and node:crypto.
