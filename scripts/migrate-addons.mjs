/**
 * One-shot, idempotent migration for Product Addons and Order Item Addons.
 * Reads directly from C:\Users\diamond\Desktop\database\onito.sql
 * Writes to local PostgreSQL database (from apps/backend/.env DATABASE_URL)
 */

import fs from "node:fs";
import readline from "node:readline";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { Client } = require("pg");
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const backendEnv = fs.readFileSync(path.join(__dirname, "../apps/backend/.env"), "utf8");
const dbUrl = process.env.DATABASE_URL || backendEnv.match(/^DATABASE_URL="?([^"\r\n]+)"?/m)?.[1];
if (!dbUrl) {
  console.error("DATABASE_URL not found!");
  process.exit(1);
}

const SQL_PATH = "C:\\Users\\diamond\\Desktop\\database\\onito.sql";
const uuid = () => crypto.randomUUID();

function cleanJson(jsonStr) {
  return jsonStr
    .replace(/\\'/g, "'")
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, '\\');
}

function parsePpomOptionPrice(raw) {
  if (!raw) return [];
  const m = raw.match(/ppom_option_price.*?s:\d+:\\?"(\[.*?\])\\?";/s);
  if (!m) return [];

  let jsonStr = cleanJson(m[1]);
  try {
    const arr = JSON.parse(jsonStr);
    const results = [];
    for (const item of arr) {
      const price = Math.round(Number(item.price || 0));
      let title = item.label || '';
      title = title.replace(/^(افزونه های بازی|نقشه های اضافه بازی|برد اصلی بازی|افزونه بازی)\s*/, '').trim();
      if (!title && item.option_id) title = item.option_id;
      if (title) {
        results.push({
          titleFa: title,
          priceToman: price,
          optionId: item.option_id || null,
          dataName: item.data_name || null
        });
      }
    }
    return results;
  } catch (err) {
    return [];
  }
}

