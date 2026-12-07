import { createHash, timingSafeEqual } from 'node:crypto';

function flatten(value: unknown, out: unknown[]): unknown[] {
    if (value !== null && typeof value === 'object') {
        for (const item of Object.values(value)) flatten(item, out);
    } else {
        out.push(value);
    }
    return out;
}

function toPart(value: unknown): string {
    if (value === null || value === undefined) return '';
    if (typeof value === 'boolean') return value ? '1' : '0';
    return String(value);
}

/**
 * Checks the `signature` of an IPN body (deposit or buy status).
 * Every field except `signature`, in received order, nested objects flattened,
 * joined with "|", then the service hash from the panel, hashed with sha256.
 * Pass the parsed JSON body exactly as received.
 */
export function verifyIpnSignature(body: Record<string, unknown>, serviceHash: string): boolean {
    const { signature, ...fields } = body;
    if (typeof signature !== 'string') return false;

    const parts = flatten(fields, []).map(toPart);
    parts.push(serviceHash);
    const expected = createHash('sha256').update(parts.join('|')).digest('hex');

    const a = Buffer.from(expected);
    const b = Buffer.from(signature.toLowerCase());
    return a.length === b.length && timingSafeEqual(a, b);
}
