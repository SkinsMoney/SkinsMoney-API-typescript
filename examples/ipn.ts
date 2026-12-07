import { createServer } from 'node:http';
import { verifyIpnSignature } from 'skinsmoney-typescript';

createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
        const body = JSON.parse(raw);
        if (!verifyIpnSignature(body, process.env.SKINSMONEY_SERVICE_HASH as string)) {
            res.writeHead(403).end();
            return;
        }
        // Credit the order identified by body.custom (deposit) or body.data (buy status).
        res.writeHead(200).end('OK');
    });
}).listen(3000);
