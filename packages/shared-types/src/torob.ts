import { z } from 'zod';
const origin = z.string().url().refine(value => {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash;
}, 'نشانی باید فقط شامل پروتکل و دامنه باشد.');
export const torobSettingsSchema = z.object({
    enabled: z.boolean(),
    autoSync: z.boolean(),
    orderTracking: z.boolean(),
    actionTracking: z.boolean(),
    mode: z.enum(['shop', 'generator']),
    storeUrl: origin,
    apiUrl: origin,
    adminUrl: origin,
    shopToken: z.string().max(4000).optional(),
    webhookToken: z.string().max(4000).optional(),
}).strict();
export type TorobSettingsInput = z.infer<typeof torobSettingsSchema>;
export type TorobSettings = Omit<TorobSettingsInput, 'shopToken' | 'webhookToken'> & {
    hasShopToken: boolean;
    hasWebhookToken: boolean;
};
export const torobStatuses = ['no_problem', 'page_deleted_permanent_content', 'page_deleted_temporary_content', 'page_deleted_temporary_technical', 'page_not_active', 'page_not_accessible', 'in_progress_add', 'page_not_available', 'base_not_confirmed', 'price_not_valid', 'base_not_merged', 'base_image_rejected'] as const;
export const torobProductsSchema = z.object({
    product_ids: z.array(z.string().min(1).max(200)).min(1).max(500).optional(),
    status: z.enum(torobStatuses).optional(),
    updated_since: z.string().datetime({ offset: true }).optional(),
    cursor: z.string().max(2000).optional(),
    page_size: z.number().int().min(1).max(500).optional(),
}).strict();
export const torobProductIdsSchema = z.object({ product_ids: z.array(z.string().min(1).max(200)).min(1).max(5000) }).strict();
export const torobAnswerSchema = z.object({
    report_ids: z.array(z.number().int().positive()).min(1).max(1000),
    status: z.enum(['claimed_to_be_corrected', 'claimed_to_be_invalid']),
    description: z.string().max(200).optional(),
}).strict();
export const torobTransferSchema = z.object({
    destination: z.string().regex(/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/i),
    amount: z.number().int().min(1).max(10000000),
    request_id: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/),
}).strict();
export interface TorobRemoteProduct {
    product_id: string;
    page_url: string;
    statuses: string[];
    price: number;
    availability: boolean;
    error_title: string;
    updated_at: string;
}
export interface TorobRemotePage<T> {
    results: T[];
    next?: string | null;
    previous?: string | null;
    count?: number;
    unanswered_count?: number;
}
export interface TorobShop {
    domain: string;
    name: string;
    shop_status: string;
    product_summary: {
        total: number;
        available: number;
        not_available: number;
        not_accessible: number;
        not_active: number;
        deleted: number;
        calculated_at: string | null;
        not_accessible_errors: {
            error_title: string;
            count: number;
        }[];
    };
}
export interface TorobClick {
    product_id: string;
    product_url: string | null;
    clicked_at: string;
    new_session: boolean;
    click_type: string;
    click_price: number;
    product_price: number;
    buybox_click_price: number;
}
export interface TorobReport {
    report_id: number;
    product_id: string;
    product_name: string;
    product_url: string;
    report_type: string;
    status: string;
    is_open: boolean;
    report_count: number;
    reported_at: string;
    current_price: number;
    user_descriptions: string[];
}
export interface TorobConnection {
    connection_id: string;
    shop_domain: string;
    status: string;
    approve_url: string | null;
}
export interface TorobJob {
    id: string;
    status: string;
    attempts: number;
    itemCount: number;
    error: string | null;
    createdAt: string;
    nextAttemptAt: string;
}
export interface TorobStatus {
    settings: TorobSettings;
    productCount: number;
    attributedOrderCount: number;
    pendingJobs: number;
    failedJobs: number;
    lastScanAt: string | null;
    jobs: TorobJob[];
    endpoints: {
        products: string;
        orders: string;
        actions: string;
    };
}
