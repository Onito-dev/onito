import type {
  AdjustInventoryBody,
  BulkAdjustInventoryBody,
  AuthTokens,
  Campaign,
  Coupon,
  CreateCampaignBody,
  CreateCouponBody,
  CreateOrderBody,
  CreateOrderCustomerBody,
  CreateOrderOnBehalfBody,
  OrderCustomerOption,
  AddOrderExtraBody,
  AddOrderItemBody,
  AddOrderNoteBody,
  AdjustOrderCostBody,
  UpdateOrderBody,
  UpdateOrderItemBody,
  UpdateOrderStatusBody,
  CreateShippingMethodBody,
  CreateShipmentBody,
  Customer,
  CustomerAddress,
  CreateCustomerAddressBody,
  UpdateCustomerAddressBody,
  UpdateCustomerBody,
  DashboardStats,
  Inventory,
  InventoryTransaction,
  Notification,
  Order,
  PayInstallmentBody,
  Payment,
  PaymentInstallment,
  Product,
  ProductAiImage,
  ProductAiResearch,
  ProductAiResearchBody,
  ProductAiResult,
  ProductAddon,
  ProductInstallmentScheduleBody,
  ShiftProductInstallmentsBody,
  CashbackReport,
  ProductInstallmentReport,
  ProductSalesReport,
  Publisher,
  PublisherCredentials,
  PublisherRemoveResult,
  CreatePublisherBody,
  UpdatePublisherBody,
  ProductReview,
  ReviewComment,
  ReviewSummary,
  RewardDefinition,
  RewardInput,
  CreateReviewBody,
  UpdateReviewBody,
  ModerateReviewBody,
  CreateReviewCommentBody,
  ReviewCommentStatus,
  UpdatePublisherCredentialsBody,
  PaymentPlan,
  SavePaymentPlanBody,
  SaveProductAddonBody,
  Settlement,
  Shipment,
  ShippingMethod,
  ApprovalRequest,
  AuditLogEntry,
  Banner,
  BannerBody,
  BlogPost,
  BlogPostBody,
  BlogPostUpdateBody,
  CreateApprovalBody,
  Faq,
  FaqBody,
  Page,
  PageBody,
  ReviewApprovalBody,
  Setting,
  SystemHealth,
  UpdateCampaignBody,
  UpdateCouponBody,
  UpdateInstallmentBody,
  UpdateShipmentBody,
  UpdateShippingMethodBody,
  UploadReceiptBody,
  VerifyReceiptBody,
  WalletCreditBody,
  WalletDebitBody,
  WalletSummary,
} from "@onito/shared-types";

/**
 * Minimal typed API client for the Onito backend.
 *
 * Usage:
 *   const api = createClient({ baseUrl: process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api" });
 *   const orders = await api.orders.list({ page: 1, pageSize: 20 });
 */

import type { TorobSettingsInput, TorobStatus, TorobShop, TorobRemotePage, TorobRemoteProduct, TorobReport, TorobClick, TorobConnection } from '@onito/shared-types';

export interface ApiError {
  code: string;
  message: string;
  details?: unknown;
}

export class OnitoApiError extends Error {
  code: string;
  status: number;
  details?: unknown;

  constructor(status: number, error: ApiError) {
    super(error.message);
    this.name = "OnitoApiError";
    this.code = error.code;
    this.status = status;
    this.details = error.details;
  }
}

interface ClientOptions {
  baseUrl: string;
  getAccessToken?: () => string | null;
  onUnauthorized?: () => void;
  /**
   * Called when a request comes back 401. Resolve with fresh tokens to have the
   * original request retried once, or with `null` to give up (`onUnauthorized`
   * then runs). Access tokens live 15 minutes while refresh tokens live 7 days,
   * so without this a panel silently logs the user out mid-session.
   */
  refreshSession?: () => Promise<{ accessToken: string; refreshToken: string } | null>;
  /** Persist freshly minted tokens (the retry reads them via `getAccessToken`). */
  onSessionRefreshed?: (tokens: { accessToken: string; refreshToken: string }) => void;
}

interface PaginationParams {
  page?: number;
  pageSize?: number;
  sort?: string;
  search?: string;
  [key: string]: unknown;
}

export interface Paginated<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

/** Result of `uploads.image()` — `url` is what goes into the product record. */
export interface UploadedImage {
  url: string;
  path: string;
  mime: string;
  bytes: number;
}

