import { ArgumentsHost, Body, CanActivate, Catch, Controller, Delete, ExceptionFilter, ExecutionContext, ForbiddenException, Get, HttpCode, HttpException, Injectable, Post, Put, Query, Req, UseFilters, UseGuards } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { torobAnswerSchema, torobProductIdsSchema, torobProductsSchema, torobSettingsSchema, torobTransferSchema, type TorobSettingsInput } from '@onito/shared-types';
import { AuthGuard } from '../common/guards/auth.guard';
import { CurrentUser, type AuthUser } from '../common/decorators/current-user.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { TorobService } from './torob.service';
@Injectable()
export class TorobAdminGuard implements CanActivate {
    canActivate(context: ExecutionContext) {
        const { user } = context.switchToHttp().getRequest<{
            user?: AuthUser;
        }>();
        if (!user?.roles.some(role => ['admin', 'super_admin'].includes(role)))
            throw new ForbiddenException('بخش ترب فقط برای ادمین در دسترس است.');
        return true;
    }
}
const queryPage = { page: z.coerce.number().int().min(1).optional(), page_size: z.coerce.number().int().min(1).max(500).optional() };
const clicksSchema = z.object({ ...queryPage, date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
        const date = new Date(`${value}T00:00:00Z`);
        return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value && value <= new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran' }).format(new Date());
    }), click_type: z.enum(['normal', 'adv_click_bid', 'torobpay']).optional(), is_guaranteed: z.enum(['true', 'false']).optional() }).strict();
