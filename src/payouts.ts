import { SkinsMoneyException, ValidationException } from './exceptions.js';
import { SkinsMoney, type Service, type SkinsMoneyOptions } from './index.js';
import { verifyIpnSignature } from './ipn.js';

/**
 * - `pending`: the purchase or the trade offer is still open. Wait.
 * - `delivered`: the player accepted the skin.
 * - `failed`: the player has no skin and you were not charged, or the money is back in your balance.
 *   Return the skin to the player on your site.
 * - `reverted`: the trade was reversed after delivery and your balance was not refunded.
 *   Do not return the skin to the player.
 */
export type PayoutState = 'pending' | 'delivered' | 'failed' | 'reverted';

export type Payout = {
    /** Your payout ID, as passed to send(). */
    id: string;
    state: PayoutState;
    /** Why it is `failed` or `reverted`, e.g. PRICE_EXCEEDS_MAX or ERR_EXPIRED. */
    reason: string | null;
    buyId: string | null;
    /** Price in USD. */
    price: number | null;
    steamOfferId: string | null;
};

export type SkinPayoutsOptions = SkinsMoneyOptions & {
    apiToken: string;
    serviceUuid: string;
    /** Service hash from the panel. Signs the IPNs. */
    serviceHash: string;
};

export type SendPayoutParams = {
    /** Your payout ID, max 36 characters, e.g. the primary key of the withdrawal. */
    id: string;
    /** Market hash name, e.g. "AK-47 | Redline (Field-Tested)". */
    skin: string;
    /** Highest price in USD you accept. */
    maxPrice: number;
    tradeUrl: string;
};

/** Refusals that are certain to have bought nothing. Any other error leaves the result unknown. */
const REFUSALS = new Set([
    'INSUFFICIENT_FUNDS',
    'ITEM_NOT_FOUND',
    'PRICE_EXCEEDS_MAX',
    'SKIN_ALREADY_SOLD',
    'SKIN_UNAVAILABLE',
    'INVALID_TRADE_URL',
    'STEAM_INVENTORY_IS_PRIVATE',
    'STEAM_PROFILE_CANT_TRADE',
    'RECEIVER_TOO_MANY_FAILED_ATTEMPTS',
    'BOT_TRADE_BANNED',
    'TOO_MANY_TRADE_OFFERS',
]);

const STATUSES: Record<number, [PayoutState, string | null]> = {
    0: ['pending', null],
    1: ['pending', null],
    2: ['delivered', null],
    3: ['pending', null],
    [-1]: ['failed', 'ERR_EXPIRED'],
    [-2]: ['failed', 'ERR_CANCELLED'],
    [-3]: ['failed', 'ERR_INTERNAL'],
    [-4]: ['failed', 'ERR_STEAM_ISSUES'],
    [-5]: ['failed', 'ERR_RECEIVER_NOT_TRADABLE'],
    [-6]: ['failed', 'ERR_RECEIVER_STEAM_CANCELLED'],
    [-7]: ['failed', 'ERR_RECEIVER_TRADE_URL_INVALID'],
    [-8]: ['failed', 'ERR_SENDER_STEAM_CANCELLED'],
    [-9]: ['failed', 'ERR_SKIN_NO_IN_PRICE'],
    [-10]: ['failed', 'ERR_SKIN_UNAVAILABLE'],
    [-11]: ['failed', 'ERR_RECEIVER_TOO_MANY_FAILED_ATTEMPTS'],
    [-12]: ['failed', 'ERR_RECEIVER_INVENTORY_PRIVATE'],
    [-13]: ['failed', 'ERR_REVERTED_BY_SELLER'],
    [-14]: ['reverted', 'ERR_REVERTED_BY_BUYER'],
};

function toPayout(
    id: string,
    status: number,
    buyId: string,
    price: string | number,
    steamOfferId: string | null,
): Payout {
    // A status this version does not know must not move money or skins, so it stays pending.
    const [state, reason] = STATUSES[status] ?? ['pending', `UNKNOWN_STATUS_${status}`];
    return { id, state, reason, buyId, price: Number(price), steamOfferId };
}

