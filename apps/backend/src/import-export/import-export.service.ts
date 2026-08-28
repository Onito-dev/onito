import { BadRequestException, Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { AuthUser } from "../common/decorators/current-user.decorator";

function csvCell(value: unknown): string {
  const text = value == null ? "" : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i], next = text[i + 1];
    if (ch === '"' && quoted && next === '"') { cell += '"'; i++; continue; }
    if (ch === '"') { quoted = !quoted; continue; }
    if (ch === "," && !quoted) { row.push(cell); cell = ""; continue; }
    if ((ch === "\n" || ch === "\r") && !quoted) {
      if (ch === "\r" && next === "\n") i++;
      row.push(cell); if (row.some(Boolean)) rows.push(row);
      row = []; cell = ""; continue;
    }
    cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

@Injectable()
export class ImportExportService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  async exportProducts() {
    const products = await this.prisma.product.findMany({ orderBy: { createdAt: "asc" } });
    const headers = ["id", "slug", "titleFa", "titleEn", "publisherId", "priceToman", "status", "productType", "stock"];
    const lines = [headers.join(",")];
    for (const p of products) {
      const inventory = await this.prisma.inventory.findUnique({ where: { productId: p.id }, select: { currentStock: true } });
      lines.push([p.id, p.slug, p.titleFa, p.titleEn, p.publisherId, p.priceToman, p.status, p.productType, inventory?.currentStock ?? 0].map(csvCell).join(","));
    }
    return "\uFEFF" + lines.join("\r\n") + "\r\n";
  }

  async importProducts(csv: string, actor: AuthUser, ip?: string) {
    const rows = parseCsv(csv.replace(/^\uFEFF/, ""));
    if (rows.length < 2) throw new BadRequestException("فایل CSV خالی یا نامعتبر است.");
    const headers = rows[0].map((h) => h.trim());
    const required = ["slug", "titleFa", "publisherId", "priceToman"];
    for (const key of required) if (!headers.includes(key)) throw new BadRequestException(`ستون ${key} الزامی است.`);
    const index = Object.fromEntries(headers.map((h, i) => [h, i]));
    let created = 0, updated = 0;
    for (const row of rows.slice(1)) {
      const value = (key: string) => row[index[key]]?.trim() ?? "";
      const slug = value("slug"), titleFa = value("titleFa"), publisherId = value("publisherId");
      const price = Number(value("priceToman"));
      if (!slug || !titleFa || !publisherId || !Number.isSafeInteger(price) || price < 0) continue;
      const data = { titleFa, titleEn: value("titleEn") || null, publisherId, priceToman: BigInt(price), status: value("status") || "draft", productType: value("productType") || "regular" };
      const existing = await this.prisma.product.findUnique({ where: { slug } });
      const product = existing
        ? await this.prisma.product.update({ where: { slug }, data })
        : await this.prisma.product.create({ data: { ...data, slug } });
      const stock = Number(value("stock"));
      if (Number.isInteger(stock) && stock >= 0) await this.prisma.inventory.upsert({ where: { productId: product.id }, update: { currentStock: stock }, create: { productId: product.id, currentStock: stock } });
      existing ? updated++ : created++;
    }
    await this.audit.write({ actor, ip, action: "IMPORT_PRODUCTS", entityKind: "Product", newValue: { created, updated } });
    return { created, updated, skipped: rows.length - 1 - created - updated };
  }
}
