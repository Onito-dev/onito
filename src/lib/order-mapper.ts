import type {
  Order,
  UserAddress,
  CartItem,
  InstallmentScheduleItem,
  InstallmentStage,
  Vendor,
  VendorBankInfo,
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
  return d.toLocaleDateString('fa-IR', { year: 'numeric', month: 'long', day: 'numeric' });
}

function resolveDueDateDescription(
  dueAt?: string | null,
  dueLabelFa?: string | null,
  installmentNumber?: number
): string {
  const number = installmentNumber || 1;
  const formattedDate = dueAt ? toFaDate(dueAt) : '';
  const label = dueLabelFa ? String(dueLabelFa).trim() : '';
  const isGeneric = !label || /^قسط\s*[\d۰-۹]+$/i.test(label) || label === 'پیش‌پرداخت';

  if (formattedDate) {
    if (number === 1 && !label.includes('روز')) {
      return `${formattedDate} (هنگام ثبت سفارش)`;
    }
    return formattedDate;
  }
  if (!isGeneric && label) {
    return label;
  }
  if (number === 1) {
    return 'هنگام ثبت سفارش (امروز)';
  }
  return `${(number - 1) * 30} روز پس از ثبت سفارش`;
}

/**
 * Add-ons selected on an order line.
 *
 * Two backend shapes describe the same thing: the list endpoint sends the
 * line's jsonb snapshot (`addonsJson`), while the order detail carries the
 * relational `addonLines` rows. Both are parsed here so the tracker and the
 * order detail page can show every «آیتم اضافی» the customer bought, with the
 * price (and quantity) the line was sold with.
 */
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
  const addons = list
    .filter((a): a is JsonObject => !!a && typeof a === 'object')
    .map((a) => ({
      addonId: String(a.addonId ?? a.id ?? ''),
      titleFa: String(a.titleFa ?? a.title ?? ''),
      priceToman: toNumber(a.priceToman ?? a.price ?? 0),
      quantity: Math.max(1, toNumber(a.quantity) || 1),
    }));
  return addons.length > 0 ? addons : undefined;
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
    case 'refund_pending':
      return 'refund_pending';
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

/**
 * Cashback an order earns (or has earned) across its approved payments: each
 * line's SNAPSHOTTED rate on its own goods — its line total minus its
 * proportional share of the coupon. That is exactly the base
 * `CashbackService.grant` uses; the shipping fee, an installment plan's interest
 * and its per-installment fees are never part of it.
 *
 * The items endpoint sends `cashbackPercent` and `lineTotalToman` for every
 * line, so this is the real rate the order was sold with. A legacy order (no
 * snapshot) contributes nothing — the storefront must not promise a rate the
 * order never carried.
 */
function orderCashbackToman(
  itemsRaw: JsonObject[],
  totalItemsToman: number,
  discountToman: number
): number {
  let assignedCoupon = 0;
  let total = 0;
  itemsRaw.forEach((raw, index) => {
    const lineTotal = toNumber(raw.lineTotalToman);
    const rate = raw.cashbackEnabled === false ? 0 : toNumber(raw.cashbackPercent);
    // Same proportional coupon split the API performs: last line takes the rest.
    const isLast = index === itemsRaw.length - 1;
    const couponShare =
      totalItemsToman > 0
        ? isLast
          ? discountToman - assignedCoupon
          : Math.round((lineTotal * discountToman) / totalItemsToman)
        : 0;
    assignedCoupon += couponShare;
    if (rate > 0) {
      const eligible = Math.max(0, lineTotal - Math.max(0, couponShare));
      total += Math.round((eligible * rate) / 100);
    }
  });
  return total;
}

/**
 * Toman the PRODUCT discounts on an order saved, from each line's SNAPSHOT of
 * the pre-discount unit price — `products.original_price_toman` is live and
 * editable, so reading it here would let an admin edit rewrite what every past
 * order claims to have saved.
 *
 * The percentage is only reported when every discounted line shares it: a mixed
 * cart has no single rate, and showing one would be a lie.
 */