/** Pays out skins to players: the API finds the skin by name and sends it to the player's Trade URL. */
export class SkinPayouts {
    private readonly service: Service;
    private readonly serviceHash: string;

    constructor({ apiToken, serviceUuid, serviceHash, ...options }: SkinPayoutsOptions) {
        if (!serviceUuid) throw new Error('SkinPayouts: serviceUuid is required');
        if (!serviceHash) throw new Error('SkinPayouts: serviceHash is required');
        this.service = new SkinsMoney(apiToken, options).service(serviceUuid);
        this.serviceHash = serviceHash;
    }

    /**
     * Safe to repeat with the same `id`: when a purchase with this ID exists, returns it and buys nothing.
     * A new attempt after `failed` needs a new ID.
     *
     * Throws when the result is unknown (timeout, HTTP 5xx) or your setup is wrong (HTTP 401, 403).
     * Keep the payout open then and call send() again with the same `id`.
     */
    async send({ id, skin, maxPrice, tradeUrl }: SendPayoutParams): Promise<Payout> {
        if (typeof id !== 'string' || id.trim() === '' || id.length > 36) {
            throw new Error('SkinPayouts: id must have 1 to 36 characters');
        }

        try {
            const buy = await this.service.buy({ itemName: skin, maxPrice, tradeUrl, custom: id });
            return {
                id,
                state: 'pending',
                reason: null,
                buyId: buy.buyId,
                price: buy.buyPrice,
                steamOfferId: buy.steamOfferId ?? null,
            };
        } catch (error) {
            if (!(error instanceof SkinsMoneyException)) throw error;

            let code = error.code;
            if (error instanceof ValidationException) {
                if (error.errors.custom) {
                    const existing = (await this.find([id])).find((payout) => payout.id === id);
                    if (existing) return existing;
                    throw error;
                }
                if (error.errors.tradeUrl) code = 'INVALID_TRADE_URL';
            }
            if (code === null || !REFUSALS.has(code)) throw error;

            return {
                id,
                state: 'failed',
                reason: code,
                buyId: null,
                price: null,
                steamOfferId: null,
            };
        }
    }

    /** Current state of payouts by your IDs. An ID without a purchase is missing from the result. */
    async find(ids: string[]): Promise<Payout[]> {
        const payouts: Payout[] = [];
        for (let i = 0; i < ids.length; i += 100) {
            for (const buy of await this.service.getBuys(ids.slice(i, i + 100), 'customId')) {
                payouts.push(
                    toPayout(
                        buy.custom_id as string,
                        buy.status,
                        buy.id,
                        buy.deal_price,
                        buy.steam_offer_id,
                    ),
                );
            }
        }
        return payouts;
    }

    /**
     * Checks the signature of a buy IPN and returns the payout it is about.
     * Returns null for a test IPN and for a purchase made without a payout ID: answer 200 and do nothing.
     * Throws SkinsMoneyException with code INVALID_SIGNATURE when the IPN is not from SkinsMoney: answer 403.
     *
     * @param rawBody The request body exactly as received.
     */
    readIpn(rawBody: string | Uint8Array): Payout | null {
        let body: unknown;
        try {
            body = JSON.parse(
                typeof rawBody === 'string' ? rawBody : new TextDecoder().decode(rawBody),
            );
        } catch {
            body = null;
        }
        if (
            typeof body !== 'object' ||
            body === null ||
            !verifyIpnSignature(body as Record<string, unknown>, this.serviceHash)
        ) {
            throw new SkinsMoneyException('invalid IPN signature', 403, 'INVALID_SIGNATURE');
        }

        const { action, data } = body as {
            action?: string;
            data: {
                custom: string | null;
                status: number;
                buyId: string;
                dealPrice: string | number;
                steamOfferId: string | null;
            };
        };
        if (action !== 'buy_transaction:status_changed' || !data.custom) return null;

        return toPayout(data.custom, data.status, data.buyId, data.dealPrice, data.steamOfferId);
    }
}
