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
