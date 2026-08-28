import type {
  AdjustInventoryBody,
  AuditLogEntry,
  AuthTokens,
  Campaign,
  Coupon,
  CreateCampaignBody,
  CreateCouponBody,
  CreateOrderBody,
  CreateShippingMethodBody,
  Customer,
  DashboardStats,
  Inventory,
  InventoryTransaction,
  Notification,
  Order,
  PayInstallmentBody,
  Payment,
  PaymentInstallment,
  Product,
  Publisher,
  Settlement,
  Shipment,
  ShippingMethod,
  UpdateCampaignBody,
  UpdateCouponBody,
  UpdateShipmentBody,
  UpdateShippingMethodBody,
  UploadReceiptBody,
  VerifyReceiptBody,
} from "@onito/shared-types";

/**
 * Minimal typed API client for the Onito backend.
 *
 * Usage:
 *   const api = createClient({ baseUrl: process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api" });
 *   const orders = await api.orders.list({ page: 1, pageSize: 20 });
 */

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

export function createClient(options: ClientOptions) {
  const { baseUrl, getAccessToken, onUnauthorized } = options;

  async function request<T>(
    path: string,
    init: RequestInit = {},
    query?: Record<string, unknown>
  ): Promise<T> {
    const url = new URL(baseUrl + path, window?.location?.origin ?? "http://localhost");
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
    if (init.body) headers["Content-Type"] = "application/json";
    const token = getAccessToken?.();
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(url.toString(), { ...init, headers });

    if (res.status === 401) {
      onUnauthorized?.();
    }

    const body = await res.json().catch(() => null);

    if (!res.ok) {
      const err = body?.error as ApiError | undefined;
      throw new OnitoApiError(
        res.status,
        err ?? { code: "UNKNOWN", message: "خطای ناشناخته سرویس" }
      );
    }

    return (body?.data ?? body) as T;
  }

  return {
    request,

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
      list: (params: PaginationParams = {}) =>
        request<Paginated<Product>>("/v1/products", {}, params),
      get: (id: string) => request<Product>(`/v1/products/${id}`),
      create: (body: Partial<Product>) =>
        request<Product>("/v1/products", { method: "POST", body: JSON.stringify(body) }),
      update: (id: string, body: Partial<Product>) =>
        request<Product>(`/v1/products/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
      remove: (id: string) => request<void>(`/v1/products/${id}`, { method: "DELETE" }),
    },

    publishers: {
      list: (params: PaginationParams = {}) =>
        request<Paginated<Publisher>>("/v1/publishers", {}, params),
      get: (id: string) => request<Publisher>(`/v1/publishers/${id}`),
      create: (body: Partial<Publisher>) =>
        request<Publisher>("/v1/publishers", { method: "POST", body: JSON.stringify(body) }),
      update: (id: string, body: Partial<Publisher>) =>
        request<Publisher>(`/v1/publishers/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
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
      uploadReceipt: (id: string, body: UploadReceiptBody) =>
        request<Order>(`/v1/orders/${id}/receipt`, { method: "POST", body: JSON.stringify(body) }),
      verifyReceipt: (id: string, body: { action: "approve" | "reject"; reason?: string }) =>
        request<Order>(`/v1/orders/${id}/receipt/verify`, { method: "POST", body: JSON.stringify(body) }),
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
        public: () => request<ShippingMethod[]>("/v1/shipping/methods/public"),
      },
      shipments: {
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

    settlements: {
      list: (params: PaginationParams = {}) =>
        request<Paginated<Settlement>>("/v1/settlements", {}, params),
      get: (id: string) => request<Settlement>(`/v1/settlements/${id}`),
    },

    reports: {
      dashboard: () => request<DashboardStats>("/v1/reports/dashboard"),
    },

    wallet: {
      me: () => request<{ balanceToman: number; blockedToman: number; cashbackToman: number; transactions: unknown[] }>("/v1/wallet/me"),
    },

    importExport: {
      exportProducts: () => request<string>("/v1/import-export/products.csv"),
      importProducts: (csv: string) => request<{ created: number; updated: number; skipped: number }>("/v1/import-export/products.csv", { method: "POST", body: JSON.stringify({ csv }) }),
    },

    auditLogs: {
      list: (params: PaginationParams = {}) =>
        request<Paginated<AuditLogEntry>>("/v1/audit-logs", {}, params),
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
  };
}

export type ApiClient = ReturnType<typeof createClient>;