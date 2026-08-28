import type {
  Order,
  UserAddress,
  CartItem,
  InstallmentScheduleItem,
  InstallmentStage,
} from '../types';

/**
 * Maps a backend order (GET /api/v1/orders/my / orders/:id) into the
 * storefront's rich `Order` shape. The backend stores orders in normalized
 * relational form (recipient fields, item lines, installments, payments)
 * while the UI renders a denormalized cart-like shape — this is the single
 * translation point so the storefront never sees raw backend rows.
 */

type JsonObject = Record<string, unknown>;

function toNumber(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return 0;
}

function toFaDate(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('fa-IR');
}

function parseAddons(raw: unknown): CartItem['selectedAddons'] {
  if (!raw) return undefined;
  let list: unknown = raw;
  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw);
    } catch {
      return undefined;
    }
  }
  if (!Array.isArray(list)) return undefined;
  return list
    .filter((a): a is JsonObject => !!a && typeof a === 'object')
    .map((a) => ({
      addonId: String(a.addonId ?? a.id ?? ''),
      titleFa: String(a.titleFa ?? a.title ?? ''),
      priceToman: toNumber(a.priceToman ?? a.price ?? 0),
    }));
}

function mapInstallmentStatus(status: string): InstallmentScheduleItem['status'] {
  switch (status) {
    case 'paid':
      return 'paid';
    case 'under_review':
      return 'under_review';
    case 'pending_review':
      return 'pending_review';
    case 'overdue':
      return 'overdue';
    case 'rejected':
      return 'rejected';
    default:
      return 'pending';
  }
}

function mapPaymentStatus(status: string): Order['paymentStatus'] {
  switch (status) {
    case 'verified_paid':
      return 'verified_paid';
    case 'receipt_uploaded':
      return 'receipt_uploaded';
    case 'under_review':
      return 'under_review';
    case 'rejected':
      return 'rejected';
    case 'partially_paid':
      return 'installments_active';
    case 'paid':
      return 'paid';
    case 'refunded':
      return 'refunded';
    default:
      return 'pending';
  }
}

function mapOrderStatus(status: string): Order['orderStatus'] {
  switch (status) {
    case 'processing':
      return 'processing';
    case 'production':
      return 'production';
    case 'shipped':
      return 'shipped';
    case 'delivered':
    case 'completed':
      return 'delivered';
    case 'cancelled':
      return 'cancelled';
    case 'refunded':
      return 'refunded';
    case 'in_review':
      return 'in_review';
    default: // 'pending_payment' and any unknown value → awaiting review
      return 'in_review';
  }
}

function mapAddress(raw?: JsonObject | null): UserAddress {
  if (!raw) {
    return {
      id: '',
      recipientName: '',
      receiverName: '',
      phone: '',
      receiverPhone: '',
      province: '',
      city: '',
      fullAddress: '',
      postalCode: '',
    };
  }
  return {
    id: String(raw.id ?? ''),
    title: raw.title ? String(raw.title) : undefined,
    recipientName: raw.recipientName ? String(raw.recipientName) : undefined,
    receiverName: raw.recipientName ? String(raw.recipientName) : undefined,
    phone: raw.phone ? String(raw.phone) : undefined,
    receiverPhone: raw.phone ? String(raw.phone) : undefined,
    province: String(raw.province ?? ''),
    city: String(raw.city ?? ''),
    fullAddress: String(raw.fullAddress ?? ''),
    postalCode: raw.postalCode ? String(raw.postalCode) : undefined,
  };
}

