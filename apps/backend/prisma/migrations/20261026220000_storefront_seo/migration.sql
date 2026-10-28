ALTER TABLE products
  ADD COLUMN seo_title TEXT,
  ADD COLUMN seo_description TEXT,
  ADD COLUMN og_image_url TEXT,
  ADD COLUMN category_names JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN mechanism_names JSONB NOT NULL DEFAULT '[]';

-- Preserve legacy payload-only content once, before editable columns become
-- authoritative in the public catalog. Never overwrite a populated column.
UPDATE products SET
  title_en = COALESCE(title_en, payload->>'titleEn'),
  short_description_fa = COALESCE(short_description_fa, payload->>'shortDescriptionFa'),
  description_fa = COALESCE(description_fa, payload->>'descriptionFa'),
  cover_url = COALESCE(cover_url, payload->>'coverUrl', payload#>>'{images,cover}'),
  video_url = COALESCE(video_url, payload->>'videoUrl'),
  features_fa = CASE WHEN features_fa = '[]'::jsonb AND jsonb_typeof(payload->'featuresFa') = 'array' THEN payload->'featuresFa' ELSE features_fa END,
  contents_list_fa = CASE WHEN contents_list_fa = '[]'::jsonb AND jsonb_typeof(payload->'contentsListFa') = 'array' THEN payload->'contentsListFa' ELSE contents_list_fa END,
  gallery_urls = CASE WHEN gallery_urls = '[]'::jsonb AND jsonb_typeof(payload#>'{images,gallery}') = 'array' THEN payload#>'{images,gallery}' ELSE gallery_urls END
WHERE payload IS NOT NULL;

UPDATE products p SET
  category_names = COALESCE(
    (SELECT jsonb_agg(c.name_fa ORDER BY c.sort_order, c.name_fa)
     FROM product_categories pc JOIN categories c ON c.id = pc.category_id WHERE pc.product_id = p.id),
    CASE WHEN jsonb_typeof(p.payload->'categories') = 'array' THEN p.payload->'categories' ELSE '[]'::jsonb END),
  mechanism_names = CASE WHEN jsonb_typeof(p.payload->'mechanisms') = 'array' THEN p.payload->'mechanisms' ELSE '[]'::jsonb END;

CREATE TABLE product_slugs (
  slug TEXT PRIMARY KEY,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE
);
CREATE INDEX product_slugs_product_id_idx ON product_slugs(product_id);
INSERT INTO product_slugs (slug, product_id) SELECT slug, id FROM products;