function orderSavedToman(itemsRaw: JsonObject[]): {
  savedToman: number;
  savedPercent?: number;
} {
  let savedToman = 0;
  let percent: number | null = null;
  let mixed = false;

  for (const raw of itemsRaw) {
    const unit = toNumber(raw.unitPriceToman);
    const original = toNumber(raw.originalUnitPriceToman);
    if (original <= unit || unit <= 0) continue;
    const quantity = Math.max(1, toNumber(raw.quantity) || 1);
    savedToman += (original - unit) * quantity;
    const linePercent = Math.round(((original - unit) / original) * 100);
    if (percent === null) percent = linePercent;
    else if (percent !== linePercent) mixed = true;
  }

  return { savedToman, savedPercent: mixed ? undefined : percent ?? undefined };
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
  const shipments = Array.isArray(raw.shipments) ? raw.shipments : [];
  const installmentsRaw = Array.isArray(raw.installments) ? raw.installments : [];
  const paymentsRaw = Array.isArray(raw.payments) ? raw.payments : [];
  const latestPayment = (paymentsRaw[0] as JsonObject | undefined) ?? undefined;
  const paymentWithReceipt = paymentsRaw.find(
    (p) => p && typeof p === 'object' && Boolean((p as JsonObject).receiptImageUrl)
  ) as JsonObject | undefined;
  const receiptPayment = paymentWithReceipt ?? latestPayment;
  const address = mapAddress((raw.address as JsonObject | null | undefined) ?? null);

  const items: CartItem[] = itemsRaw.map((itemRaw) => {
    const item = (itemRaw ?? {}) as JsonObject;
    const product = (item.product ?? {}) as JsonObject;
    const publisher = (product.publisher ?? {}) as JsonObject;
    const campaign = (item.campaign ?? {}) as JsonObject;
    const plan = (item.installmentPlan ?? {}) as JsonObject;
    const shippingMethod = (item.shippingMethod ?? {}) as JsonObject;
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
      editionId: item.editionId ? String(item.editionId) : undefined,
      editionName: item.editionName ? String(item.editionName) : undefined,
      tierId: item.campaignTierId ? String(item.campaignTierId) : undefined,
      quantity: Math.max(1, toNumber(item.quantity) || 1),
      unitPriceToman: toNumber(item.unitPriceToman),
      // The detail endpoint's relational lines win; the list's jsonb snapshot is
      // the fallback so both surfaces show the same add-ons.
      selectedAddons: parseAddons(item.addonLines) ?? parseAddons(item.addonsJson),
      addonsTotalPriceToman: toNumber(item.addonsTotalToman),
      selectedInstallmentPlanId: item.installmentPlanId
        ? String(item.installmentPlanId)
        : undefined,
      selectedInstallmentPlanTitle: plan.nameFa ? String(plan.nameFa) : undefined,
      // The per-game shipping choice snapshotted on this line. Legacy lines
      // have no method id; the order-level shipment still covers them.
      shippingMethodId: item.shippingMethodId
        ? String(item.shippingMethodId)
        : undefined,
      shippingMethodName: shippingMethod.nameFa
        ? String(shippingMethod.nameFa)
        : undefined,
      // The rate this line was SOLD with (snapshotted at checkout) — the cart
      // and the order views show the toman it earns.
      cashbackPercent: item.cashbackEnabled === false ? 0 : toNumber(item.cashbackPercent),
      // The discount this line was SOLD with (also snapshotted at checkout), or
      // undefined when it carried none — never the product's current price.
      originalUnitPriceToman:
        item.originalUnitPriceToman == null
          ? undefined
          : toNumber(item.originalUnitPriceToman),
    };
  });

  const installments: InstallmentScheduleItem[] = installmentsRaw.map((instRaw) => {
    const inst = (instRaw ?? {}) as JsonObject;
    const payment = (inst.payment ?? {}) as JsonObject;
    const number = toNumber(inst.installmentNumber) || 1;
    const dueAtStr = inst.dueAt ? String(inst.dueAt) : null;
    const labelStr = inst.dueLabelFa ? String(inst.dueLabelFa) : null;
    const dueDateFa = resolveDueDateDescription(dueAtStr, labelStr, number);

    return {
      id: inst.id ? String(inst.id) : undefined,
      cartItemId: inst.orderItemId ? String(inst.orderItemId) : undefined,
      installmentNumber: number,
      title: labelStr
        ? labelStr
        : number === 1
          ? 'پیش‌پرداخت'
          : `قسط ${new Intl.NumberFormat('fa-IR').format(number)}`,
      amountToman: toNumber(inst.amountToman),
      status: mapInstallmentStatus(String(inst.status ?? 'pending')),
      dueDate: dueAtStr ? new Date(dueAtStr).toISOString().slice(0, 10) : '',
      dueDateFa,
      paidDate: inst.paidAt ? toFaDate(String(inst.paidAt)) : undefined,
      receiptImageUrl: payment.receiptImageUrl
        ? String(payment.receiptImageUrl)
        : undefined,
      trackingCode: payment.trackingCode ? String(payment.trackingCode) : undefined,
      senderCardLast4: payment.senderCardLast4
        ? String(payment.senderCardLast4)
        : undefined,
    };
  });

  const installmentStages: InstallmentStage[] = installmentsRaw.map((instRaw) => {
    const inst = (instRaw ?? {}) as JsonObject;
    const payment = (inst.payment ?? {}) as JsonObject;
    const number = toNumber(inst.installmentNumber) || 1;
    const dueAtStr = inst.dueAt ? String(inst.dueAt) : null;
    const labelStr = inst.dueLabelFa ? String(inst.dueLabelFa) : null;
    const dueDateFa = resolveDueDateDescription(dueAtStr, labelStr, number);

    return {
      id: inst.id ? String(inst.id) : undefined,
      cartItemId: inst.orderItemId ? String(inst.orderItemId) : undefined,
      stageNumber: number,
      stageName: labelStr
        ? labelStr
        : number === 1
          ? 'پیش‌پرداخت'
          : `قسط ${new Intl.NumberFormat('fa-IR').format(number)}`,
      dueDateDescription: dueDateFa,
      amountToman: toNumber(inst.amountToman),
      status: mapInstallmentStatus(String(inst.status ?? 'pending')),
      paidDate: inst.paidAt ? toFaDate(String(inst.paidAt)) : undefined,
      // The receipt this stage already carries. Without it, a list built from
      // `installmentStages` (the profile's installment modal) lost the uploaded
      // receipt and showed an empty waiting row instead of the image.
      receiptImageUrl: payment.receiptImageUrl
        ? String(payment.receiptImageUrl)
        : undefined,
      trackingCode: payment.trackingCode ? String(payment.trackingCode) : undefined,
      senderCardLast4: payment.senderCardLast4
        ? String(payment.senderCardLast4)
        : undefined,
    };
  });

  // paymentMethod isn't stored on the order — infer it from the payment record.
  const method = latestPayment?.method ? String(latestPayment.method) : '';
  let paymentMethod: Order['paymentMethod'];
  if (raw.paymentMethod === 'digipay' || method === 'digipay') paymentMethod = 'digipay';
  else if (raw.paymentMethod === 'torob_pay' || method === 'torob_pay') paymentMethod = 'torob_pay';
  else if (method === 'wallet') paymentMethod = 'wallet';
  else if (method === 'online_gateway' || method === 'gateway') paymentMethod = 'online_gateway';
  else if (installments.length > 0) paymentMethod = 'installments';
  else paymentMethod = 'card_to_card';

  const createdAtRaw = raw.createdAt ? String(raw.createdAt) : new Date().toISOString();
  const firstInstReceipt = installments.find((inst) => Boolean(inst.receiptImageUrl))?.receiptImageUrl;
  const effectiveReceiptUrl = receiptPayment?.receiptImageUrl
    ? String(receiptPayment.receiptImageUrl)
    : firstInstReceipt;

  const hasCardDetails =
    paymentMethod === 'card_to_card' ||
    Boolean(effectiveReceiptUrl);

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
    shipments: shipments.filter((s) => s && typeof s === 'object').map((s: JsonObject) => {
      const method = (s.method ?? {}) as JsonObject;
      return {
        id: String(s.id ?? ''), orderId: String(s.orderId ?? raw.id ?? ''),
        methodId: s.methodId ? String(s.methodId) : undefined,
        carrier: s.carrier ? String(s.carrier) : method.carrier ? String(method.carrier) : undefined,
        trackingNumber: s.trackingNumber ? String(s.trackingNumber) : undefined,
        trackingUrl: s.trackingUrl ? String(s.trackingUrl) : undefined,
        status: String(s.status ?? 'pending') as NonNullable<Order['shipments']>[number]['status'],
        shippedAt: s.shippedAt ? String(s.shippedAt) : undefined,
        deliveredAt: s.deliveredAt ? String(s.deliveredAt) : undefined,
        createdAt: String(s.createdAt ?? raw.createdAt ?? ''),
        method: method.nameFa ? { nameFa: String(method.nameFa), carrier: method.carrier ? String(method.carrier) : undefined } : undefined,
      };
    }),
    totalItemsPriceToman: toNumber(raw.totalItemsToman),
    totalAmountToman: toNumber(raw.finalPayableToman),
    discountAmountToman: toNumber(raw.discountToman),
    couponCode: raw.couponCode ? String(raw.couponCode) : undefined,
    shippingFeeToman: toNumber(raw.shippingFeeToman),
    finalPayableToman: toNumber(raw.finalPayableToman),
    cashbackEarnedToman: orderCashbackToman(
      itemsRaw as JsonObject[],
      toNumber(raw.totalItemsToman),
      toNumber(raw.discountToman)
    ),
    ...(() => {
      const { savedToman, savedPercent } = orderSavedToman(itemsRaw as JsonObject[]);
      return savedToman > 0 ? { savedToman, savedPercent } : {};
    })(),
    paymentMethod,
    gatewayFeeToman: toNumber(raw.gatewayFeeToman),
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
          receiptImageUrl: effectiveReceiptUrl,
          trackingNumber: receiptPayment?.trackingCode
            ? String(receiptPayment.trackingCode)
            : undefined,
          senderCardLast4: receiptPayment?.senderCardLast4
            ? String(receiptPayment.senderCardLast4)
            : undefined,
          depositDate: receiptPayment?.createdAt
            ? toFaDate(String(receiptPayment.createdAt))
            : undefined,
        }
      : undefined,
    bankReceipt: effectiveReceiptUrl
      ? {
          receiptImageUrl: effectiveReceiptUrl,
          trackingCode: receiptPayment?.trackingCode
            ? String(receiptPayment.trackingCode)
            : undefined,
        }
      : undefined,
    installmentSchedule: installments.length > 0 ? installments : undefined,
    installmentStages: installmentStages.length > 0 ? installmentStages : undefined,
    createdAt: createdAtRaw,
    createdAtFa: toFaDate(createdAtRaw),
    notes: raw.customerNotes ? String(raw.customerNotes) : undefined,
  };
}