export function mapBackendOrder(raw: JsonObject): Order {
  const itemsRaw = Array.isArray(raw.items) ? raw.items : [];
  const installmentsRaw = Array.isArray(raw.installments) ? raw.installments : [];
  const paymentsRaw = Array.isArray(raw.payments) ? raw.payments : [];
  const latestPayment = (paymentsRaw[0] as JsonObject | undefined) ?? undefined;
  const address = mapAddress((raw.address as JsonObject | null | undefined) ?? null);

  const items: CartItem[] = itemsRaw.map((itemRaw) => {
    const item = (itemRaw ?? {}) as JsonObject;
    const product = (item.product ?? {}) as JsonObject;
    const publisher = (product.publisher ?? {}) as JsonObject;
    const campaign = (item.campaign ?? {}) as JsonObject;
    const plan = (item.installmentPlan ?? {}) as JsonObject;
    return {
      id: String(item.id ?? ''),
      gameId: String(item.productId ?? ''),
      gameTitleFa: String(item.titleFa ?? ''),
      gameTitleEn: product.titleEn ? String(product.titleEn) : String(item.titleFa ?? ''),
      titleFa: String(item.titleFa ?? ''),
      coverImage: product.coverUrl
        ? String(product.coverUrl)
        : campaign.heroBannerUrl
          ? String(campaign.heroBannerUrl)
          : '',
      campaignHero: campaign.heroBannerUrl ? String(campaign.heroBannerUrl) : undefined,
      vendorId: product.publisherId ? String(product.publisherId) : '',
      vendorName: publisher.nameFa ? String(publisher.nameFa) : '',
      isKickstarter: Boolean(item.campaignId),
      campaignId: item.campaignId ? String(item.campaignId) : undefined,
      tierId: item.campaignTierId ? String(item.campaignTierId) : undefined,
      quantity: Math.max(1, toNumber(item.quantity) || 1),
      unitPriceToman: toNumber(item.unitPriceToman),
      selectedAddons: parseAddons(item.addonsJson),
      addonsTotalPriceToman: toNumber(item.addonsTotalToman),
      selectedInstallmentPlanId: item.installmentPlanId
        ? String(item.installmentPlanId)
        : undefined,
      selectedInstallmentPlanTitle: plan.nameFa ? String(plan.nameFa) : undefined,
      selectedSleeves: [],
    };
  });

  const installments: InstallmentScheduleItem[] = installmentsRaw.map((instRaw) => {
    const inst = (instRaw ?? {}) as JsonObject;
    const payment = (inst.payment ?? {}) as JsonObject;
    const number = toNumber(inst.installmentNumber) || 1;
    return {
      id: inst.id ? String(inst.id) : undefined,
      cartItemId: inst.orderItemId ? String(inst.orderItemId) : undefined,
      installmentNumber: number,
      title: inst.dueLabelFa
        ? String(inst.dueLabelFa)
        : `قسط ${new Intl.NumberFormat('fa-IR').format(number)}`,
      amountToman: toNumber(inst.amountToman),
      status: mapInstallmentStatus(String(inst.status ?? 'pending')),
      dueDate: inst.dueAt ? new Date(String(inst.dueAt)).toISOString().slice(0, 10) : '',
      dueDateFa: inst.dueLabelFa ? String(inst.dueLabelFa) : '',
      paidDate: inst.paidAt ? toFaDate(String(inst.paidAt)) : undefined,
      receiptImageUrl: payment.receiptImageUrl
        ? String(payment.receiptImageUrl)
        : undefined,
    };
  });

  const installmentStages: InstallmentStage[] = installmentsRaw.map((instRaw) => {
    const inst = (instRaw ?? {}) as JsonObject;
    const number = toNumber(inst.installmentNumber) || 1;
    return {
      id: inst.id ? String(inst.id) : undefined,
      cartItemId: inst.orderItemId ? String(inst.orderItemId) : undefined,
      stageNumber: number,
      stageName: inst.dueLabelFa
        ? String(inst.dueLabelFa)
        : `قسط ${new Intl.NumberFormat('fa-IR').format(number)}`,
      dueDateDescription: inst.dueLabelFa ? String(inst.dueLabelFa) : '',
      amountToman: toNumber(inst.amountToman),
      status: mapInstallmentStatus(String(inst.status ?? 'pending')),
      paidDate: inst.paidAt ? toFaDate(String(inst.paidAt)) : undefined,
    };
  });

  // paymentMethod isn't stored on the order — infer it from the payment record.
  const method = latestPayment?.method ? String(latestPayment.method) : '';
  let paymentMethod: Order['paymentMethod'];
  if (method === 'wallet') paymentMethod = 'wallet';
  else if (method === 'online_gateway' || method === 'gateway') paymentMethod = 'online_gateway';
  else if (installments.length > 0) paymentMethod = 'installments';
  else paymentMethod = 'card_to_card';

  const createdAtRaw = raw.createdAt ? String(raw.createdAt) : new Date().toISOString();
  const hasCardDetails =
    paymentMethod === 'card_to_card' ||
    Boolean(latestPayment?.receiptImageUrl);

  return {
    id: String(raw.id ?? ''),
    orderNumber: String(raw.orderNumber ?? ''),
    userId: '',
    user: {
      name: raw.recipientName ? String(raw.recipientName) : '',
      phone: raw.recipientPhone ? String(raw.recipientPhone) : '',
      address,
    },
    items,
    totalItemsPriceToman: toNumber(raw.totalItemsToman),
    totalAmountToman: toNumber(raw.finalPayableToman),
    sleevesTotalPriceToman: toNumber(raw.sleevesTotalToman),
    discountAmountToman: toNumber(raw.discountToman),
    couponCode: raw.couponCode ? String(raw.couponCode) : undefined,
    shippingFeeToman: toNumber(raw.shippingFeeToman),
    finalPayableToman: toNumber(raw.finalPayableToman),
    paymentMethod,
    paymentStatus: mapPaymentStatus(String(raw.paymentStatus ?? 'pending')),
    orderStatus: mapOrderStatus(String(raw.orderStatus ?? '')),
    status: raw.paymentStatus ? String(raw.paymentStatus) : undefined,
    cardToCardDetails: hasCardDetails
      ? {
          vendorId: items[0]?.vendorId ?? '',
          vendorName: items[0]?.vendorName ?? '',
          bankName: '',
          cardNumber: '',
          shebaNumber: '',
          accountHolder: '',
          receiptImageUrl: latestPayment?.receiptImageUrl
            ? String(latestPayment.receiptImageUrl)
            : undefined,
          trackingNumber: latestPayment?.trackingCode
            ? String(latestPayment.trackingCode)
            : undefined,
          senderCardLast4: latestPayment?.senderCardLast4
            ? String(latestPayment.senderCardLast4)
            : undefined,
          depositDate: latestPayment?.createdAt
            ? toFaDate(String(latestPayment.createdAt))
            : undefined,
        }
      : undefined,
    installmentSchedule: installments.length > 0 ? installments : undefined,
    installmentStages: installmentStages.length > 0 ? installmentStages : undefined,
    createdAt: createdAtRaw,
    createdAtFa: toFaDate(createdAtRaw),
    notes: raw.customerNotes ? String(raw.customerNotes) : undefined,
    wpOrderId: raw.wpOrderId ? toNumber(raw.wpOrderId) : undefined,
  };
}

/** Map a paginated backend list response into plain storefront orders. */
export function mapBackendOrders(raw: unknown): Order[] {
  if (!raw || typeof raw !== 'object') return [];
  const obj = raw as JsonObject;
  const list = Array.isArray(obj.data)
    ? obj.data
    : (obj.data as JsonObject | undefined)?.data;
  if (!Array.isArray(list)) return [];
  return list.map((item) => mapBackendOrder((item ?? {}) as JsonObject));
}
