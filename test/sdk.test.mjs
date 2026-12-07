import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import SkinsMoney, {
    SkinsMoneyException,
    ValidationException,
    verifyIpnSignature,
} from '../dist/index.js';

const HASH = 'IfyFjjQWcHYKMWxAF89qtDbgcSOO64i7acjnSoVoNfdAAlUxp6UQMkNHM8JnAEDr2xlxqav51Sspb0QD';
const sha = (s) => createHash('sha256').update(s).digest('hex');

function fakeFetch(status, body, calls = []) {
    const fn = async (url, init) => {
        calls.push({ url: String(url), init });
        return new Response(JSON.stringify(body), { status });
    };
    return fn;
}

test('sends the bearer token and JSON body to the service path', async () => {
    const calls = [];
    const sm = new SkinsMoney('tok', {
        fetch: fakeFetch(
            201,
            { success: true, type: 'response', data: { id: 'd1', url: 'https://x' } },
            calls,
        ),
    });
    const res = await sm.service('svc').createDeposit({ minValue: 12.3, custom: 'order-1' });

    assert.deepEqual(res, { id: 'd1', url: 'https://x' });
    assert.equal(calls[0].url, 'https://api.skinsmoney.gg/v1/services/svc/deposits');
    assert.equal(calls[0].init.method, 'POST');
    assert.equal(calls[0].init.headers.Authorization, 'Bearer tok');
    assert.deepEqual(JSON.parse(calls[0].init.body), {
        minValue: '12.30',
        custom: 'order-1',
        currencyCode: 'USD',
    });
});

test('array and filter query params', async () => {
    const calls = [];
    const sm = new SkinsMoney('tok', { fetch: fakeFetch(200, { success: true, data: [] }, calls) });
    await sm.service('svc').getBuys(['a', 'b'], 'customId');
    const url = new URL(calls[0].url);
    assert.equal(url.pathname, '/v1/services/svc/buys/status/many');
    assert.deepEqual(url.searchParams.getAll('id[]'), ['a', 'b']);
    assert.equal(url.searchParams.get('fieldType'), 'customId');
});

test('error responses throw with the stable code', async () => {
    const sm = new SkinsMoney('tok', {
        fetch: fakeFetch(400, {
            success: false,
            type: 'error',
            code: 'PRICE_EXCEEDS_MAX',
            message: 'too high',
        }),
    });
    await assert.rejects(sm.service('svc').buy({ itemId: 1, maxPrice: 1, tradeUrl: 't' }), (e) => {
        assert.ok(e instanceof SkinsMoneyException);
        assert.equal(e.code, 'PRICE_EXCEEDS_MAX');
        assert.equal(e.status, 400);
        return true;
    });
});

test('422 throws ValidationException with field errors', async () => {
    const sm = new SkinsMoney('tok', {
        fetch: fakeFetch(422, {
            success: false,
            message: 'validation error',
            data: { minValue: ['required'] },
        }),
    });
    await assert.rejects(sm.service('svc').createDeposit({ minValue: 0 }), (e) => {
        assert.ok(e instanceof ValidationException);
        assert.deepEqual(e.getErrors(), { minValue: ['required'] });
        return true;
    });
});

test('verifies a deposit IPN signed like the server does', () => {
    const body = {
        serviceId: '3e1ffc0d-80ae-4931-b1cd-9692938849c0',
        minValue: '0.01',
        tradedValue: '0.24',
        steamId: '76561199012591716',
        transactionId: 'e1ffc0d-80ae-4931-b1cd-9692938849c0',
        date: '2023-03-17T15:09:02+01:00',
        status: 'success',
        currency: 'USD',
        ipnAttempt: 1,
        isTest: 1,
        custom: '42734',
        redirectUrl: 'https://skinsmoney.gg',
    };
    body.signature = sha(`${Object.values(body).join('|')}|${HASH}`);
    assert.equal(verifyIpnSignature(body, HASH), true);
    assert.equal(verifyIpnSignature({ ...body, tradedValue: '9.99' }, HASH), false);
    assert.equal(verifyIpnSignature(body, 'other-hash'), false);
});

test('verifies a buy IPN with nested data and a null field', () => {
    const body = {
        requestId: '01K6WSWRG9ZW0CXRSKVK0PH1QR',
        action: 'buy_transaction:status_changed',
        date: '2025-10-06T15:03:08+02:00',
        attempt: 2,
        data: {
            serviceId: '661512bf-4dd2-4404-a58a-210acf868665',
            id: '01998a13-a558-7373-bfab-55d0732d5432',
            customId: null,
            itemId: '123',
            status: 2,
            steamOfferId: '7874769327',
            dealPrice: '0.160',
            createdAt: '2025-10-01T21:03:19+02:00',
            updatedAt: '2025-10-06T15:03:03+02:00',
        },
        // Expected value copied from the server's BuyIpnServiceTest.
        signature: sha(
            '01K6WSWRG9ZW0CXRSKVK0PH1QR|buy_transaction:status_changed|2025-10-06T15:03:08+02:00|2|' +
                '661512bf-4dd2-4404-a58a-210acf868665|01998a13-a558-7373-bfab-55d0732d5432||123|2|7874769327|0.160|' +
                `2025-10-01T21:03:19+02:00|2025-10-06T15:03:03+02:00|${HASH}`,
        ),
    };
    assert.equal(verifyIpnSignature(body, HASH), true);
});
