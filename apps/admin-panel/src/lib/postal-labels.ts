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
    return `<article><header><img class="brand-logo" src="${escape(origin)}/brand/onito-wordmark.png" alt="فروشگاه اونیتو" width="104" height="44">${settings.orderNumber ? `<span>سفارش <bdi>${e(order.orderNumber)}</bdi></span>` : ""}</header><section class="sender"><div class="caption">فرستنده</div><b>${e(sender.name)}</b><div>${e(sender.address)}</div><div class="contact">تلفن: <bdi>${e(sender.phone)}</bdi> · کد پستی: <bdi>${e(sender.postalCode)}</bdi></div></section><section class="recipient"><div class="caption">گیرنده</div><h2>${e(order.recipientName || order.customerName)}</h2><div class="address">${e([order.province, order.city, order.fullAddress].filter(Boolean).join("، "))}</div><div>تلفن: <bdi>${e(order.recipientPhone || order.customerPhone)}</bdi></div><div class="postcode">کد پستی <bdi>${e(order.postalCode)}</bdi></div></section>${details("inline") ? `<section class="details">${details("inline")}</section>` : ""}<footer>از خرید شما سپاسگزاریم · onito.ir</footer>${detachable ? `<section class="tearoff"><div class="cut">✂ محل برش · برگه کنترل بسته‌بندی</div>${settings.orderNumber ? `<b>سفارش ${e(order.orderNumber)}</b>` : ""}${detachable}</section>` : ""}</article>`;
  });
  const pages = Array.from({ length: Math.ceil(cards.length / settings.perPage) }, (_, i) => `<main class="page">${cards.slice(i * settings.perPage, (i + 1) * settings.perPage).join("")}</main>`).join("");
  return `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>برچسب پستی ${e(title)}</title><style>
  @font-face{font-family:Vazir;src:url('${escape(origin)}/brand/vazirmatn-arabic.woff2')}*{box-sizing:border-box}body{margin:0;color:#172033;background:#e8edf4;font-family:Vazir,Tahoma,sans-serif} @page{size:A4;margin:10mm}.page{width:190mm;height:276mm;margin:10mm auto;display:grid;grid-template-columns:repeat(${settings.perPage === 1 ? 1 : 2},minmax(0,1fr));grid-template-rows:repeat(${Math.ceil(settings.perPage / 2)},minmax(0,1fr));gap:3mm;break-after:page}.page:last-child{break-after:auto}article{min-height:0;border:1px solid #64748b;border-radius:3mm;background:white;padding:3mm;display:flex;flex-direction:column;font-size:${settings.perPage > 6 ? 8 : settings.perPage > 4 ? 9 : 10}pt;line-height:1.65;overflow-wrap:anywhere}header{display:flex;align-items:center;justify-content:space-between;gap:2mm;border-bottom:2px solid #334155;padding-bottom:1.5mm}header strong{font-size:15pt}header small{font-size:8pt;letter-spacing:1px}header span{font-size:8pt}.caption{font-size:7pt;color:#475569}.sender{font-size:8pt;border-bottom:1px solid #cbd5e1;padding:1.5mm 0}.recipient{padding:2mm 0}.recipient h2{font-size:12pt;margin:0}.address{margin:1mm 0;font-size:12pt}.postcode{margin-top:1mm;font-weight:bold}.postcode bdi{font-size:10pt;letter-spacing:1px}.details{border-top:1px solid #cbd5e1;padding-top:1mm}footer{font-size:7pt;color:#475569;margin-top:auto;padding-top:1mm;text-align:center}.tearoff{border-top:1.5px dashed #475569;margin:2mm -3mm -3mm;padding:1.5mm 3mm 3mm;font-size:8pt}.cut{font-size:7pt;color:#475569;margin-bottom:1mm}bdi{direction:ltr;unicode-bidi:isolate}@media print{body{background:white}.page{margin:0}article{break-inside:avoid;border-radius:0}}
  ${settings.perPage > 4 ? `article{padding:2mm;font-size:8pt;line-height:1.4}header{padding-bottom:1mm}header strong{font-size:11pt}header span{font-size:7pt}.sender{font-size:7pt;padding:1mm 0}.caption{font-size:6pt}.recipient{padding:1mm 0}.recipient h2{font-size:10pt}.address{margin:.5mm 0;font-size:10pt}.postcode{margin-top:.5mm}.postcode bdi{font-size:8pt;letter-spacing:0}footer{font-size:6pt;padding-top:.5mm}.tearoff{margin:1mm -2mm -2mm;padding:1mm 2mm 2mm;font-size:7pt}.cut{font-size:6pt;margin-bottom:.5mm}` : ""}
  ${settings.perPage === 8 ? `.caption{display:none}article{line-height:1.3}header strong{font-size:10pt}.tearoff{line-height:1.3}` : ""}
  .brand-logo{display:block;width:28mm;height:11mm;object-fit:contain;object-position:right center}header{border-bottom:1px solid #c4b5fd;padding-bottom:2mm}.recipient h2{color:#292143}.postcode{border-right:2px solid #7c3aed;padding-right:2mm}article{border-color:#94a3b8}header span{color:#475569}.tearoff{background:#faf9fc}
  ${settings.perPage > 4 ? `.brand-logo{width:21mm;height:7mm}header{padding-bottom:1mm}` : ""}
  ${settings.perPage === 8 ? `.brand-logo{width:18mm;height:5mm}` : ""}
  </style></head><body>${pages}</body></html>`;
}