/**
 * Resolve the publisher's bank card for an order.
 *
 * The backend order rows carry NO banking data, and this mapper stores an EMPTY
 * card in `cardToCardDetails` (it only captures receipt metadata). Every surface
 * that shows the publisher's card — the installment payment box, the order
 * tracker's «کارت مقصد» — must therefore resolve the real card from the vendor
 * catalog: by the line's publisher id first, then its name, and only then fall
 * back to whatever the order's own card-to-card snapshot holds.
 */
export function resolveOrderVendor(
  order: Pick<Order, 'items' | 'cardToCardDetails'>,
  vendors?: Vendor[]
): { nameFa: string; bankCardInfo: VendorBankInfo } {
  const firstItem = order.items?.[0];
  const record = vendors?.find(
    (v) =>
      (firstItem?.vendorId && v.id === firstItem.vendorId) ||
      (firstItem?.vendorName && v.nameFa === firstItem.vendorName)
  );
  const details = order.cardToCardDetails;
  return {
    nameFa:
      record?.nameFa || details?.vendorName || firstItem?.vendorName || 'فروشگاه',
    bankCardInfo: {
      bankName: record?.bankCardInfo.bankName || details?.bankName || 'بانک',
      cardNumber: record?.bankCardInfo.cardNumber || details?.cardNumber || '',
      shebaNumber: record?.bankCardInfo.shebaNumber || details?.shebaNumber || '',
      accountHolderName:
        record?.bankCardInfo.accountHolderName ||
        details?.accountHolder ||
        firstItem?.vendorName ||
        'فروشگاه',
    },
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
