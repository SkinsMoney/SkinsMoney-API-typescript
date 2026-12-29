import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { SkinPayouts } from '../dist/index.js';

const HASH = 'service-hash';
const REQUEST = {
    id: 'w-1',
    skin: 'AK-47 | Redline (Field-Tested)',
    maxPrice: 30,
    tradeUrl: 'https://steamcommunity.com/tradeoffer/new/?partner=1&token=abcdefgh',
};

/** Answers each request with the next [status, body] and records what was sent. */
function payouts(...answers) {
    const calls = [];
    const fetch = async (url, init) => {
        calls.push({ url: new URL(url), init });
        const [status, body] = answers.shift();
        return new Response(JSON.stringify(body), { status });
    };
    return {
        calls,
        client: new SkinPayouts({ apiToken: 't', serviceUuid: 'svc', serviceHash: HASH, fetch }),
    };
}

const invalid = (data) => [422, { success: false, code: null, message: 'validation error', data }];
const buy = (custom_id, status) => ({
    id: `buy-${custom_id}`,
    status,
    item_id: 1,
    steam_offer_id: '7874769327',
    deal_price: '27.500',
    custom_id,
});

function ipn(data, action = 'buy_transaction:status_changed') {
    const body = { requestId: 'r', action, date: '2026-12-29T15:00:00+01:00', attempt: 1, data };
    const parts = ['r', action, body.date, 1, ...Object.values(data), HASH];
    const signature = createHash('sha256').update(parts.join('|')).digest('hex');
    return JSON.stringify({ ...body, signature });
}

test('send buys by name under the payout ID', async () => {
    const { client, calls } = payouts([
        200,
        { success: true, data: { buyId: 'b1', steamOfferId: null, buyPrice: 27.5 } },
    ]);
    assert.deepEqual(await client.send(REQUEST), {
        id: 'w-1',
        state: 'pending',
        reason: null,
        buyId: 'b1',
        price: 27.5,
        steamOfferId: null,
    });
    assert.equal(calls[0].url.pathname, '/v1/services/svc/buys');
    assert.deepEqual(JSON.parse(calls[0].init.body), {
        itemName: REQUEST.skin,
        maxPrice: 30,
        tradeUrl: REQUEST.tradeUrl,
        custom: 'w-1',
    });
});

test('send with a used ID returns the existing payout', async () => {
    // The Trade URL error comes along when the player changed the URL to a broken one before the retry.
    const { client } = payouts(invalid({ custom: ['taken'], tradeUrl: ['bad'] }), [
        200,
        { success: true, data: [buy('w-1', 2)] },
    ]);
    const payout = await client.send(REQUEST);
    assert.equal(payout.state, 'delivered');
    assert.equal(payout.buyId, 'buy-w-1');
});

test('send never returns a payout stored under a different ID', async () => {
    const { client } = payouts(invalid({ custom: ['taken'] }), [
        200,
        { success: true, data: [buy('W-1', 2)] },
    ]);
    await assert.rejects(client.send(REQUEST), { status: 422 });
});

test('a refusal is a failed payout', async () => {
    const { client } = payouts(
        [402, { success: false, code: 'INSUFFICIENT_FUNDS', message: 'too small funds' }],
        invalid({ tradeUrl: ['bad'] }),
    );
    for (const reason of ['INSUFFICIENT_FUNDS', 'INVALID_TRADE_URL']) {
        const payout = await client.send(REQUEST);
        assert.equal(payout.state, 'failed');
        assert.equal(payout.reason, reason);
    }
});

test('an unknown result or a wrong setup throws instead of failing the payout', async () => {
    const answers = [
        [500, { success: false, code: 'SERVER_ERROR', message: 'internal server error' }],
        [400, { success: false, code: 'SERVER_ERROR', message: 'error' }],
        [400, { success: false, code: null, message: 'error' }],
        [403, { success: false, code: 'buy_not_enabled', message: 'not enabled' }],
        invalid({ maxPrice: ['bad'] }),
    ];
    const { client } = payouts(...answers);
    for (const [status] of answers) await assert.rejects(client.send(REQUEST), { status });
});

test('an ID the API cannot store is rejected before any request', async () => {
    const { client, calls } = payouts();
    await assert.rejects(client.send({ ...REQUEST, id: 'x'.repeat(37) }));
    await assert.rejects(client.send({ ...REQUEST, id: ' ' }));
    assert.equal(calls.length, 0);
});

test('find asks for at most 100 IDs at a time', async () => {
    const { client, calls } = payouts(
        [200, { success: true, data: [buy('0', 1)] }],
        [200, { success: true, data: [buy('100', -1)] }],
    );
    const found = await client.find(Array.from({ length: 101 }, (_, i) => String(i)));
    assert.deepEqual(
        found.map((payout) => [payout.id, payout.state, payout.reason]),
        [
            ['0', 'pending', null],
            ['100', 'failed', 'ERR_EXPIRED'],
        ],
    );
    assert.deepEqual(
        calls.map((call) => call.url.searchParams.getAll('id[]').length),
        [100, 1],
    );
});

test('readIpn maps each status to what the site must do', () => {
    const { client } = payouts();
    const read = (status) =>
        client.readIpn(
            ipn({ buyId: 'b', custom: 'w-1', status, steamOfferId: '1', dealPrice: '27.500' }),
        );
    assert.equal(read(3).state, 'pending');
    assert.equal(read(2).state, 'delivered');
    assert.equal(read(2).price, 27.5);
    assert.equal(read(-6).state, 'failed');
    assert.equal(read(-13).state, 'failed'); // the seller took it back: refunded
    assert.equal(read(-14).state, 'reverted'); // reversed without a refund
    assert.equal(read(-99).state, 'pending'); // unknown to this version
});

test('readIpn rejects a changed, unsigned or malformed body', () => {
    const { client } = payouts();
    const raw = ipn({ buyId: 'b', custom: 'w-1', status: 1, steamOfferId: '1', dealPrice: '1' });
    for (const bad of [raw.replace('"status":1', '"status":2'), '{"data":{}}', 'null', '<html>']) {
        assert.throws(() => client.readIpn(bad), { status: 403, code: 'INVALID_SIGNATURE' });
    }
});

test('readIpn returns null for a test IPN and a purchase without a payout ID', () => {
    const { client } = payouts();
    assert.equal(client.readIpn(ipn({ buyId: 'test-1', message: 'Test IPN' }, 'test')), null);
    assert.equal(
        client.readIpn(
            ipn({ buyId: 'b', custom: null, status: 2, steamOfferId: '1', dealPrice: '1' }),
        ),
        null,
    );
});
