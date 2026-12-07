export type Currency = { rate: number; short_name: string; code: string; updated_at: string };

export type CreateDepositParams = {
    minValue: number;
    currencyCode?: string;
    custom?: string;
    redirectUrl?: string;
    tradeUrl?: string;
    steamId?: string;
};

export type DepositCreated = { id: string; url: string };

export type Deposit = {
    id: string;
    status: string;
    min_value: number;
    real_usd_value: number | null;
    commission_taken: number | null;
    trade_url: string | null;
    steam_id: string | null;
    custom: string | null;
    redirect_url: string | null;
    traded_at: string | null;
    end_value: number | null;
    test_mode: number;
    created_at: string;
    updated_at: string;
    [key: string]: unknown;
};

export type InventoryParams = {
    tradeUrl: string;
    locale: string;
    currencyCode: string;
    appid?: number;
};

export type InventoryItem = {
    id: string;
    name: { item: string; skin: string };
    market_hash_name: string;
    image: string;
    usd_price: number;
    currency: { tag: string; price: number };
    [key: string]: unknown;
};

export type WhitelabelDepositParams = InventoryParams & {
    steamId: string;
    items: string[];
    custom?: string;
};

export type WhitelabelDepositCreated = {
    depositId: string;
    offerId: string;
    bot: { name: string; avatar: string; level: number; date: string };
};

export type ItemForSale = {
    id: number;
    assetId: string;
    price: number;
    name: string;
    float_value: number | null;
};

export type BuyParams = {
    /** Item ID from getItemsForSale(). Give either itemId or itemName. */
    itemId?: number;
    /** Market hash name. The API buys the cheapest offer under maxPrice. */
    itemName?: string;
    /** Highest price in USD you accept. */
    maxPrice: number;
    tradeUrl: string;
    /** Your own reference, max 36 characters, unique per service. */
    custom?: string;
};

export type BuyCreated = { buyId: string; steamOfferId: string | null; buyPrice: number };

export type Buy = {
    id: string;
    status: number;
    item_id: number;
    steam_offer_id: string | null;
    deal_price: string;
    custom_id: string | null;
    revertedAmount?: string;
    created_at: string;
    updated_at: string;
};

export type BuyHistoryQuery = {
    status?: number;
    since?: string;
    to?: string;
    page?: number;
    limit?: number;
};

export type WalletTransaction = {
    id: number;
    type: string;
    amount: string;
    transaction_type: string;
    created_at: string;
    updated_at: string;
    calculated: boolean;
};
