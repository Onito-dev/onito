import type { ProductSalesRow } from "@onito/shared-types";

export type PostalOrder = NonNullable<ProductSalesRow["customerOrders"]>[number];
export type Placement = "hidden" | "inline" | "tearoff";
export type LabelSettings = { games: Placement; addons: Placement; notes: Placement; quantity: boolean; orderNumber: boolean; perPage: number };
export type Sender = { name: string; phone: string; address: string; postalCode: string };
export const defaultLabelSettings: LabelSettings = { games: "tearoff", addons: "tearoff", notes: "hidden", quantity: true, orderNumber: true, perPage: 4 };
const escape = (value: string) => value.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

export function contents(order: PostalOrder, title: string) {
  return order.orderContents ?? [{ titleFa: title, quantity: order.quantity, addons: order.addons }];
}

export type PostalSort = "date" | "city" | "recipient" | "addons" | "without-addons" | "addon-type";

export function sortPostalOrders(orders: PostalOrder[], title: string, sort: PostalSort) {
  const compare = (a: string, b: string) => a.localeCompare(b, "fa");
  const extras = (order: PostalOrder) => contents(order, title).flatMap(line => line.addons);
  const addonKey = (order: PostalOrder) => JSON.stringify([...new Set(extras(order).map(a => a.titleFa.trim()))].sort(compare));
  return [...orders].sort((a, b) => {
    let result = 0;
    if (sort === "city") {
      const cityA = a.city?.trim() || "";
      const cityB = b.city?.trim() || "";
      result = Number(!cityA) - Number(!cityB) || compare(cityA, cityB) || compare(a.province || "", b.province || "");
    } else if (sort === "recipient") {
      result = compare(a.recipientName || a.customerName || "", b.recipientName || b.customerName || "");
    } else if (sort === "addons" || sort === "without-addons" || sort === "addon-type") {
      const hasA = extras(a).length > 0;
      const hasB = extras(b).length > 0;
      result = sort === "without-addons" ? Number(hasA) - Number(hasB) : Number(hasB) - Number(hasA);
      if (!result && sort === "addon-type") result = compare(addonKey(a), addonKey(b));
    }
    return result || b.createdAt.localeCompare(a.createdAt);
  });
}

export function missingRecipient(order: PostalOrder) {
  return !(order.recipientName || order.customerName)?.trim() || !(order.recipientPhone || order.customerPhone)?.trim() || !order.fullAddress?.trim() || !order.postalCode?.trim() || !order.city?.trim() || !order.province?.trim();
}

