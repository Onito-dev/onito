-- Existing installations must receive the same publisher stock permissions as
-- fresh seeds. Keep explicit per-publisher permission overrides unchanged.
INSERT INTO permissions (id, slug, description)
VALUES
  (gen_random_uuid(), 'inventory.read', 'مشاهده موجودی انبار'),
  (gen_random_uuid(), 'inventory.adjust', 'تغییر و ثبت موجودی')
ON CONFLICT (slug) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.slug = 'publisher'
  AND p.slug IN ('inventory.read', 'inventory.adjust')
ON CONFLICT DO NOTHING;
