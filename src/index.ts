import { Client, DEFAULT_BASE_URL, type Page } from './client.js';
import type {
    Buy,
    BuyCreated,
    BuyHistoryQuery,
    BuyParams,
    CreateDepositParams,
    Currency,
    Deposit,
    DepositCreated,
    InventoryItem,
    InventoryParams,
    ItemForSale,
    WalletTransaction,
    WhitelabelDepositCreated,
    WhitelabelDepositParams,
} from './types.js';

export type SkinsMoneyOptions = {
    /** Defaults to https://api.skinsmoney.gg/v1/ */
    baseUrl?: string;
    /** Custom fetch, e.g. for tests or a proxy. Defaults to global fetch. */
    fetch?: typeof fetch;
};

export class Service {
    constructor(
        private readonly client: Client,
        readonly uuid: string,
    ) {}

    private path(suffix: string): string {
        return `services/${this.uuid}/${suffix}`;
    }

    /** Hosted deposit: redirect the user to the returned `url`. */
    createDeposit(params: CreateDepositParams): Promise<DepositCreated> {
        return this.client.post(this.path('deposits'), {
            ...params,
            minValue: params.minValue.toFixed(2),
            currencyCode: params.currencyCode ?? 'USD',
        });
    }

    getDeposit(depositId: string): Promise<Deposit> {
        return this.client.get(this.path(`deposits/${depositId}`));
    }

    /** White-label flow, step 1: the user's tradable skins with prices. */
    async getInventory(params: InventoryParams): Promise<InventoryItem[]> {
        const data = await this.client.get<{ inventory: InventoryItem[] }>(
            this.path('deposits/inventory'),
            { ...params, appid: params.appid ?? 730 },
        );
        return data.inventory;
    }

    /** White-label flow, step 2: send the trade offer for the chosen items. */
    createWhitelabelDeposit(params: WhitelabelDepositParams): Promise<WhitelabelDepositCreated> {
        return this.client.post(this.path('deposits/whitelabel'), {
            ...params,
            appid: params.appid ?? 730,
        });
    }

    async getItemsForSale(
        filter: { name?: string; maxPrice?: number } = {},
    ): Promise<ItemForSale[]> {
        const data = await this.client.get<{ items: ItemForSale[] }>(this.path('buys/for-sale'), {
            'filter[name]': filter.name,
            'filter[max_price]': filter.maxPrice,
        });
        return data.items;
    }

    /** Throws SkinsMoneyException with code PRICE_EXCEEDS_MAX, INSUFFICIENT_FUNDS, ... on refusal. */
    buy(params: BuyParams): Promise<BuyCreated> {
        return this.client.post(this.path('buys'), params);
    }

    getBuy(buyId: string): Promise<Buy> {
        return this.client.get(this.path(`buys/${buyId}`));
    }

    /** Status of many buys at once, by our buy ID or by your `custom`. */
    getBuys(ids: string[], fieldType: 'buyId' | 'customId' = 'buyId'): Promise<Buy[]> {
        return this.client.get(this.path('buys/status/many'), { id: ids, fieldType });
    }

    getBuyHistory(query: BuyHistoryQuery = {}): Promise<Page<Buy>> {
        return this.client.getPage(this.path('buys/history'), {
            'filter[status]': query.status,
            'filter[since]': query.since,
            'filter[to]': query.to,
            page: query.page,
            limit: query.limit,
        });
    }
}

export class SkinsMoney {
    private readonly client: Client;

    /** @param token API token from the partner panel (sent as `Authorization: Bearer`). */
    constructor(token: string, options: SkinsMoneyOptions = {}) {
        if (!token) throw new Error('SkinsMoney: API token is required');
        this.client = new Client(token, options.baseUrl ?? DEFAULT_BASE_URL, options.fetch);
    }

    service(serviceUuid: string): Service {
        return new Service(this.client, serviceUuid);
    }

    currencies(): Promise<Currency[]> {
        return this.client.get('currencies');
    }

    async getBalance(): Promise<number> {
        return (await this.client.get<{ balance: number }>('wallet/balance')).balance;
    }

    getWalletHistory(
        query: { page?: number; perPage?: number; transactionType?: string } = {},
    ): Promise<Page<WalletTransaction>> {
        return this.client.getPage('wallet/history', {
            page: query.page,
            perPage: query.perPage,
            'filter[transaction_type]': query.transactionType,
        });
    }
}

export default SkinsMoney;
export { SkinsMoneyException, ValidationException } from './exceptions.js';
export type { ValidationErrors } from './exceptions.js';
export { verifyIpnSignature } from './ipn.js';
export { SkinPayouts } from './payouts.js';
export type { Payout, PayoutState, SendPayoutParams, SkinPayoutsOptions } from './payouts.js';
export type { Page, Pagination } from './client.js';
export type * from './types.js';
