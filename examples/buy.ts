import SkinsMoney, { SkinsMoneyException } from 'skinsmoney-typescript';

const skinsMoney = new SkinsMoney(process.env.SKINSMONEY_TOKEN as string);
const service = skinsMoney.service(process.env.SKINSMONEY_SERVICE as string);

const [item] = await service.getItemsForSale({ name: 'AK-47 | Redline (Field-Tested)', maxPrice: 30 });
if (!item) throw new Error('Nothing for sale under 30 USD');

try {
    const buy = await service.buy({
        itemId: item.id,
        maxPrice: 30,
        tradeUrl: 'https://steamcommunity.com/tradeoffer/new/?partner=...&token=...',
        custom: 'order-1843',
    });
    console.log(await service.getBuy(buy.buyId));
} catch (error) {
    if (error instanceof SkinsMoneyException) console.log(error.code, error.message);
    else throw error;
}