/** The preview and printed document deliberately share exactly the same markup. */
export function labelDocument(orders: PostalOrder[], title: string, sender: Sender, settings: LabelSettings, origin: string) {
  const e = (v: string | null | undefined) => escape(v?.trim() || "—");
  const count = (n: number) => settings.quantity ? ` × ${n.toLocaleString("fa-IR")}` : "";
  const cards = orders.map(order => {
    const lines = contents(order, title);
    const details = (placement: Placement) => [
      settings.games === placement ? `<div><b>بازی‌ها:</b> ${lines.map(line => `${e(line.titleFa)}${count(line.quantity)}`).join(" • ")}</div>` : "",
      settings.addons === placement ? `<div><b>افزونه‌ها:</b> ${lines.flatMap(line => line.addons.map(addon => `${e(line.titleFa)} / ${e(addon.titleFa)}${count(addon.quantity)}`)).join(" • ") || "بدون افزونه"}</div>` : "",
      settings.notes === placement && order.customerNotes ? `<div><b>یادداشت مشتری:</b> ${e(order.customerNotes)}</div>` : "",
    ].join("");
    const detachable = details("tearoff");
    const inline = details("inline");
    return `<article>
      <header><img class="brand-logo" src="${escape(origin)}/brand/onito-wordmark.png" alt="فروشگاه اونیتو" width="104" height="44">${settings.orderNumber ? `<span class="order-number">سفارش <bdi>${e(order.orderNumber)}</bdi></span>` : ""}</header>
      <section class="sender"><div class="identity"><span class="caption">فرستنده</span><b>${e(sender.name)}</b></div><div>${e(sender.address)}</div><div class="contact"><span class="phone">تلفن <bdi>${e(sender.phone)}</bdi></span><span>کد پستی <bdi>${e(sender.postalCode)}</bdi></span></div></section>
      <section class="recipient"><div class="identity"><span class="caption">گیرنده</span><h2>${e(order.recipientName || order.customerName)}</h2></div><div class="address">${e([order.province, order.city, order.fullAddress].filter(Boolean).join("، "))}</div><div class="contact"><span class="phone">تلفن <bdi>${e(order.recipientPhone?.trim() || order.customerPhone?.trim())}</bdi></span><span class="postcode">کد پستی <bdi>${e(order.postalCode)}</bdi></span></div></section>
      ${inline ? `<section class="details">${inline}</section>` : ""}
      ${detachable ? `<section class="tearoff"><div class="cut"><span>✂ محل برش · کنترل بسته‌بندی</span>${settings.orderNumber ? `<bdi>${e(order.orderNumber)}</bdi>` : ""}</div>${detachable}</section>` : ""}
      <footer><span>از خرید شما سپاسگزاریم</span><bdi>onito.ir</bdi></footer>
    </article>`;
  });
  const pages = Array.from({ length: Math.ceil(cards.length / settings.perPage) }, (_, i) => `<main class="page">${cards.slice(i * settings.perPage, (i + 1) * settings.perPage).join("")}</main>`).join("");
  const dense = settings.perPage > 4;
  const rows = Math.ceil(settings.perPage / 2);
  const maxHeight = (276 - (rows - 1) * 3) / rows;
  return `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>برچسب پستی ${e(title)}</title><style>
    @font-face {
      font-family:PostalVazirmatn;
      src:url('${escape(origin)}/brand/vazirmatn-arabic.woff2') format('woff2');
      font-weight:100 900;font-style:normal;font-display:block;
      unicode-range:U+0600-06FF,U+0750-077F,U+08A0-08FF,U+200C-200E,U+FB50-FDFF,U+FE70-FEFF;
    }
    @font-face {
      font-family:PostalVazirmatn;
      src:url('${escape(origin)}/brand/vazirmatn-latin.woff2') format('woff2');
      font-weight:100 900;font-style:normal;font-display:block;
      unicode-range:U+0000-024F,U+2000-200B,U+2010-206F;
    }
    *{box-sizing:border-box}
    body{margin:0;color:#202437;background:#eef0f5;font-family:PostalVazirmatn,Tahoma,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    @page{size:A4;margin:10mm}
    .page{width:190mm;height:276mm;margin:10mm auto;display:grid;grid-template-columns:repeat(${settings.perPage === 1 ? 1 : 2},minmax(0,1fr));grid-template-rows:repeat(${rows},max-content);align-content:start;gap:3mm;break-after:page}
    .page:last-child{break-after:auto}
    article{min-width:0;max-height:${maxHeight}mm;border:1px solid #b8b7c7;border-radius:2.5mm;background:white;padding:${dense ? 2 : 3}mm;display:flex;flex-direction:column;font-size:${dense ? 8 : 10}pt;line-height:1.5;overflow-wrap:anywhere;break-inside:avoid}
    header{display:flex;align-items:center;justify-content:space-between;gap:2mm;padding-bottom:1.2mm;border-bottom:1px solid #d9d3eb}
    .brand-logo{display:block;width:${dense ? 21 : 26}mm;height:${dense ? 7 : 10}mm;object-fit:contain;object-position:right center}
    .order-number{font-size:${dense ? 7 : 8}pt;color:#555365}
    .identity{display:flex;align-items:baseline;gap:2mm}
    .caption{font-size:${dense ? 7 : 8}pt;color:#646171;font-weight:400;flex-shrink:0}
    .sender{font-size:${dense ? 7 : 8}pt;padding:1.2mm 0;border-bottom:1px solid #e6e3ec}
    .sender .identity{gap:1.5mm}
    .recipient{padding:1.5mm 0 0}
    .recipient h2{font-size:${dense ? 10 : 12}pt;line-height:1.5;font-weight:750;margin:0;color:#33274f}
    .address{margin:1mm 0 1.5mm;font-size:${dense ? 10 : 12}pt;line-height:1.6;font-weight:550;white-space:pre-line}
    .contact{display:flex;flex-wrap:wrap;align-items:baseline;gap:.5mm 4mm;font-size:${dense ? 7 : 8}pt;color:#444154}
    .contact bdi{font-weight:500;color:#292435}
    .phone bdi{font-size:${dense ? 9 : 11}pt;font-weight:650}
    .recipient .contact{padding-top:.5mm}
    .postcode bdi{font-size:${dense ? 8 : 10}pt;letter-spacing:0}
    .details{margin-top:1.5mm;padding-top:1.5mm;border-top:1px solid #e6e3ec;font-size:${dense ? 7 : 9}pt;line-height:1.6}
    .tearoff{border-top:1px dashed #8c829e;margin:2mm -${dense ? 2 : 3}mm 0;padding:1.5mm ${dense ? 2 : 3}mm 0;font-size:${dense ? 7 : 8}pt;line-height:1.6}
    .cut{display:flex;flex-wrap:wrap;justify-content:space-between;gap:1mm;font-size:${dense ? 6 : 7}pt;color:#6b627c;margin-bottom:.5mm}
    footer{display:flex;justify-content:space-between;gap:2mm;border-top:1px solid #eeeaf3;margin-top:1.5mm;padding-top:1mm;color:#72697f;font-size:${dense ? 6 : 7}pt;line-height:1.4}
    bdi{direction:ltr;unicode-bidi:isolate}
    @media print{body{background:white}.page{margin:0}article{border-radius:2mm}}
  </style></head><body>${pages}</body></html>`;
}
