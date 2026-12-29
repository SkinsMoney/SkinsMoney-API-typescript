import { createServer } from 'node:http';
import { type Payout, SkinPayouts, SkinsMoneyException } from 'skinsmoney-typescript';

const payouts = new SkinPayouts({
    apiToken: process.env.SKINSMONEY_API_KEY as string,
    serviceUuid: process.env.SKINSMONEY_SERVICE_UUID as string,
    serviceHash: process.env.SKINSMONEY_SERVICE_HASH as string,
});

// Replace with your withdrawals table.
const withdrawals = new Map<string, string>();

function apply(payout: Payout) {
    const before = withdrawals.get(payout.id);
    // An IPN can repeat, and a late `pending` must not undo a result.
    if (before === payout.state || payout.state === 'pending') return;
    withdrawals.set(payout.id, payout.state);
    if (payout.state === 'failed') {
        console.log(`${payout.id}: ${payout.reason}, return the skin to the player`);
    }
}

export async function withdraw(id: string, skin: string, maxPrice: number, tradeUrl: string) {
    withdrawals.set(id, 'pending');
    try {
        apply(await payouts.send({ id, skin, maxPrice, tradeUrl }));
    } catch (error) {
        // Unknown result: leave it pending and call send() again later with the same ID.
        console.error(id, error);
    }
}

// Your buy IPN URL.
createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
        try {
            const payout = payouts.readIpn(Buffer.concat(chunks));
            if (payout) apply(payout);
            res.writeHead(200).end('OK');
        } catch (error) {
            res.writeHead(error instanceof SkinsMoneyException ? error.status : 500).end();
        }
    });
}).listen(3000);
