import SkinsMoney from 'skinsmoney-typescript';

const skinsMoney = new SkinsMoney(process.env.SKINSMONEY_TOKEN as string);
const service = skinsMoney.service(process.env.SKINSMONEY_SERVICE as string);

const deposit = await service.createDeposit({
    minValue: 10,
    currencyCode: 'USD',
    custom: 'order-1842',
    redirectUrl: 'https://your-site.com/deposit/finished',
});
console.log('Send the user to', deposit.url);

console.log(await service.getDeposit(deposit.id));
