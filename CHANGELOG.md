# skinsmoney-typescript

## 3.1.0

### Minor Changes

- Add `SkinPayouts`: pay out a won skin by name to a player's Trade URL, repeat a payout safely with the same ID, and read signed IPNs as one of four states.

## 3.0.0

### Major Changes

- Rewrite for the current SkinsMoney API. The client authenticates with the API token (`Authorization: Bearer`) instead of the old service hash signature, which the API no longer accepts. Adds the buy endpoints, white-label deposits, wallet balance and history, and `verifyIpnSignature`. Drops axios and crypto-js; uses the built-in fetch and node:crypto.
