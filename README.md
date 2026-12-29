# SkinsMoney TypeScript SDK

TypeScript client for the [SkinsMoney](https://skinsmoney.gg) API. Use it to accept CS2 skins as payment on your site and to buy CS2 skins from your partner balance, delivered to any Steam Trade URL.

- API reference: https://doc.skinsmoney.gg
- Deposit API guide: https://skinsmoney.gg/en/cs2-skin-deposit-api
- Buy API guide: https://skinsmoney.gg/en/cs2-skin-buy-api
- Integration guide: https://skinsmoney.gg/en/integration

Needs Node.js 20 or newer. No runtime dependencies.

## Installation

```
npm i skinsmoney-typescript
```

## Before you start

1. [Create a partner account](https://skinsmoney.gg/en/partner/auth/register) and add a service in the panel.
2. Copy the service UUID and the service hash (used to check IPN signatures).
3. Generate an API token in the panel. The SDK sends it as `Authorization: Bearer <token>`.

```ts
import SkinsMoney from 'skinsmoney-typescript';

const skinsMoney = new SkinsMoney('YOUR_API_TOKEN');
const service = skinsMoney.service('SERVICE_UUID');
```

## Pay out won skins (case opening, giveaways, rewards)

`SkinPayouts` covers the whole withdrawal: the API finds the skin by name, sends it to the player's Trade URL and tells you when the player accepted it. You need no Steam bots and no stock of skins.

```ts
import { SkinPayouts } from 'skinsmoney-typescript';

const payouts = new SkinPayouts({
    apiToken: 'YOUR_API_TOKEN',
    serviceUuid: 'SERVICE_UUID',
    serviceHash: 'SERVICE_HASH',
});

const payout = await payouts.send({
    id: 'withdrawal-1842', // your ID, max 36 characters
    skin: 'AK-47 | Redline (Field-Tested)',
    maxPrice: 30, // USD
    tradeUrl: 'https://steamcommunity.com/tradeoffer/new/?partner=...&token=...',
});
```

In the handler of your buy IPN URL, pass the raw request body:

```ts
const payout = payouts.readIpn(rawBody); // throws with status 403 when the signature is wrong
if (payout) {
    // payout.id, payout.state, payout.reason
}
// answer 200
```

`readIpn()` returns `null` for test IPNs. A complete server is in [examples/payouts.ts](https://github.com/SkinsMoney/SkinsMoney-API-typescript/blob/main/examples/payouts.ts).

| State | Meaning | What your site does |
| --- | --- | --- |
| `pending` | The purchase or the trade offer is still open | Wait |
| `delivered` | The player accepted the skin | Mark the withdrawal as done |
| `failed` | The player has no skin and you were not charged, or the money is back in your balance. `reason` says why | Return the skin to the player's inventory on your site |
| `reverted` | The trade was reversed after delivery and your balance was not refunded | Do not return the skin |

`failed` and `reverted` can also arrive after `delivered`, because a Steam trade can be reversed for 7 days.

Three rules keep a player from getting a skin twice:

1. Save the withdrawal and its ID before you call `send()`. An IPN can arrive before `send()` returns, so do not overwrite a later state with `pending`.
2. When `send()` throws, the result is unknown. Keep the withdrawal open and call `send()` again with the same ID. If a purchase with that ID exists, you get it back and nothing is bought.
3. After `failed`, use a new ID for the next attempt.

An IPN can repeat, so handle each state once. To check payouts yourself, call `find()` with a list of your IDs. An ID without a purchase is missing from the result.

## Accept a skin deposit

Create a deposit and redirect the user to `url`. They pick skins from their Steam inventory and accept the trade offer on our page.

```ts
const deposit = await service.createDeposit({
    minValue: 10,
    currencyCode: 'USD',
    custom: 'order-1842',
    redirectUrl: 'https://your-site.com/deposit/finished',
});
// redirect to deposit.url

const details = await service.getDeposit(deposit.id);
```

`custom` comes back in the IPN, so you can match the deposit to your order.

To show the inventory in your own UI instead, use `service.getInventory({ tradeUrl, locale, currencyCode })` and then `service.createWhitelabelDeposit({ ..., steamId, items })`.

## Buy a skin and send it to a Steam Trade URL

`maxPrice` is in USD. If the current price is higher, the API refuses with `PRICE_EXCEEDS_MAX` and nothing is charged.

```ts
import { SkinsMoneyException } from 'skinsmoney-typescript';

const items = await service.getItemsForSale({ name: 'AK-47 | Redline (Field-Tested)', maxPrice: 30 });

try {
    const buy = await service.buy({
        itemId: items[0].id,
        maxPrice: 30,
        tradeUrl: 'https://steamcommunity.com/tradeoffer/new/?partner=...&token=...',
        custom: 'order-1843',
    });
    const status = await service.getBuy(buy.buyId);
} catch (error) {
    if (error instanceof SkinsMoneyException) {
        console.log(error.code); // INSUFFICIENT_FUNDS, PRICE_EXCEEDS_MAX, SKIN_UNAVAILABLE, ...
    }
}
```

Check many buys at once with `service.getBuys(ids)` or by your own references with `service.getBuys(customs, 'customId')`. Page through past buys with `service.getBuyHistory({ since, to, page })`.

## Check an IPN

Deposit results and buy status changes arrive as POST requests to the IPN URLs set in the panel. Verify each one before you trust it:

```ts
import { verifyIpnSignature } from 'skinsmoney-typescript';

if (!verifyIpnSignature(JSON.parse(rawBody), 'SERVICE_HASH')) {
    // reject with 403
}
```

## Test your IPN endpoint

After you save an IPN URL in the panel, ask SkinsMoney to send a signed test IPN to it. The response shows what your server answered:

```bash
curl -X POST https://api.skinsmoney.gg/v1/services/SERVICE_UUID/test-ipn \
  -H "Authorization: Bearer $SKINSMONEY_API_KEY" -H "Content-Type: application/json" \
  -d '{"type":"deposit"}'
```

Use `{"type":"buy"}` for the buy IPN URL. `delivered` is `true` when your server answered the way a real IPN needs: HTTP 200 with the body `OK` for deposits, any 2xx for buys. Test IPNs have `isTest: true` (deposit) or `action: "test"` (buy) and must not credit anything.

## Wallet and currencies

```ts
const balance = await skinsMoney.getBalance(); // USD
const history = await skinsMoney.getWalletHistory({ page: 1 });
const currencies = await skinsMoney.currencies();
```

## Errors

Every non-2xx response throws `SkinsMoneyException` with `status`, `code` and `message`. Validation errors (HTTP 422) throw `ValidationException`; `getErrors()` returns the messages per field.

## Upgrading from 2.x

2.x signed requests with the service hash. The API now needs the bearer token, so 2.x calls fail with 401. In 3.x:

- `new SkinsMoney(token)` instead of `new SkinsMoney()` and `service(id, hash)`.
- `service.createDeposit({ minValue, ... })` takes an object instead of the builder.
- `getDepositInfo()` is now `getDeposit()`. `getWithdrawValue()` was removed; use `getBalance()`.

## License

MIT