export function createClient(options: ClientOptions) {
  const {
    baseUrl,
    getAccessToken,
    onUnauthorized,
    refreshSession,
    onSessionRefreshed,
  } = options;

  /**
   * Single-flight refresh: a page that fires five requests with an expired
   * token must rotate the refresh token ONCE (the backend revokes it on use, so
   * parallel rotations would make every request after the first fail).
   */
  let refreshInFlight: Promise<{ accessToken: string; refreshToken: string } | null> | null =
    null;
  function refreshOnce() {
    if (!refreshSession) return Promise.resolve(null);
    if (!refreshInFlight) {
      refreshInFlight = refreshSession()
        .catch(() => null)
        .finally(() => {
          refreshInFlight = null;
        });
    }
    return refreshInFlight;
  }

  const cleanBase = (baseUrl || "").trim().replace(/\/+$/, "");
  // If baseUrl is an absolute URL pointing to backend without trailing /api, ensure /api is attached
  const normalizedBase =
    cleanBase &&
    !cleanBase.startsWith("/") &&
    !cleanBase.endsWith("/api") &&
    !cleanBase.includes("/backend-api")
      ? `${cleanBase}/api`
      : cleanBase;

  async function request<T>(
    path: string,
    init: RequestInit = {},
    query?: Record<string, unknown>,
    /** Internal: true once the request has already been retried after a refresh. */
    retried = false,
    responseType: "json" | "blob" = "json"
  ): Promise<T> {
    const cleanPath = path.startsWith("/") ? path : `/${path}`;
    const fullPath = `${normalizedBase}${cleanPath}`.replace(/([^:]\/)\/+/g, "$1");
    const origin =
      typeof window !== "undefined" && window?.location?.origin
        ? window.location.origin
        : "http://localhost";
    const url = new URL(fullPath, origin);
    if (query) {
      for (const [key, value] of Object.entries(query)) {
        if (value !== undefined && value !== null && value !== "") {
          url.searchParams.set(key, String(value));
        }
      }
    }

    // Only advertise a JSON body when one exists — Fastify rejects an empty
    // body sent with Content-Type: application/json (e.g. POST publish/refund
    // or DELETE endpoints that have no payload).
    const headers: Record<string, string> = {
      ...(init.headers as Record<string, string>),
    };
    // JSON unless the caller brought its own type — raw uploads set
    // `Content-Type: image/png` and must not be relabelled as JSON.
    if (init.body && !headers["Content-Type"]) {
      headers["Content-Type"] = "application/json";
    }
    const token = getAccessToken?.();
    if (token) headers.Authorization = `Bearer ${token}`;

    let res: Response;
    try {
      res = await fetch(url.toString(), { ...init, headers });
    } catch (fetchErr: unknown) {
      const errMsg = (fetchErr as Error)?.message || "خطا در برقراری ارتباط با سرور.";
      throw new OnitoApiError(0, {
        code: "NETWORK_ERROR",
        message: `عدم دسترسی به سرور (${url.hostname || "نامشخص"}): ${errMsg}. لطفاً وضعیت اتصال و CORS را بررسی کنید.`,
        details: { url: url.toString(), originalError: String(fetchErr) },
      });
    }

    if (res.status === 401) {
      if (!retried && refreshSession) {
        const fresh = await refreshOnce();
        if (fresh) {
          onSessionRefreshed?.(fresh);
          return request<T>(path, init, query, true, responseType);
        }
      }
      onUnauthorized?.();
    }

    if (res.ok && responseType === "blob") return await res.blob() as T;
    const body = await res.json().catch(() => null);

    if (!res.ok) throw apiError(res, body);

    return (body?.data ?? body) as T;
  }

  /** One place for the backend's error envelope, shared by every method. */
  function apiError(res: Response, body: unknown): OnitoApiError {
    let code = "UNKNOWN";
    let message = "خطای سرور. لطفاً دوباره تلاش کنید.";
    let details: unknown = undefined;

    if (body && typeof body === "object") {
      const envelope = body as Record<string, unknown>;
      const nested = envelope.error;
      if (typeof nested === "object" && nested !== null) {
        const err = nested as Record<string, unknown>;
        code = (err.code as string) || code;
        message = (err.message as string) || message;
        details = err.details;
      } else if (typeof envelope.message === "string" && envelope.message.trim()) {
        message = envelope.message;
        code =
          typeof nested === "string" ? nested : String(envelope.statusCode || code);
      } else if (Array.isArray(envelope.message)) {
        message = envelope.message.join(" - ");
        code = typeof nested === "string" ? nested : "VALIDATION_ERROR";
      } else if (typeof nested === "string" && nested.trim()) {
        message = nested;
        code = String(envelope.statusCode || code);
      }
    }

    return new OnitoApiError(res.status, { code, message, details });
  }

  /**
   * Send one image as the RAW request body. The backend sniffs the bytes and
   * stores them under a generated name, so the response `url` is the only thing
   * callers need. A 401 is retried once after a token refresh, exactly like
   * `request`, because an upload is the most annoying thing to lose mid-form.
   */
  async function uploadImage(file: Blob, fileName?: string): Promise<UploadedImage> {
    const url = `${normalizedBase}/v1/uploads/images`;

    const send = async (): Promise<Response> => {
      const headers: Record<string, string> = {
        "Content-Type": file.type || "application/octet-stream",
      };
      // Header values must be ASCII, and Persian file names are the norm here.
      const name = fileName ?? (file as File).name;
      if (name) headers["X-File-Name"] = encodeURIComponent(name);
      const token = getAccessToken?.();
      if (token) headers.Authorization = `Bearer ${token}`;

      try {
        return await fetch(url, { method: "POST", body: file, headers });
      } catch (fetchErr) {
        throw new OnitoApiError(0, {
          code: "NETWORK_ERROR",
          message: `آپلود تصویر ناموفق بود: ${(fetchErr as Error)?.message || "خطای شبکه"}.`,
          details: { url, originalError: String(fetchErr) },
        });
      }
    };

    let res = await send();
    if (res.status === 401 && refreshSession) {
      const fresh = await refreshOnce();
      if (fresh) {
        onSessionRefreshed?.(fresh);
        res = await send();
      } else {
        onUnauthorized?.();
      }
    }

    const body = await res.json().catch(() => null);
    if (!res.ok) throw apiError(res, body);
    return ((body as { data?: unknown })?.data ?? body) as UploadedImage;
  }

  return {
    request,
    torob: {
      status: () => request<TorobStatus>('/v1/torob/status'),
      save: (body: TorobSettingsInput) => request('/v1/torob/settings', { method: 'PUT', body: JSON.stringify(body) }),
      preview: () => request<{ products: { page_unique: string; title: string; current_price: number; availability: boolean; page_url: string; image_links: string[] }[] }>('/v1/torob/preview'),
      sync: () => request<{ queued: number }>('/v1/torob/sync', { method: 'POST' }),
      retry: () => request('/v1/torob/retry', { method: 'POST' }),
      shop: () => request<TorobShop>('/v1/torob/shop'),
      products: (body: Record<string, unknown>) => request<TorobRemotePage<TorobRemoteProduct>>('/v1/torob/products', { method: 'POST', body: JSON.stringify(body) }),
      setActive: (product_ids: string[], active: boolean) => request(`/v1/torob/products/${active ? 'activate' : 'deactivate'}`, { method: 'POST', body: JSON.stringify({ product_ids }) }),
      clicks: (query: Record<string, unknown>) => request<TorobRemotePage<TorobClick>>('/v1/torob/clicks', {}, query),
      reports: (query: Record<string, unknown>) => request<TorobRemotePage<TorobReport>>('/v1/torob/price-reports', {}, query),
      answer: (report_ids: number[], status: 'claimed_to_be_corrected' | 'claimed_to_be_invalid', description: string) => request<{ answered_report_ids: number[] }>('/v1/torob/price-reports/answer', { method: 'POST', body: JSON.stringify({ report_ids, status, description }) }),
      transferPreview: (destination: string) => request<{ destination: { domain: string; name: string }; transferable_cash: number }>('/v1/torob/charge-transfer', {}, { destination }),
      transfer: (body: { destination: string; amount: number; request_id: string }) => request<{ amount: number; balance: number }>('/v1/torob/charge-transfer', { method: 'POST', body: JSON.stringify(body) }),
      connect: () => request<TorobConnection & { state: string }>('/v1/torob/connection', { method: 'POST' }),
      connection: () => request<TorobConnection>('/v1/torob/connection'),
      confirm: (body: { connection_id: string; code: string; state: string }) => request<TorobConnection>('/v1/torob/connection/confirm', { method: 'POST', body: JSON.stringify(body) }),
      disconnect: () => request('/v1/torob/connection', { method: 'DELETE' }),
    },
    download: (path: string, signal?: AbortSignal) => request<Blob>(path, { signal }, undefined, false, "blob"),

    /** Image uploads — `uploads.image(file)` returns the stored public URL. */
    uploads: {
      image: (file: Blob, fileName?: string) => uploadImage(file, fileName),
    },

    auth: {
      login: (payload: { phone: string; password?: string; otp?: string }) =>
        request<AuthTokens>("/v1/auth/login", { method: "POST", body: JSON.stringify(payload) }),
      refresh: (refreshToken: string) =>
        request<AuthTokens>("/v1/auth/refresh", { method: "POST", body: JSON.stringify({ refreshToken }) }),
      logout: (payload?: { refreshToken?: string }) =>
        request<void>("/v1/auth/logout", {
          method: "POST",
          body: payload ? JSON.stringify(payload) : undefined,
        }),
      me: () => request<{ user: unknown }>("/v1/me"),
    },

    products: {
      ai: {
        research: (body: ProductAiResearchBody) =>
          request<ProductAiResearch>("/v1/products/ai/research", { method: "POST", body: JSON.stringify(body) }),
        parse: (response: string) =>
          request<ProductAiResult>("/v1/products/ai/parse", { method: "POST", body: JSON.stringify({ response }) }),
        image: (url: string) =>
          request<ProductAiImage>("/v1/products/ai/images", { method: "POST", body: JSON.stringify({ url }) }),
      },
      list: (params: PaginationParams = {}) =>
        request<Paginated<Product>>("/v1/products", {}, params),
      get: (id: string) => request<Product>(`/v1/products/${id}`),
      create: (body: Partial<Product>) =>
        request<Product>("/v1/products", { method: "POST", body: JSON.stringify(body) }),
      update: (id: string, body: Partial<Product>) =>
        request<Product>(`/v1/products/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
      remove: (id: string) => request<void>(`/v1/products/${id}`, { method: "DELETE" }),
      // ── Addons (افزونه‌ها) ──
      addons: {
        list: (productId: string) =>
          request<ProductAddon[]>(`/v1/products/${productId}/addons`),
        create: (productId: string, body: SaveProductAddonBody) =>
          request<ProductAddon>(`/v1/products/${productId}/addons`, {
            method: "POST",
            body: JSON.stringify(body),
          }),
        update: (productId: string, addonId: string, body: SaveProductAddonBody) =>
          request<ProductAddon>(`/v1/products/${productId}/addons/${addonId}`, {
            method: "PUT",
            body: JSON.stringify(body),
          }),
        remove: (productId: string, addonId: string) =>
          request<{ id: string }>(`/v1/products/${productId}/addons/${addonId}`, {
            method: "DELETE",
          }),
      },
    },

    publishers: {
      list: (params: PaginationParams = {}) =>
        request<Paginated<Publisher>>("/v1/publishers", {}, params),
      get: (id: string) => request<Publisher & { credentials?: PublisherCredentials }>(`/v1/publishers/${id}`),
      create: (body: CreatePublisherBody) =>
        request<Publisher>("/v1/publishers", { method: "POST", body: JSON.stringify(body) }),
      update: (id: string, body: UpdatePublisherBody) =>
        request<Publisher>(`/v1/publishers/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
      /** Removes the publisher, or deactivates it when it owns any history. */
      remove: (id: string) =>
        request<PublisherRemoveResult>(`/v1/publishers/${id}`, { method: "DELETE" }),
      getCredentials: (id: string) =>
        request<PublisherCredentials>(`/v1/publishers/${id}/credentials`),
      updateCredentials: (id: string, body: UpdatePublisherCredentialsBody) =>
        request<PublisherCredentials>(`/v1/publishers/${id}/credentials`, {
          method: "PATCH",
          body: JSON.stringify(body),
        }),
    },

    campaigns: {
      list: (params: PaginationParams = {}) =>
        request<Paginated<Campaign>>("/v1/campaigns", {}, params),
      get: (id: string) => request<Campaign>(`/v1/campaigns/${id}`),
      create: (body: CreateCampaignBody) =>
        request<Campaign>("/v1/campaigns", { method: "POST", body: JSON.stringify(body) }),
      update: (id: string, body: UpdateCampaignBody) =>
        request<Campaign>(`/v1/campaigns/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
      publish: (id: string) =>
        request<Campaign>(`/v1/campaigns/${id}/publish`, { method: "POST" }),
      remove: (id: string) =>
        request<Campaign>(`/v1/campaigns/${id}`, { method: "DELETE" }),
    },

    orders: {
      list: (params: PaginationParams = {}) =>
        request<Paginated<Order>>("/v1/orders", {}, params),
      pendingReceipts: (params: PaginationParams = {}) =>
        request<Paginated<Order>>("/v1/orders/receipts/pending", {}, params),
      reviewedReceipts: (params: PaginationParams = {}) =>
        request<Paginated<Order>>("/v1/orders/receipts/reviewed", {}, params),
      get: (id: string) => request<Order>(`/v1/orders/${id}`),
      create: (body: CreateOrderBody) =>
        request<Order>("/v1/orders", { method: "POST", body: JSON.stringify(body) }),
      /** Panel: create an order FOR a specific customer (scoped to own products for a publisher). */
      createOnBehalf: (body: CreateOrderOnBehalfBody) =>
        request<Order>("/v1/orders/on-behalf", { method: "POST", body: JSON.stringify(body) }),
      /** Panel: find customers to attach an on-behalf order to (name or phone). */
      searchCustomers: (q: string) =>
        request<{ data: OrderCustomerOption[] }>(
          "/v1/orders/customers/search",
          {},
          { q }
        ),
      /** Panel: create (or reuse) the customer of an on-behalf order. */
      createCustomer: (body: CreateOrderCustomerBody) =>
        request<OrderCustomerOption>("/v1/orders/customers", {
          method: "POST",
          body: JSON.stringify(body),
        }),
      uploadReceipt: (id: string, body: UploadReceiptBody) =>
        request<Order>(`/v1/orders/${id}/receipt`, { method: "POST", body: JSON.stringify(body) }),
      verifyReceipt: (id: string, body: { action: "approve" | "reject"; reason?: string }) =>
        request<Order>(`/v1/orders/${id}/receipt/verify`, { method: "POST", body: JSON.stringify(body) }),
      addItem: (id: string, body: AddOrderItemBody) =>
        request<Order>(`/v1/orders/${id}/items`, { method: "POST", body: JSON.stringify(body) }),
      updateItem: (id: string, itemId: string, body: UpdateOrderItemBody) =>
        request<Order>(`/v1/orders/${id}/items/${itemId}`, {
          method: "PATCH",
          body: JSON.stringify(body),
        }),
      removeItem: (id: string, itemId: string) =>
        request<Order>(`/v1/orders/${id}/items/${itemId}`, { method: "DELETE" }),
      /** Add an addon or manually-defined extra line to one existing order line. */
      addExtra: (id: string, itemId: string, body: AddOrderExtraBody) =>
        request<Order>(`/v1/orders/${id}/items/${itemId}/extras`, {
          method: "POST",
          body: JSON.stringify(body),
        }),
      /** Remove an extra/addon line from an order line. */
      removeExtra: (id: string, itemId: string, extraId: string) =>
        request<Order>(`/v1/orders/${id}/items/${itemId}/extras/${extraId}`, {
          method: "DELETE",
        }),
      /** Record an internal note on the order timeline. */
      addNote: (id: string, body: AddOrderNoteBody) =>
        request<{ id: string }>(`/v1/orders/${id}/notes`, {
          method: "POST",
          body: JSON.stringify(body),
        }),
      remove: (id: string) =>
        request<{ id: string }>(`/v1/orders/${id}`, { method: "DELETE" }),
      adjustCost: (id: string, body: AdjustOrderCostBody) =>
        request<Order>(`/v1/orders/${id}/adjustments`, {
          method: "POST",
          body: JSON.stringify(body),
        }),
      updateStatus: (id: string, body: UpdateOrderStatusBody) =>
        request<Order>(`/v1/orders/${id}/status`, {
          method: "PATCH",
          body: JSON.stringify(body),
        }),
      update: (id: string, body: UpdateOrderBody) =>
        request<Order>(`/v1/orders/${id}`, {
          method: "PATCH",
          body: JSON.stringify(body),
        }),
    },

    payments: {
      list: (params: PaginationParams = {}) =>
        request<Paginated<Payment>>("/v1/payments", {}, params),
      get: (id: string) => request<Payment>(`/v1/payments/${id}`),
      refund: (id: string) =>
        request<Payment>(`/v1/payments/${id}/refund`, { method: "POST" }),
    },

    customers: {
      list: (params: PaginationParams = {}) =>
        request<Paginated<Customer>>("/v1/customers", {}, params),
      get: (id: string) => request<Customer>(`/v1/customers/${id}`),
      update: (id: string, body: UpdateCustomerBody) =>
        request<Customer>(`/v1/customers/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
      createAddress: (id: string, body: CreateCustomerAddressBody) =>
        request<CustomerAddress>(`/v1/customers/${id}/addresses`, { method: "POST", body: JSON.stringify(body) }),
      updateAddress: (id: string, addressId: string, body: UpdateCustomerAddressBody) =>
        request<CustomerAddress>(`/v1/customers/${id}/addresses/${addressId}`, { method: "PATCH", body: JSON.stringify(body) }),
    },

    /**
     * Customer wallets. Customers can never top up their own wallet — money is
     * added by an admin/finance credit and can only be spent on new orders.
     */
    wallet: {
      /** The signed-in customer's own wallet. */
      me: () =>
        request<WalletSummary>("/v1/wallet/me"),
      /** Panel: one customer's wallet (balance + ledger). */
      forCustomer: (customerId: string) =>
        request<WalletSummary>(`/v1/wallet/${customerId}`),
      /** Panel: add money to a customer's wallet (`payments.verify`). */
      credit: (body: WalletCreditBody) =>
        request<{ customerId: string; balanceToman: number; amountToman: number }>(
          "/v1/wallet/credit",
          { method: "POST", body: JSON.stringify(body) }
        ),
      /** Panel: remove money from a customer's wallet (`payments.verify`). */
      debit: (body: WalletDebitBody) =>
        request<{ customerId: string; balanceToman: number; amountToman: number }>(
          "/v1/wallet/debit",
          { method: "POST", body: JSON.stringify(body) }
        ),
    },

    installments: {
      list: (params: PaginationParams = {}) =>
        request<Paginated<PaymentInstallment>>("/v1/installments", {}, params),
      overdue: (params: PaginationParams = {}) =>
        request<Paginated<PaymentInstallment>>("/v1/installments/overdue", {}, params),
      get: (id: string) => request<PaymentInstallment>(`/v1/installments/${id}`),
      pay: (id: string, body: PayInstallmentBody) =>
        request<PaymentInstallment>(`/v1/installments/${id}/pay`, {
          method: "POST",
          body: JSON.stringify(body),
        }),
      verify: (id: string, body: VerifyReceiptBody) =>
        request<PaymentInstallment>(`/v1/installments/${id}/verify`, {
          method: "POST",
          body: JSON.stringify(body),
        }),
      update: (id: string, body: UpdateInstallmentBody) =>
        request<PaymentInstallment>(`/v1/installments/${id}`, {
          method: "PATCH",
          body: JSON.stringify(body),
        }),
      /** Panel: set a product's installment start date (re-anchors unpaid installments). */
      setProductSchedule: (body: ProductInstallmentScheduleBody) =>
        request<{
          productId: string;
          startAt: string | null;
          intervalMonths: number;
          updatedInstallments: number;
          affectedOrders: number;
        }>("/v1/installments/product-schedule", {
          method: "POST",
          body: JSON.stringify(body),
        }),
      /** Panel: shift a product's unpaid installments by ±N days (spacing preserved). */
      shiftProduct: (body: ShiftProductInstallmentsBody) =>
        request<{
          productId: string;
          days: number;
          updatedInstallments: number;
          affectedOrders: number;
        }>("/v1/installments/product-shift", {
          method: "POST",
          body: JSON.stringify(body),
        }),
    },

    paymentPlans: {
      list: () => request<PaymentPlan[]>("/v1/payment-plans"),
      create: (body: SavePaymentPlanBody) =>
        request<PaymentPlan>("/v1/payment-plans", {
          method: "POST",
          body: JSON.stringify(body),
        }),
      update: (id: string, body: SavePaymentPlanBody) =>
        request<PaymentPlan>(`/v1/payment-plans/${id}`, {
          method: "PATCH",
          body: JSON.stringify(body),
        }),
      remove: (id: string) =>
        request<PaymentPlan | { id: string }>(`/v1/payment-plans/${id}`, {
          method: "DELETE",
        }),
    },

    rewards: {
      awardPublisherGold: (body: { phone: string; reason: string }) =>
        request<{ awarded: boolean }>("/v1/rewards/manage/publisher-gold", { method: "POST", body: JSON.stringify(body) }),
      list: () => request<RewardDefinition[]>("/v1/rewards/manage", { cache: "no-store" }),
      publishers: () => request<Array<{ id: string; nameFa: string }>>("/v1/rewards/manage/publishers", { cache: "no-store" }),
      create: (body: RewardInput) =>
        request<RewardDefinition>("/v1/rewards/manage", { method: "POST", body: JSON.stringify(body) }),
      update: (id: string, body: RewardInput) =>
        request<RewardDefinition>(`/v1/rewards/manage/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
    },
    coupons: {
      list: (params: PaginationParams = {}) =>
        request<Paginated<Coupon>>("/v1/coupons", {}, params),
      get: (id: string) => request<Coupon>(`/v1/coupons/${id}`),
      create: (body: CreateCouponBody) =>
        request<Coupon>("/v1/coupons", { method: "POST", body: JSON.stringify(body) }),
      update: (id: string, body: UpdateCouponBody) =>
        request<Coupon>(`/v1/coupons/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
      remove: (id: string) =>
        request<Coupon>(`/v1/coupons/${id}`, { method: "DELETE" }),
    },

    inventory: {
      list: (params: PaginationParams = {}) =>
        request<Paginated<Inventory>>("/v1/inventory", {}, params),
      get: (productId: string) =>
        request<{ inventory: Inventory; transactions: InventoryTransaction[] }>(`/v1/inventory/${productId}`),
      transactions: (params: PaginationParams = {}) =>
        request<Paginated<InventoryTransaction>>("/v1/inventory/transactions", {}, params),
      adjust: (productId: string, body: AdjustInventoryBody) =>
        request<Inventory>(`/v1/inventory/${productId}/adjust`, {
          method: "POST",
          body: JSON.stringify(body),
        }),
      /** Edit several products' stock/threshold in one request (bulk). */
      bulkAdjust: (body: BulkAdjustInventoryBody) =>
        request<{
          updated: number;
          rows: {
            productId: string;
            currentStock: number;
            reservedStock: number;
            minimumStock: number;
            availableStock: number;
          }[];
        }>("/v1/inventory/bulk-adjust", {
          method: "POST",
          body: JSON.stringify(body),
        }),
    },

    shipping: {
      methods: {
        list: (params: PaginationParams = {}) =>
          request<Paginated<ShippingMethod>>("/v1/shipping/methods", {}, params),
        get: (id: string) => request<ShippingMethod>(`/v1/shipping/methods/${id}`),
        create: (body: CreateShippingMethodBody) =>
          request<ShippingMethod>("/v1/shipping/methods", {
            method: "POST",
            body: JSON.stringify(body),
          }),
        update: (id: string, body: UpdateShippingMethodBody) =>
          request<ShippingMethod>(`/v1/shipping/methods/${id}`, {
            method: "PATCH",
            body: JSON.stringify(body),
          }),
        remove: (id: string) =>
          request<ShippingMethod>(`/v1/shipping/methods/${id}`, { method: "DELETE" }),
        /** Public list for checkout — only active methods, no auth required. */
        public: (productId?: string) => request<ShippingMethod[]>(
          `/v1/shipping/methods/public${productId ? `?productId=${encodeURIComponent(productId)}` : ""}`
        ),
      },
      shipments: {
        create: (body: CreateShipmentBody) =>
          request<Shipment>("/v1/shipping/shipments", {
            method: "POST",
            body: JSON.stringify(body),
          }),
        list: (params: PaginationParams = {}) =>
          request<Paginated<Shipment>>("/v1/shipping/shipments", {}, params),
        get: (id: string) => request<Shipment>(`/v1/shipping/shipments/${id}`),
        update: (id: string, body: UpdateShipmentBody) =>
          request<Shipment>(`/v1/shipping/shipments/${id}`, {
            method: "PATCH",
            body: JSON.stringify(body),
          }),
      },
    },

    /**
     * READ-ONLY historical settlement rows. Onito has no publisher payout flow
     * (card-to-card straight to the publisher's own card, confirmed by the
     * publisher), so there is no create/approve/pay method here on purpose.
     */
    settlements: {
      list: (params: PaginationParams = {}) =>
        request<Paginated<Settlement>>("/v1/settlements", {}, params),
      get: (id: string) => request<Settlement>(`/v1/settlements/${id}`),
    },

    reports: {
      dashboard: () => request<DashboardStats>("/v1/reports/dashboard"),
      productSales: (params: { publisherId?: string; productId?: string } = {}) =>
        request<ProductSalesReport>("/v1/reports/product-sales", {}, params),
      productInstallments: (params: { productId: string; publisherId?: string }) =>
        request<ProductInstallmentReport>("/v1/reports/product-installments", {}, params),
      /** Platform-wide cashback ledger rollup (grants, reversals, per order). */
      cashback: (params: { publisherId?: string } = {}) =>
        request<CashbackReport>("/v1/reports/cashback", {}, params),
    },

    health: {
      /** Public liveness probe. */
      basic: () => request<{ status: string; version: string; timestamp: string }>("/health"),
      /** Authenticated deep check: live DB ping, version, uptime. */
      system: () =>
        request<SystemHealth>("/health/system"),
    },

    notifications: {
      list: (params: PaginationParams = {}) =>
        request<Paginated<Notification>>("/v1/notifications", {}, params),
      unreadCount: () =>
        request<{ count: number }>("/v1/notifications/unread-count"),
      markRead: (id: string) =>
        request<Notification>(`/v1/notifications/${id}/read`, { method: "POST" }),
      markAllRead: () =>
        request<{ count: number }>("/v1/notifications/read-all", { method: "POST" }),
    },

    /** Content (CMS): posts, pages, faqs, banners, settings. */
    content: {
      posts: {
        list: (params: PaginationParams = {}) =>
          request<Paginated<BlogPost>>("/v1/content/posts", {}, params),
        get: (id: string) => request<BlogPost>(`/v1/content/posts/${id}`),
        create: (body: BlogPostBody) =>
          request<BlogPost>("/v1/content/posts", {
            method: "POST",
            body: JSON.stringify(body),
          }),
        update: (id: string, body: BlogPostUpdateBody) =>
          request<BlogPost>(`/v1/content/posts/${id}`, {
            method: "PATCH",
            body: JSON.stringify(body),
          }),
        remove: (id: string) =>
          request<{ id: string }>(`/v1/content/posts/${id}`, { method: "DELETE" }),
      },
      pages: {
        list: (params: PaginationParams = {}) =>
          request<Paginated<Page>>("/v1/content/pages", {}, params),
        get: (id: string) => request<Page>(`/v1/content/pages/${id}`),
        create: (body: PageBody) =>
          request<Page>("/v1/content/pages", { method: "POST", body: JSON.stringify(body) }),
        update: (id: string, body: Partial<PageBody>) =>
          request<Page>(`/v1/content/pages/${id}`, {
            method: "PATCH",
            body: JSON.stringify(body),
          }),
        remove: (id: string) =>
          request<{ id: string }>(`/v1/content/pages/${id}`, { method: "DELETE" }),
      },
      faqs: {
        list: (params: PaginationParams = {}) =>
          request<Paginated<Faq>>("/v1/content/faqs", {}, params),
        create: (body: FaqBody) =>
          request<Faq>("/v1/content/faqs", { method: "POST", body: JSON.stringify(body) }),
        update: (id: string, body: Partial<FaqBody>) =>
          request<Faq>(`/v1/content/faqs/${id}`, {
            method: "PATCH",
            body: JSON.stringify(body),
          }),
        remove: (id: string) =>
          request<{ id: string }>(`/v1/content/faqs/${id}`, { method: "DELETE" }),
      },
      banners: {
        list: (params: PaginationParams = {}) =>
          request<Paginated<Banner>>("/v1/content/banners", {}, params),
        create: (body: BannerBody) =>
          request<Banner>("/v1/content/banners", { method: "POST", body: JSON.stringify(body) }),
        update: (id: string, body: Partial<BannerBody>) =>
          request<Banner>(`/v1/content/banners/${id}`, {
            method: "PATCH",
            body: JSON.stringify(body),
          }),
        remove: (id: string) =>
          request<{ id: string }>(`/v1/content/banners/${id}`, { method: "DELETE" }),
      },
      settings: {
        list: () => request<Setting[]>("/v1/content/settings"),
        get: (key: string) => request<Setting>(`/v1/content/settings/${key}`),
        /** The whole JSON document for that key is replaced. */
        set: (key: string, value: unknown) =>
          request<Setting>(`/v1/content/settings/${key}`, {
            method: "PUT",
            body: JSON.stringify({ value }),
          }),
        remove: (key: string) =>
          request<{ key: string }>(`/v1/content/settings/${key}`, { method: "DELETE" }),
      },
    },

    /** Publisher change approvals — an approved request is APPLIED server-side. */
    approvals: {
      list: (params: PaginationParams = {}) =>
        request<Paginated<ApprovalRequest>>("/v1/approvals", {}, params),
      get: (id: string) => request<ApprovalRequest>(`/v1/approvals/${id}`),
      create: (body: CreateApprovalBody) =>
        request<ApprovalRequest>("/v1/approvals", {
          method: "POST",
          body: JSON.stringify(body),
        }),
      review: (id: string, body: ReviewApprovalBody) =>
        request<ApprovalRequest>(`/v1/approvals/${id}/review`, {
          method: "PATCH",
          body: JSON.stringify(body),
        }),
      withdraw: (id: string) =>
        request<ApprovalRequest>(`/v1/approvals/${id}/withdraw`, { method: "PATCH" }),
    },

    /**
     * Product reviews (نظرات محصول).
     *
     * Reads are public on the backend — `OptionalAuthGuard` — so passing a token
     * additionally fills `isMine` / `hasVotedHelpful` and `summary.myReview`.
     * Everything that writes needs a session; `moderate` needs `reviews.moderate`.
     */
    reviews: {
      list: (params: PaginationParams = {}) =>
        request<Paginated<ProductReview>>("/v1/reviews", {}, params),
      summary: (productId: string) =>
        request<ReviewSummary>("/v1/reviews/summary", {}, { productId }),
      /** The caller's own reviews, held ones included. */
      mine: (params: PaginationParams = {}) =>
        request<Paginated<ProductReview>>("/v1/reviews/mine", {}, params),
      get: (id: string) => request<ProductReview>(`/v1/reviews/${id}`),
      create: (body: CreateReviewBody) =>
        request<ProductReview>("/v1/reviews", {
          method: "POST",
          body: JSON.stringify(body),
        }),
      update: (id: string, body: UpdateReviewBody) =>
        request<ProductReview>(`/v1/reviews/${id}`, {
          method: "PATCH",
          body: JSON.stringify(body),
        }),
      remove: (id: string) =>
        request<{ id: string }>(`/v1/reviews/${id}`, { method: "DELETE" }),
      /** Toggle the caller's "was this helpful?" vote. */
      helpful: (id: string) =>
        request<{ reviewId: string; hasVotedHelpful: boolean; helpfulCount: number }>(
          `/v1/reviews/${id}/helpful`,
          { method: "POST" }
        ),
      moderate: (id: string, body: ModerateReviewBody) =>
        request<ProductReview>(`/v1/reviews/${id}/moderate`, {
          method: "PATCH",
          body: JSON.stringify(body),
        }),
      comments: {
        /** Reply to a review, or to another reply via `parentId`. */
        add: (reviewId: string, body: CreateReviewCommentBody) =>
          request<ReviewComment>(`/v1/reviews/${reviewId}/comments`, {
            method: "POST",
            body: JSON.stringify(body),
          }),
        remove: (commentId: string) =>
          request<{ id: string }>(`/v1/reviews/comments/${commentId}`, {
            method: "DELETE",
          }),
        /** Hide/show a reply (moderators) without destroying the thread. */
        setStatus: (commentId: string, status: ReviewCommentStatus) =>
          request<ReviewComment>(`/v1/reviews/comments/${commentId}`, {
            method: "PATCH",
            body: JSON.stringify({ status }),
          }),
      },
    },

    /** Read-only audit trail (`audit.read`). */
    auditLogs: {
      list: (params: PaginationParams = {}) =>
        request<Paginated<AuditLogEntry>>("/v1/audit-logs", {}, params),
      get: (id: string) => request<AuditLogEntry>(`/v1/audit-logs/${id}`),
    },
  };
}

export type ApiClient = ReturnType<typeof createClient>;