function parsePradData(raw, itemMeta) {
  const results = [];
  for (const [k, v] of Object.entries(itemMeta)) {
    if (k.startsWith('_') || ['method_id', 'instance_id', 'cost', 'total_tax', 'taxes', 'موارد', 'seller_id', 'discount_amount', 'discount_amount_tax', 'coupon_info', 'wc_deposit_meta', 'cart_item_prad_selection'].includes(k)) continue;
    const priceMatch = v.match(/تومان<\/span>\s*([۰-۹0-9,]+)/);
    if (priceMatch) {
      const cleanNum = priceMatch[1].replace(/,/g, '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
      const price = parseInt(cleanNum, 10);
      let title = v.replace(/<.*?>/g, '').replace(/[\+\-]/g, '').trim();
      title = title.replace(/تومان\s*[۰-۹0-9,]+/, '').trim();
      if (title) {
        const parts = title.split('|').map(s => s.trim()).filter(Boolean);
        for (const p of parts) {
          results.push({
            titleFa: p,
            priceToman: Math.round(price / parts.length),
            optionId: null,
            dataName: k
          });
        }
      }
    }
  }
  return results;
}

async function main() {
  console.log("Starting Addons Migration from:", SQL_PATH);
  const pg = new Client({ connectionString: dbUrl });
  await pg.connect();

  // ── Step 1: Scan onito.sql for Definitions and Order Items ────────────────
  const fileStream = fs.createReadStream(SQL_PATH, { encoding: 'utf8' });
  const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity });

  let inTable = null;
  const orderItems = new Map();     // order_item_id -> { name, order_id }
  const itemMetaByItem = new Map(); // order_item_id -> { key: val }
  const nmPersonalized = new Map();  // id -> row string
  const postMetaPpom = new Map();    // wp_post_id -> ppom_id

  for await (const line of rl) {
    if (line.includes('INSERT INTO `wp_woocommerce_order_items`')) inTable = 'items';
    else if (line.includes('INSERT INTO `wp_woocommerce_order_itemmeta`')) inTable = 'itemmeta';
    else if (line.includes('INSERT INTO `wp_nm_personalized`')) inTable = 'nm';
    else if (line.includes('INSERT INTO `wp_postmeta`')) inTable = 'postmeta';
    else if (line.startsWith('INSERT INTO')) inTable = null;

    if (inTable === 'items') {
      const regex = /\((\d+),\s*'((?:[^'\\]|\\.)*)',\s*'line_item',\s*(\d+)\)/g;
      let m;
      while ((m = regex.exec(line)) !== null) {
        orderItems.set(m[1], { name: m[2], order_id: m[3] });
      }
    } else if (inTable === 'itemmeta') {
      const regex = /\((\d+),\s*(\d+),\s*'((?:[^'\\]|\\.)*)',\s*'((?:[^'\\]|\\.)*)'\)/g;
      let m;
      while ((m = regex.exec(line)) !== null) {
        const itemId = m[2];
        const key = m[3];
        const val = m[4];
        if (!itemMetaByItem.has(itemId)) itemMetaByItem.set(itemId, {});
        itemMetaByItem.get(itemId)[key] = val;
      }
    } else if (inTable === 'nm') {
      const regex = /\((\d+),\s*'([^']*)'/g;
      let m;
      while ((m = regex.exec(line)) !== null) {
        nmPersonalized.set(m[1], line);
      }
    } else if (inTable === 'postmeta') {
      const regex = /\((\d+),\s*(\d+),\s*'((?:[^'\\]|\\.)*)',\s*'((?:[^'\\]|\\.)*)'\)/g;
      let m;
      while ((m = regex.exec(line)) !== null) {
        if (m[3] === '_product_meta_id') {
          const matchId = m[4].match(/i:0;i:(\d+);/);
          if (matchId) {
            postMetaPpom.set(m[2], matchId[1]);
          }
        }
      }
    }
  }

  console.log(`Loaded ${orderItems.size} order items, ${itemMetaByItem.size} itemmeta records, ${nmPersonalized.size} PPOM forms.`);

  // ── Step 2: Extract & Seed Product Addons (product_addons table) ───────────
  console.log("\n--- Seeding Product Addons ---");
  const productAddonDefs = [
    // ROOT (wp-3628)
    {
      wpProductId: "3628",
      addons: [
        { titleFa: "مپ قلعه", priceToman: 400000, description: "نقشه اختیاری بازی به صورت مت مخملی ضخیم", sortOrder: 1 },
        { titleFa: "مپ لجند", priceToman: 400000, description: "نقشه اختیاری بازی به صورت مت مخملی ضخیم", sortOrder: 2 },
        { titleFa: "مپ شهر", priceToman: 400000, description: "نقشه اختیاری بازی به صورت مت مخملی ضخیم", sortOrder: 3 },
        { titleFa: "۶ نقشه اصلی (به صورت ۶ مت مخمل ضخیم)", priceToman: 0, description: "برد اصلی بازی به صورت ۶ مت مخمل ضخیم", sortOrder: 4 },
        { titleFa: "۶ نقشه اصلی (به صورت ۳ برد صحافی پشت و رو)", priceToman: 3500000, description: "برد اصلی بازی به صورت ۳ برد صحافی دوبل و لوکس", sortOrder: 5 }
      ]
    },
    // The Old King's Crown (wp-3442)
    {
      wpProductId: "3442",
      addons: [
        { titleFa: "افزونه Waking Kingdom", priceToman: 1700000, description: "اکسپنشن بیداری پادشاهی با کارت‌ها و مکانیک‌های نو", sortOrder: 1 },
        { titleFa: "حالت solo + Co-op", priceToman: 1500000, description: "ماژول بازی تک‌نفره و مشارکتی", sortOrder: 2 },
        { titleFa: "برد بازیکن دولایه (۴ عدد)", priceToman: 600000, description: "صفحه بازیکنان دو لایه اختصاصی ۴ نفره", sortOrder: 3 }
      ]
    },
    // Ra (wp-208 and wp-2901)
    {
      wpProductId: "208",
      addons: [
        { titleFa: "افزونه Traders", priceToman: 1250000, description: "افزونه تجار بازی رع", sortOrder: 1 }
      ]
    },
    {
      wpProductId: "2901",
      addons: [
        { titleFa: "افزونه Traders", priceToman: 1250000, description: "افزونه تجار بازی رع", sortOrder: 1 }
      ]
    }
  ];

  const addonMap = new Map(); // `${productId}|${titleFa}` -> addonId

  for (const def of productAddonDefs) {
    const prodRes = await pg.query(
      `SELECT id FROM products WHERE sku=$1 OR slug=$2 LIMIT 1`,
      [`wp-${def.wpProductId}`, `wp-${def.wpProductId}`]
    );
    const productId = prodRes.rows[0]?.id;
    if (!productId) {
      console.log(`Product wp-${def.wpProductId} not found in DB, skipping its addon defs.`);
      continue;
    }

    for (const add of def.addons) {
      let addonId;
      const exist = await pg.query(
        `SELECT id FROM product_addons WHERE product_id=$1 AND title_fa=$2 LIMIT 1`,
        [productId, add.titleFa]
      );
      if (exist.rows[0]) {
        addonId = exist.rows[0].id;
        await pg.query(
          `UPDATE product_addons SET price_toman=$1, description=$2, sort_order=$3, is_active=true, updated_at=NOW() WHERE id=$4`,
          [add.priceToman, add.description, add.sortOrder, addonId]
        );
      } else {
        addonId = uuid();
        await pg.query(
          `INSERT INTO product_addons (id, product_id, title_fa, description, price_toman, is_active, sort_order, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, true, $6, NOW(), NOW())`,
          [addonId, productId, add.titleFa, add.description, add.priceToman, add.sortOrder]
        );
      }
      addonMap.set(`${productId}|${add.titleFa}`, addonId);
      console.log(`  + Addon ready: [${add.titleFa}] for product ${def.wpProductId} (${add.priceToman} Toman)`);
    }
  }

  // ── Step 3: Map Order Item Addons to Database ─────────────────────────────
  console.log("\n--- Migrating Order Item Addons ---");

  // Fetch all orders from PostgreSQL with wp_order_id
  const ordersRes = await pg.query(`
    SELECT o.id as order_id, o.wp_order_id, oi.id as item_id, oi.product_id, oi.title_fa, oi.quantity, oi.unit_price_toman, oi.line_total_toman
    FROM orders o
    JOIN order_items oi ON oi.order_id = o.id
    WHERE o.wp_order_id IS NOT NULL
  `);

  const pgItemsByWpOrder = new Map();
  for (const row of ordersRes.rows) {
    const wpOrderId = String(row.wp_order_id);
    if (!pgItemsByWpOrder.has(wpOrderId)) pgItemsByWpOrder.set(wpOrderId, []);
    pgItemsByWpOrder.get(wpOrderId).push(row);
  }

  let migratedCount = 0;
  let totalAddonLinesCreated = 0;

  for (const [wpItemId, meta] of itemMetaByItem.entries()) {
    const itemInfo = orderItems.get(wpItemId);
    if (!itemInfo) continue;

    const wpOrderId = String(itemInfo.order_id);
    const pgItems = pgItemsByWpOrder.get(wpOrderId);
    if (!pgItems || pgItems.length === 0) continue;

    let addons = [];
    if (meta['_ppom_fields']) {
      addons = parsePpomOptionPrice(meta['_ppom_fields']);
    }
    if (addons.length === 0 && (meta['cart_item_prad_selection'] || meta['_prad_option_price_data'])) {
      addons = parsePradData(meta['cart_item_prad_selection'], meta);
    }

    if (addons.length === 0) continue;

    // Find the corresponding pgItem
    const pgItem = pgItems.find(it => it.title_fa === itemInfo.name) || pgItems[0];
    if (!pgItem) continue;

    const addonsTotalToman = addons.reduce((sum, a) => sum + (a.priceToman || 0), 0);
    const qty = Math.max(1, Number(pgItem.quantity || 1));
    const lineTotal = Number(pgItem.line_total_toman);

    // Compute fair unit_price_toman
    let baseUnitPrice = Math.max(0, Math.round((lineTotal - addonsTotalToman) / qty));
    if (baseUnitPrice === 0 && lineTotal > 0) {
      baseUnitPrice = Math.round(lineTotal / qty);
    }

    // 1) Clear old ordered_item_addons for idempotency
    await pg.query(`DELETE FROM ordered_item_addons WHERE order_item_id = $1`, [pgItem.item_id]);

    // 2) Insert new ordered_item_addons
    for (const addon of addons) {
      const matchKey = `${pgItem.product_id}|${addon.titleFa}`;
      const matchedAddonId = addonMap.get(matchKey) || null;

      await pg.query(
        `INSERT INTO ordered_item_addons (id, order_item_id, addon_id, title_fa, price_toman, quantity)
         VALUES ($1, $2, $3, $4, $5, 1)`,
        [uuid(), pgItem.item_id, matchedAddonId, addon.titleFa, addon.priceToman]
      );
      totalAddonLinesCreated++;
    }

    // 3) Update order_items row
    const addonsJson = JSON.stringify(addons.map(a => ({
      addonId: addonMap.get(`${pgItem.product_id}|${a.titleFa}`) || null,
      titleFa: a.titleFa,
      priceToman: a.priceToman,
      quantity: 1
    })));

    await pg.query(
      `UPDATE order_items
       SET has_addons = true,
           addons_total_toman = $1,
           unit_price_toman = $2,
           addons_json = $3::jsonb
       WHERE id = $4`,
      [addonsTotalToman, baseUnitPrice, addonsJson, pgItem.item_id]
    );

    migratedCount++;
  }

  console.log(`\n✅ Migration Complete:`);
  console.log(`   - Total Order Items Updated: ${migratedCount}`);
  console.log(`   - Total Addon Lines Created in ordered_item_addons: ${totalAddonLinesCreated}`);

  await pg.end();
}

main().catch(err => {
  console.error("Migration failed:", err);
  process.exit(1);
});
