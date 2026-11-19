import { NextResponse } from "next/server";
import { backendFetch, authHeader } from "@/src/lib/backend-proxy";
import { mapBackendOrders, mapBackendOrder } from "@/src/lib/order-mapper";

export const dynamic = "force-dynamic";

/**
 * GET /api/orders — list orders for the authenticated customer, mapped from
 * the backend's normalized rows into the storefront's rich Order shape.
 */
export async function GET(request: Request) {
  const token = request.headers.get("authorization")?.replace("Bearer ", "");
  if (!token) {
    return NextResponse.json(
      { success: false, count: 0, data: [], message: "احراز هویت نشده" },
      { status: 401 }
    );
  }

  try {
    const result = (await backendFetch("/api/v1/orders/my?pageSize=100", {
      headers: authHeader(token),
    })) as { data?: unknown };
    // Backend wraps the list as data.data — unwrap and map to the store shape.
    const orders = mapBackendOrders(result?.data);
    return NextResponse.json({ success: true, count: orders.length, data: orders });
  } catch (err: unknown) {
    const status = (err as { status?: number }).status ?? 500;
    return NextResponse.json(
      {
        success: false,
        count: 0,
        data: [],
        message: (err as { message?: string }).message || "خطا در دریافت سفارش‌ها",
      },
      { status }
    );
  }
}

/**
 * POST /api/orders — create a new order via the backend.
 *
 * The store frontend sends a full Order object (with id, orderNumber, items
 * containing CartItem fields, etc.). We transform it into the backend's
 * expected shape: { items: [{ productId, quantity, ... }], ... }.
 * Prices/titles/discounts are NOT forwarded — the backend resolves them
 * server-side from the product/campaign-tier/coupon.
 */
export async function POST(request: Request) {
  const token = request.headers.get("authorization")?.replace("Bearer ", "");

  if (!token) {
    return NextResponse.json(
      { success: false, message: "برای ثبت سفارش ابتدا وارد شوید." },
      { status: 401 },
    );
  }

  try {
    const body = await request.json();

    // Transform store format → backend format. Prices/titles/discounts are
    // deliberately omitted — the backend prices the order itself. Every buyer
    // choice that changes the price MUST travel: the plan id (installments),
    // the add-ons (charged once per line) and the payment method (wallet
    // settles the order in full). Checkout sends `installmentPlanId`;
    // `selectedInstallmentPlanId` is the cart-item field name and is accepted
    // too so a persisted cart never silently loses its plan.
    const cookieHeader = request.headers.get('cookie') || '';
    const attributionCookie = cookieHeader.split(';').map(part => part.trim()).find(part => part.startsWith('onito_torob='))?.slice('onito_torob='.length);
    const backendBody = {
      torobAttribution: attributionCookie,
      items: (body.items || []).map((item: Record<string, unknown>) => ({
        productId: (item.gameId || item.productId) as string,
        quantity: item.quantity as number,
        editionId: item.editionId as string | undefined,
        campaignId: item.campaignId as string | undefined,
        campaignTierId: (item.tierId || item.campaignTierId) as string | undefined,
        installmentPlanId: (item.installmentPlanId ||
          item.selectedInstallmentPlanId) as string | undefined,
        // Per-game choice: the backend sums each line's method fee. The
        // order-level id below stays for older clients/panels.
        shippingMethodId: item.shippingMethodId as string | undefined,
        addons: Array.isArray(item.addons)
          ? (item.addons as { addonId?: unknown; quantity?: unknown }[])
              .filter((a) => Boolean(a?.addonId))
              .map((a) => ({
                addonId: a.addonId,
                quantity:
                  typeof a.quantity === "number" && a.quantity > 0 ? a.quantity : 1,
              }))
          : undefined,
      })),
      shippingMethodId: body.shippingMethodId,
      couponCode: body.couponCode,
      recipientName: body.user?.name || body.recipientName,
      recipientPhone: body.user?.phone || body.recipientPhone,
      addressId: body.user?.address?.id || body.addressId,
      customerNotes: body.notes || body.customerNotes,
      paymentMethod: body.paymentMethod === 'digipay' ? 'digipay' : body.paymentMethod === 'torob_pay' ? 'torob_pay' : body.paymentMethod === "wallet" ? "wallet" : "card_to_card",
      expectedPayableToman: body.expectedPayableToman,
      // Wallet paying the FIRST installment of an installment order. This
      // whitelist silently dropped the flag, so the order was created with
      // every installment pending and no wallet debit — the customer saw
      // "paid from wallet" on the way in and an unpaid order afterwards.
      walletFirstInstallment:
        body.walletFirstInstallment === true ? true : undefined,
      receiptImageUrl:
        typeof body.receiptImageUrl === "string" && body.receiptImageUrl.trim()
          ? body.receiptImageUrl.trim()
          : undefined,
    };

    const result = (await backendFetch("/api/v1/orders", {
      method: "POST",
      headers: authHeader(token),
      body: JSON.stringify(backendBody),
    })) as { success?: boolean; data?: unknown };
    // Map the created order into the store shape too, so the post-checkout
    // tracker never renders raw backend rows.
    const data = result.data ? mapBackendOrder(result.data as Record<string, unknown>) : undefined;
    return NextResponse.json({ ...result, data });
  } catch (err: unknown) {
    const status = (err as { status?: number }).status ?? 500;
    const message =
      (err as { message?: string }).message || "خطا در ثبت سفارش";
    return NextResponse.json({ success: false, message }, { status });
  }
}
