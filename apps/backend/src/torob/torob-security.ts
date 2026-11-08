import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual, verify } from 'node:crypto';
import { UnauthorizedException } from '@nestjs/common';
export const TOROB_PUBLIC_KEY = '-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAt6Mu4T0pBORY11W+QeM35UsmLO3vsf+6yKpFDEImFk0=\n-----END PUBLIC KEY-----';
export const ATTRIBUTION_SECONDS = 7 * 24 * 60 * 60;
export function verifyTorobJwt(token: string | undefined, version: string | undefined, audience: string, key = TOROB_PUBLIC_KEY, now = Date.now() / 1000) {
    try {
        if (version !== '1' || !token || token.length > 8192)
            throw new Error();
        const parts = token.split('.');
        if (parts.length !== 3)
            throw new Error();
        const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString());
        const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
        if (header.alg !== 'EdDSA' || (header.v !== 1 && header.v !== '1') || claims.aud !== audience ||
            typeof claims.exp !== 'number' || !Number.isFinite(claims.exp) || now >= claims.exp ||
            typeof claims.nbf !== 'number' || !Number.isFinite(claims.nbf) || now < claims.nbf ||
            !verify(null, Buffer.from(`${parts[0]}.${parts[1]}`), key, Buffer.from(parts[2], 'base64url')))
            throw new Error();
    }
    catch {
        throw new UnauthorizedException('Invalid Torob token');
    }
}
function secret() { return process.env.TOROB_ENCRYPTION_KEY || process.env.COOKIE_SECRET || 'cookie-secret-change-me'; }
function encryptionKey() { return createHash('sha256').update(secret()).digest(); }
export function encryptToken(value: string) {
    if (!value)
        return '';
    const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
    const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return [iv, cipher.getAuthTag(), ciphertext].map(part => part.toString('base64url')).join('.');
}
export function decryptToken(value: string) {
    if (!value)
        return '';
    const [iv, tag, ciphertext] = value.split('.').map(part => Buffer.from(part, 'base64url'));
    const cipher = createDecipheriv('aes-256-gcm', encryptionKey(), iv);
    cipher.setAuthTag(tag);
    return Buffer.concat([cipher.update(ciphertext), cipher.final()]).toString('utf8');
}
export function signAttribution(clid: string, now = Date.now()) {
    const payload = Buffer.from(JSON.stringify({ clid, at: now })).toString('base64url');
    return `${payload}.${createHmac('sha256', secret()).update(payload).digest('base64url')}`;
}
export function readAttribution(token?: string, now = Date.now()): string | null {
    try {
        if (!token || token.length > 1500)
            return null;
        const [payload, signature, extra] = token.split('.');
        if (!payload || !signature || extra)
            return null;
        const expected = createHmac('sha256', secret()).update(payload).digest();
        const actual = Buffer.from(signature, 'base64url');
        if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
            return null;
        const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
        if (typeof data.clid !== 'string' || !/^[A-Za-z0-9_-]{1,200}$/.test(data.clid) ||
            typeof data.at !== 'number' || !Number.isFinite(data.at) || data.at > now || now - data.at >= ATTRIBUTION_SECONDS * 1000)
            return null;
        return data.clid;
    }
    catch {
        return null;
    }
}
