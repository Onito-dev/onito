import { BadGatewayException, BadRequestException, ConflictException, ForbiddenException, HttpException, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import type { TorobConnection, TorobSettingsInput, TorobSettings, TorobStatus } from '@onito/shared-types';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { decryptToken, encryptToken, signAttribution, verifyTorobJwt } from './torob-security';
import { feedInclude, feedWhere, mapTorobProduct, parseFeedRequest, productUrl } from './torob-feed';
const DEFAULTS = { enabled: false, autoSync: false, orderTracking: false, actionTracking: false, mode: 'shop' as const, storeUrl: 'https://onito.ir', apiUrl: 'https://api.onito.ir', adminUrl: 'https://admin.onito.ir' };
type Settings = Omit<TorobSettingsInput, 'shopToken' | 'webhookToken'>;
type Item = {
    page_url: string;
    page_unique: string;
};
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
@Injectable()
export class TorobService implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger(TorobService.name);
    private timer?: ReturnType<typeof setInterval>;
    private running = false;
    private lastShopCall = 0;
    private shopQueue: Promise<unknown> = Promise.resolve();
    constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) { }
    onModuleInit() {
        this.timer = setInterval(() => { void this.tick(); }, 5000);
        this.timer.unref();
    }
    onModuleDestroy() { if (this.timer)
        clearInterval(this.timer); }
    private async config(db: Prisma.TransactionClient = this.prisma) {
        const row = await db.torobIntegration.findUnique({ where: { id: 'default' } });
        return { row, settings: { ...DEFAULTS, ...(row?.settings as object || {}) } as Settings };
    }
    private publicSettings(settings: Settings, row: {
        shopToken: string;
        webhookToken: string;
    } | null): TorobSettings {
        return { ...settings, hasShopToken: Boolean(row?.shopToken), hasWebhookToken: Boolean(row?.webhookToken) };
    }
    async status(): Promise<TorobStatus> {
        const { row, settings } = await this.config();
        const [productCount, attributedOrderCount, pendingJobs, failedJobs, jobs] = await Promise.all([
            this.prisma.product.count({ where: feedWhere }),
            this.prisma.order.count({ where: { torobClid: { not: null }, parentOrderId: null } }),
            this.prisma.torobSyncJob.count({ where: { status: 'pending' } }),
            this.prisma.torobSyncJob.count({ where: { status: 'failed' } }),
            this.prisma.torobSyncJob.findMany({ orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, status: true, attempts: true, itemCount: true, error: true, createdAt: true, nextAttemptAt: true } }),
        ]);
        const base = `${settings.apiUrl}/api/torob`;
        return { settings: this.publicSettings(settings, row), productCount, attributedOrderCount, pendingJobs, failedJobs, lastScanAt: row?.lastScanAt?.toISOString() || null,
            jobs: jobs.map(job => ({ ...job, createdAt: job.createdAt.toISOString(), nextAttemptAt: job.nextAttemptAt.toISOString() })),
            endpoints: { products: `${base}/v3/products`, orders: `${base}/v1/orders`, actions: `${base}/v1/actions` } };
    }
    async save(input: TorobSettingsInput, actor: AuthUser) {
        const { shopToken, webhookToken, ...raw } = input;
        const settings = { ...raw, storeUrl: new URL(raw.storeUrl).origin, apiUrl: new URL(raw.apiUrl).origin, adminUrl: new URL(raw.adminUrl).origin };
        const { row: previous, settings: previousSettings } = await this.config();
        const tokens = { shopToken: shopToken === undefined ? previous?.shopToken || '' : encryptToken(shopToken.trim()), webhookToken: webhookToken === undefined ? previous?.webhookToken || '' : encryptToken(webhookToken.trim()) };
        if (settings.autoSync && !tokens.webhookToken)
            throw new BadRequestException('برای همگام‌سازی خودکار توکن وب‌هوک را ثبت کنید.');
        const row = await this.prisma.torobIntegration.upsert({ where: { id: 'default' }, create: { id: 'default', settings: json(settings), ...tokens },
            update: { settings: json(settings), ...tokens, ...(settings.storeUrl !== previousSettings.storeUrl ? { lastScanAt: null, connectionId: null, connectionState: null, connectionUser: null } : {}) } });
        await this.audit.write({ actor, action: 'TOROB_SETTINGS', entityKind: 'Torob', newValue: this.publicSettings(settings, row) });
        return this.publicSettings(settings, row);
    }
    async authenticate(token: string | undefined, version: string | undefined, host: string | undefined, feature: 'enabled' | 'orderTracking' | 'actionTracking') {
        const { settings } = await this.config();
        if (!settings.enabled || !settings[feature])
            throw new ForbiddenException('Torob access is disabled');
        const audience = new URL(settings.apiUrl).host;
        if (host !== audience)
            throw new ForbiddenException('Unexpected API hostname');
        verifyTorobJwt(token, version, audience);
    }
    async feed(body: unknown) {
        const request = parseFeedRequest(body), { settings } = await this.config();
        const where: Prisma.ProductWhereInput = { ...feedWhere };
        let page: number | undefined, cursorMode = false;
        let orderBy: Prisma.ProductOrderByWithRelationInput[] = [{ createdAt: 'desc' }, { id: 'desc' }];
        if ('page_uniques' in request)
            where.id = { in: request.page_uniques.filter(id => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) };
        else if ('page_urls' in request) {
            const slugs: string[] = [];
            for (const value of request.page_urls) {
                const url = new URL(value), match = url.pathname.match(/^\/shop\/([^/]+)\/?$/);
                if (url.origin === settings.storeUrl && match) {
                    try {
                        slugs.push(decodeURIComponent(match[1]));
                    }
                    catch { /* no match */ }
                }
            }
            where.slug = { in: slugs };
        }
        else if (request.sort === 'product_id_desc') {
            cursorMode = true;
            orderBy = [{ id: 'desc' }];
            if (request.cursor)
                where.id = { lt: request.cursor };
        }
        else {
            page = request.page;
            if (request.sort === 'date_updated_desc') {
                // Inventory changes must have the same update ordering as the feed timestamps.
                const offset = (page - 1) * 100;
                const ids = await this.prisma.$queryRaw<{
                    id: string;
                }[]> `SELECT p.id FROM products p JOIN publishers pub ON pub.id = p.publisher_id LEFT JOIN inventory i ON i.product_id = p.id WHERE p.status = 'active' AND pub.status = 'active' AND NOT EXISTS (SELECT 1 FROM campaigns c WHERE c.product_id = p.id AND c.status = 'active') ORDER BY GREATEST(p.updated_at, i.updated_at) DESC, p.id DESC LIMIT 100 OFFSET ${offset}`;
                const [total, records] = await Promise.all([this.prisma.product.count({ where }), this.prisma.product.findMany({ where: { id: { in: ids.map(row => row.id) } }, include: feedInclude })]);
                return { api_version: 'torob_api_v3', current_page: page, total, max_pages: Math.max(1, Math.ceil(total / 100)), products: ids.map(row => mapTorobProduct(records.find(p => p.id === row.id)!, settings.storeUrl)) };
            }
        }
        const specific = 'page_urls' in request || 'page_uniques' in request;
        const [total, records] = await Promise.all([cursorMode ? Promise.resolve(null) : this.prisma.product.count({ where }), this.prisma.product.findMany({ where, include: feedInclude, orderBy, take: cursorMode ? 101 : specific ? 1000 : 100, skip: page ? (page - 1) * 100 : 0 })]);
        const products = records.slice(0, cursorMode ? 100 : records.length).map(row => mapTorobProduct(row, settings.storeUrl));
        return { api_version: 'torob_api_v3', ...(cursorMode ? {} : { current_page: page || 1 }), total, max_pages: total === null ? null : Math.max(1, Math.ceil(total / 100)), next_cursor: cursorMode && records.length > 100 ? records[99].id : null, products };
    }
    async preview() { return this.feed({ page: 1, sort: 'date_added_desc' }); }
    async captureClick(clid: string) {
        const { settings } = await this.config();
        if (!settings.enabled || (!settings.orderTracking && !settings.actionTracking))
            return { token: null };
        return { token: signAttribution(clid) };
    }
    async orders(query: {
        since: string;
        limit: number;
    }, actions = false) {
        const { settings } = await this.config();
        const orders = await this.prisma.order.findMany({ where: { torobClid: { not: null }, parentOrderId: null, createdAt: { gt: new Date(query.since) },
                OR: [{ orderStatus: { in: ['cancelled', 'refunded'] } }, { paymentStatus: { in: ['paid', 'partially_paid', 'refunded'] } }, { orderStatus: { in: ['shipped', 'delivered', 'completed'] } }] },
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: query.limit, include: { items: { where: { lineKind: 'product' }, include: { product: { select: { slug: true } } } } } });
        return { success: true, data: orders.map(order => {
                const base = { last_updated_timestamp: order.updatedAt.toISOString(), torob_clid: order.torobClid, status: ['cancelled', 'refunded'].includes(order.orderStatus) || order.paymentStatus === 'refunded' ? 'cancelled' : 'completed' };
                if (actions)
                    return { ...base, timestamp: order.createdAt.toISOString(), action_type: 'purchase' };
                return { ...base, purchase_timestamp: order.createdAt.toISOString(), order_value: Number(order.totalItemsToman + order.sleevesTotalToman - order.discountToman), shipping_amount: Number(order.shippingFeeToman),
                    products: order.items.map(item => ({ product_url: productUrl(settings.storeUrl, item.product), product_price: Number(item.unitPriceToman), quantity: item.quantity })) };
            }) };
    }
    private async enqueue(db: Prisma.TransactionClient, items: Item[]) {
        for (let i = 0; i < items.length; i += 100) {
            const batch = items.slice(i, i + 100);
            await db.torobSyncJob.create({ data: { items: json(batch), itemCount: batch.length } });
        }
    }
    async sync(actor: AuthUser) {
        const { row, settings } = await this.config();
        if (!settings.enabled || !row?.webhookToken)
            throw new BadRequestException('اتصال و توکن وب‌هوک را فعال کنید.');
        // One manual full sync at a time; queued work survives restarts.
        const result = await this.prisma.$transaction(async (tx) => {
            await tx.$queryRaw `SELECT pg_advisory_xact_lock(74667201)::text`;
            if (await tx.torobSyncJob.count({ where: { status: 'pending' } }))
                throw new ConflictException('یک همگام‌سازی در صف است. پس از تکمیل دوباره تلاش کنید.');
            const products = await tx.product.findMany({ where: { status: { in: ['active', 'archived'] } }, select: { id: true, slug: true } });
            await this.enqueue(tx, products.map(product => ({ page_url: productUrl(settings.storeUrl, product), page_unique: product.id })));
            return { queued: products.length };
        });
        await this.audit.write({ actor, action: 'TOROB_SYNC', entityKind: 'Torob', newValue: result });
        return result;
    }
    async retry(actor: AuthUser) {
        const result = await this.prisma.torobSyncJob.updateMany({ where: { status: 'failed' }, data: { status: 'pending', attempts: 0, error: null, nextAttemptAt: new Date() } });
        await this.audit.write({ actor, action: 'TOROB_RETRY', entityKind: 'Torob', newValue: result });
        return result;
    }
    private async request(path: string, token: string, method: string, body?: unknown, query?: Record<string, unknown>) {
        const url = new URL(path, 'https://api.torob.com');
        for (const [key, value] of Object.entries(query || {}))
            if (value !== undefined && value !== '')
                url.searchParams.set(key, String(value));
        let response: Response;
        try {
            response = await fetch(url, { method, redirect: 'error', signal: AbortSignal.timeout(10000), headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
        }
        catch {
            throw new BadGatewayException('ارتباط با ترب برقرار نشد؛ دوباره تلاش کنید.');
        }
        const data = response.status === 204 ? null : await response.json().catch(() => null);
        if (!response.ok) {
            // Do not store/echo upstream error bodies: they may contain credentials.
            const knownCodes: Record<string, string> = {
                self_transfer: 'مقصد و مبدأ انتقال یکسان هستند.', insufficient_transferable_cash: 'اعتبار قابل انتقال کافی نیست.',
                destination_not_found: 'فروشگاه مقصد در ترب یافت نشد.', duplicate_request: 'این درخواست قبلاً پردازش شده است؛ پیش از انتقال مجدد مانده حساب را بررسی کنید.',
                balance_unavailable: 'محاسبه اعتبار موقتاً در دسترس نیست؛ دوباره تلاش کنید.',
            };
            const code = data && typeof data === 'object' && 'code' in data && typeof data.code === 'string' ? data.code : '';
            throw new HttpException(knownCodes[code] || `ترب درخواست را نپذیرفت (HTTP ${response.status}).`, response.status === 400 || response.status === 401 || response.status === 403 || response.status === 404 ? 400 : response.status === 429 ? 429 : response.status === 409 ? 409 : 502);
        }
        return data;
    }
    async shop(path: string, method = 'GET', body?: unknown, query?: Record<string, unknown>, generator = false) {
        const task = async () => {
            const { row, settings } = await this.config();
            if (!settings.enabled || !row?.shopToken)
                throw new BadRequestException('توکن Shop API و اتصال را فعال کنید.');
            if (generator && settings.mode !== 'generator')
                throw new BadRequestException('این قابلیت مخصوص فروشگاه‌ساز است.');
            const delay = Math.max(0, this.lastShopCall + 250 - Date.now());
            if (delay)
                await new Promise(resolve => setTimeout(resolve, delay));
            this.lastShopCall = Date.now();
            return this.request(`/${generator ? 'shop-generator' : 'shop-api'}/v1/${path}`, decryptToken(row.shopToken), method, body, generator ? query : { ...query, domain: new URL(settings.storeUrl).hostname });
        };
        const result = this.shopQueue.then(task, task);
        this.shopQueue = result.catch(() => undefined);
        return result;
    }
    async mutation(path: string, body: unknown, actor: AuthUser) {
        const result = await this.shop(path, 'POST', body);
        await this.audit.write({ actor, action: `TOROB_${path.replace(/\W+/g, '_').toUpperCase()}`, entityKind: 'Torob', newValue: body });
        return result;
    }
    async connect(actor: AuthUser) {
        const { settings } = await this.config(), state = randomBytes(32).toString('base64url');
        const result = await this.shop('connections/', 'POST', { shop_domain: new URL(settings.storeUrl).hostname, return_url: `${settings.adminUrl}/torob?state=${state}` }, undefined, true) as TorobConnection;
        await this.prisma.torobIntegration.update({ where: { id: 'default' }, data: { connectionId: result.connection_id, connectionUser: actor.id, connectionState: state, connectionExpiresAt: new Date(Date.now() + 15 * 60000) } });
        return { ...result, state };
    }
    async connection(actor: AuthUser, operation: 'get' | 'confirm' | 'disconnect', input?: {
        connection_id: string;
        code: string;
        state: string;
    }) {
        const { row } = await this.config();
        if (!row?.connectionId)
            throw new BadRequestException('ابتدا درخواست اتصال بدهید.');
        if (operation === 'confirm' && (!input || row.connectionId !== input.connection_id || row.connectionUser !== actor.id || row.connectionState !== input.state || !row.connectionExpiresAt || row.connectionExpiresAt.getTime() < Date.now()))
            throw new ForbiddenException('نشست تأیید اتصال نامعتبر یا منقضی شده است.');
        const path = `connections/${encodeURIComponent(row.connectionId)}/`;
        const result = await this.shop(operation === 'confirm' ? `${path}confirm/` : path, operation === 'get' ? 'GET' : operation === 'confirm' ? 'POST' : 'DELETE', operation === 'confirm' ? { code: input!.code } : undefined, undefined, true);
        if (operation !== 'get') {
            await this.prisma.torobIntegration.update({ where: { id: 'default' }, data: { connectionState: null, connectionExpiresAt: null } });
            await this.audit.write({ actor, action: `TOROB_CONNECTION_${operation.toUpperCase()}`, entityKind: 'Torob' });
        }
        return result;
    }
    private async tick() {
        if (this.running)
            return;
        this.running = true;
        try {
            await this.prisma.$transaction(async (tx) => {
                const locks = await tx.$queryRaw<{
                    locked: boolean;
                }[]> `SELECT pg_try_advisory_xact_lock(74667201) AS locked`;
                if (!locks[0]?.locked)
                    return;
                const { row, settings } = await this.config(tx);
                if (!row || !settings.enabled || !row.webhookToken)
                    return;
                const now = new Date();
                if (settings.autoSync && (!row.lastScanAt || now.getTime() - row.lastScanAt.getTime() >= 60000)) {
                    // Overlap exceeds commerce transaction duration: a transaction that
                    // commits just after this scan must still appear in the next one.
                    const since = new Date((row.lastScanAt?.getTime() || 0) - 60000);
                    const products = await tx.product.findMany({ where: { OR: [
                        { updatedAt: { gte: since } }, { inventory: { updatedAt: { gte: since } } },
                        { publisher: { updatedAt: { gte: since } } }, { campaigns: { some: { updatedAt: { gte: since } } } },
                    ] }, select: { id: true, slug: true } });
                    await this.enqueue(tx, products.map(product => ({ page_url: productUrl(settings.storeUrl, product), page_unique: product.id })));
                    await tx.torobIntegration.update({ where: { id: 'default' }, data: { lastScanAt: now } });
                }
                // Persisted spacing enforces <= 20 webhook requests/minute across replicas/restarts.
                if (row.lastWebhookAt && now.getTime() - row.lastWebhookAt.getTime() < 3100)
                    return;
                const job = await tx.torobSyncJob.findFirst({ where: { status: 'pending', nextAttemptAt: { lte: now } }, orderBy: { createdAt: 'asc' } });
                if (!job)
                    return;
                await tx.torobIntegration.update({ where: { id: 'default' }, data: { lastWebhookAt: now } });
                try {
                    await this.request('/update/webhook/v1/', decryptToken(row.webhookToken), 'POST', { items: job.items });
                    await tx.torobSyncJob.update({ where: { id: job.id }, data: { status: 'sent', attempts: { increment: 1 }, error: null } });
                }
                catch (error) {
                    const attempts = job.attempts + 1;
                    await tx.torobSyncJob.update({ where: { id: job.id }, data: { attempts, status: attempts >= 8 ? 'failed' : 'pending', error: error instanceof HttpException ? String(error.message) : 'خطای ارسال به ترب', nextAttemptAt: new Date(Date.now() + Math.min(3600000, 30000 * 2 ** (attempts - 1))) } });
                }
                // Bound successful job history; failed jobs remain available for review/retry.
                await tx.torobSyncJob.deleteMany({ where: { status: 'sent', createdAt: { lt: new Date(Date.now() - 30 * 86400000) } } });
            }, { timeout: 30000 });
        }
        catch (error) {
            // Missing migration must not stop commerce. Never log secrets or raw query parameters.
            this.logger.warn(error instanceof Prisma.PrismaClientKnownRequestError ? `Torob worker database error (${error.code})` : 'Torob worker temporarily unavailable');
        }
        finally {
            this.running = false;
        }
    }
}