const reportsSchema = z.object({ ...queryPage, active_reports: z.enum(['active', 'inactive']).optional() }).strict();
const destinationSchema = z.object({ destination: z.string().regex(/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/i) }).strict();
const confirmSchema = z.object({ connection_id: z.string().uuid(), state: z.string().regex(/^[A-Za-z0-9_-]{43}$/), code: z.string().regex(/^[A-Za-z0-9_-]{43}$/) }).strict();
@Controller('v1/torob')
@UseGuards(AuthGuard, TorobAdminGuard)
export class TorobAdminController {
    constructor(private readonly torob: TorobService) { }
    @Get('status')
    async status() { return { success: true, data: await this.torob.status() }; }
    @Put('settings')
    async settings(
    @Body(new ZodValidationPipe(torobSettingsSchema))
    body: TorobSettingsInput, 
    @CurrentUser()
    actor: AuthUser) { return { success: true, data: await this.torob.save(body, actor) }; }
    @Get('preview')
    async preview() { return { success: true, data: await this.torob.preview() }; }
    @Post('sync')
    @HttpCode(200)
    async sync(
    @CurrentUser()
    actor: AuthUser) { return { success: true, data: await this.torob.sync(actor) }; }
    @Post('retry')
    @HttpCode(200)
    async retry(
    @CurrentUser()
    actor: AuthUser) { return { success: true, data: await this.torob.retry(actor) }; }
    @Get('shop')
    async shop() { return { success: true, data: await this.torob.shop('shop/') }; }
    @Post('products')
    @HttpCode(200)
    async products(
    @Body(new ZodValidationPipe(torobProductsSchema))
    body: z.infer<typeof torobProductsSchema>) {
        const { cursor, page_size, ...filters } = body;
        return { success: true, data: await this.torob.shop('products/', 'POST', filters, { cursor, page_size }) };
    }
    @Post('products/activate')
    @HttpCode(200)
    async activate(
    @Body(new ZodValidationPipe(torobProductIdsSchema))
    body: z.infer<typeof torobProductIdsSchema>, 
    @CurrentUser()
    actor: AuthUser) { return { success: true, data: await this.torob.mutation('products/activate/', body, actor) }; }
    @Post('products/deactivate')
    @HttpCode(200)
    async deactivate(
    @Body(new ZodValidationPipe(torobProductIdsSchema))
    body: z.infer<typeof torobProductIdsSchema>, 
    @CurrentUser()
    actor: AuthUser) { return { success: true, data: await this.torob.mutation('products/deactivate/', body, actor) }; }
    @Get('clicks')
    async clicks(
    @Query(new ZodValidationPipe(clicksSchema))
    query: z.infer<typeof clicksSchema>) { return { success: true, data: await this.torob.shop('clicks/', 'GET', undefined, query) }; }
    @Get('price-reports')
    async reports(
    @Query(new ZodValidationPipe(reportsSchema))
    query: z.infer<typeof reportsSchema>) { return { success: true, data: await this.torob.shop('price-reports/', 'GET', undefined, query) }; }
    @Post('price-reports/answer')
    @HttpCode(200)
    async answer(
    @Body(new ZodValidationPipe(torobAnswerSchema))
    body: z.infer<typeof torobAnswerSchema>, 
    @CurrentUser()
    actor: AuthUser) { return { success: true, data: await this.torob.mutation('price-reports/answer/', body, actor) }; }
    @Get('charge-transfer')
    async transferPreview(
    @Query(new ZodValidationPipe(destinationSchema))
    query: z.infer<typeof destinationSchema>) { return { success: true, data: await this.torob.shop('charge-transfer/', 'GET', undefined, query) }; }
    @Post('charge-transfer')
    @HttpCode(200)
    async transfer(
    @Body(new ZodValidationPipe(torobTransferSchema))
    body: z.infer<typeof torobTransferSchema>, 
    @CurrentUser()
    actor: AuthUser) { return { success: true, data: await this.torob.mutation('charge-transfer/', body, actor) }; }
    @Post('connection')
    @HttpCode(200)
    async connect(
    @CurrentUser()
    actor: AuthUser) { return { success: true, data: await this.torob.connect(actor) }; }
    @Get('connection')
    async connection(
    @CurrentUser()
    actor: AuthUser) { return { success: true, data: await this.torob.connection(actor, 'get') }; }
    @Post('connection/confirm')
    @HttpCode(200)
    async confirm(
    @Body(new ZodValidationPipe(confirmSchema))
    body: z.infer<typeof confirmSchema>, 
    @CurrentUser()
    actor: AuthUser) { return { success: true, data: await this.torob.connection(actor, 'confirm', body) }; }
    @Delete('connection')
    async disconnect(
    @CurrentUser()
    actor: AuthUser) { return { success: true, data: await this.torob.connection(actor, 'disconnect') }; }
}
/** The Torob feed contract has a plain string `error`, unlike panel API envelopes. */
@Catch()
export class TorobFeedFilter implements ExceptionFilter {
    catch(error: unknown, host: ArgumentsHost) {
        const status = error instanceof HttpException ? error.getStatus() : 500;
        host.switchToHttp().getResponse<FastifyReply>().status(status).send({ error: status < 500 && error instanceof Error ? error.message : 'Internal server error' });
    }
}
@Injectable()
export class TorobTokenGuard implements CanActivate {
    constructor(private readonly torob: TorobService) { }
    async canActivate(context: ExecutionContext) {
        const req = context.switchToHttp().getRequest<FastifyRequest>();
        const header = (name: string) => typeof req.headers[name] === 'string' ? req.headers[name] as string : undefined;
        const feature = req.url.split('?')[0].endsWith('/orders') ? 'orderTracking' : req.url.split('?')[0].endsWith('/actions') ? 'actionTracking' : 'enabled';
        await this.torob.authenticate(header('x-torob-token'), header('x-torob-token-version'), header('host'), feature);
        return true;
    }
}
const pullSchema = (key: string) => z.object({ [key]: z.string().datetime({ precision: null }), limit: z.coerce.number().int().min(1).max(1000) }).strict();
@Controller('torob')
@UseGuards(TorobTokenGuard)
@UseFilters(TorobFeedFilter)
export class TorobFeedController {
    constructor(private readonly torob: TorobService) { }
    @Post('v3/products')
    @HttpCode(200)
    products(
    @Body()
    body: unknown) { return this.torob.feed(body); }
    @Get('v1/orders')
    orders(
    @Query(new ZodValidationPipe(pullSchema('purchase_timestamp_gt')))
    query: {
        purchase_timestamp_gt: string;
        limit: number;
    }) { return this.torob.orders({ since: query.purchase_timestamp_gt, limit: query.limit }); }
    @Get('v1/actions')
    actions(
    @Query(new ZodValidationPipe(pullSchema('timestamp_gt')))
    query: {
        timestamp_gt: string;
        limit: number;
    }) { return this.torob.orders({ since: query.timestamp_gt, limit: query.limit }, true); }
}
@Controller('v1/torob-attribution')
export class TorobAttributionController {
    constructor(private readonly torob: TorobService) { }
    @Post()
    @HttpCode(200)
    capture(
    @Body(new ZodValidationPipe(z.object({ clid: z.string().regex(/^[A-Za-z0-9_-]{1,200}$/) }).strict()))
    body: {
        clid: string;
    }) { return this.torob.captureClick(body.clid); }
}
