-- Onito Ra migration. Run THIS ENTIRE FILE on the online Onito PostgreSQL database.
-- The DO statement is one atomic transaction. An exception undoes all its writes.
-- Retry safe: a matching completed batch is read without applying it again.
-- No stock movements, wallet credits, cashback, SMS or shipment records are created.
-- Unknown payment dates remain NULL. Actual historical amounts remain in the audit.
-- Original orphaned addon rows are archived in the audit, not assigned to a guessed customer.
DO $ra_import$
DECLARE
  v_payload jsonb := /*__RA_PAYLOAD__*/;
  ns text := 'onito:boardgame-manage:ra:v1:';
  batch_id uuid := md5(ns || 'batch')::uuid;
  batch_record jsonb;
  person jsonb; contract jsonb; sale jsonb; stage jsonb; extra jsonb; catalog_extra jsonb;
  matched_ids uuid[]; person_phones text[];
  user_id_value uuid; customer_id_value uuid; product_id_value uuid;
  role_id_value uuid; addon_id_value uuid; order_id_value uuid; item_id_value uuid;
  plan_id_value uuid; payment_id_value uuid; installment_id_value uuid;
  existing_ids uuid[];
  created_at_value timestamptz; due_at_value timestamptz; paid_at_value timestamptz;
  actual_paid bigint; scheduled_paid bigint; outstanding bigint; merchandise bigint;
  status_value text; order_status_value text; plan_description text;
  has_unpaid boolean; cancelled boolean;
  prepayment bigint; stage_number integer; source_customer integer;
  n_accounts integer := 0; n_customers integer := 0; n_orders integer := 0;
  n_addons integer := 0; n_installments integer := 0; n_payments integer := 0;
  n_unknown_paid_dates integer := 0;
  summary jsonb;
BEGIN
  PERFORM set_config('search_path', 'public,pg_temp', true);
  PERFORM set_config('lock_timeout', '15s', true);
  PERFORM set_config('statement_timeout', '120s', true);
  PERFORM pg_advisory_xact_lock(447201109);
  -- Prevent registrations or concurrent operator edits while identities are resolved.
  LOCK TABLE users, customers, roles, user_roles, products, product_addons, orders,
    order_items, ordered_item_addons, payment_plans, payments, payment_installments,
    audit_logs, order_events IN SHARE ROW EXCLUSIVE MODE;

  SELECT new_value INTO batch_record FROM audit_logs WHERE id = batch_id;
  IF FOUND THEN
    IF batch_record->>'fingerprint' IS DISTINCT FROM v_payload->>'fingerprint' THEN
      RAISE EXCEPTION 'A different Ra import batch already exists. Do not overwrite it.';
    END IF;
    IF (SELECT count(*) FROM orders WHERE id IN (
      SELECT md5(ns || 'sale:' || (c->'sale'->>'id'))::uuid FROM jsonb_array_elements(v_payload->'contracts') c
    )) <> (v_payload->'counts'->>'orders')::integer THEN
      RAISE EXCEPTION 'Previously imported orders are missing. Manual review is required.';
    END IF;
    RETURN;
  END IF;

  product_id_value := (v_payload->'product'->>'id')::uuid;
  IF NOT EXISTS (SELECT 1 FROM products WHERE id = product_id_value AND slug = 'ra'
      AND status = 'active' AND publisher_id = (v_payload->'product'->>'publisher_id')::uuid) THEN
    RAISE EXCEPTION 'The expected active Bamboo Ra product was not found. No data imported.';
  END IF;
  SELECT id INTO STRICT role_id_value FROM roles WHERE slug = 'customer';

  CREATE TEMP TABLE ra_manage_people (
    source_id integer PRIMARY KEY, user_id uuid NOT NULL, customer_id uuid NOT NULL,
    primary_phone text NOT NULL
  ) ON COMMIT DROP;
  CREATE TEMP TABLE ra_manage_aliases (phone text PRIMARY KEY, user_id uuid NOT NULL) ON COMMIT DROP;
  CREATE TEMP TABLE ra_manage_addons (source_id integer PRIMARY KEY, addon_id uuid NOT NULL) ON COMMIT DROP;
  CREATE TEMP TABLE ra_manage_orders (id uuid PRIMARY KEY, customer_id uuid NOT NULL,
    received bigint NOT NULL, outstanding bigint NOT NULL, cancelled boolean NOT NULL,
    created_at timestamptz NOT NULL) ON COMMIT DROP;

  FOR person IN SELECT value FROM jsonb_array_elements(v_payload->'customers') LOOP
    source_customer := (person->>'id')::integer;
    SELECT array_agg(value) INTO person_phones FROM jsonb_array_elements_text(person->'phones');
    IF coalesce(cardinality(person_phones), 0) = 0 THEN RAISE EXCEPTION 'Missing mobile: %', source_customer; END IF;
    SELECT array_agg(DISTINCT q.id) INTO matched_ids FROM (
      SELECT u.id FROM users u CROSS JOIN LATERAL (
        SELECT regexp_replace(translate(u.phone, '۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩', '01234567890123456789'), '[[:space:]+().-]', '', 'g') AS digits
      ) normalized WHERE normalized.digits ~ '^(0098|98|0)?9[0-9]{9}$'
        AND ('0' || right(normalized.digits, 10)) = ANY(person_phones)
      UNION SELECT a.user_id FROM pg_temp.ra_manage_aliases a WHERE a.phone = ANY(person_phones)
    ) q;
    IF coalesce(cardinality(matched_ids), 0) > 1 THEN RAISE EXCEPTION 'Multiple accounts match source customer %. Resolve manually.', source_customer; END IF;
    user_id_value := matched_ids[1];
    IF person->>'expectedUserId' IS NOT NULL AND user_id_value IS DISTINCT FROM (person->>'expectedUserId')::uuid THEN
      RAISE EXCEPTION 'Existing account changed or disappeared for source customer %.', source_customer;
    END IF;
    IF user_id_value IS NULL THEN
      IF (person->>'requireExisting')::boolean THEN RAISE EXCEPTION 'Required existing account not found for % with corrected mobile.', source_customer; END IF;
      user_id_value := md5(ns || 'user:' || person_phones[1])::uuid;
      INSERT INTO users (id, phone, display_name, full_name, status, created_at, updated_at)
      VALUES (user_id_value, person_phones[1], person->>'name', person->>'name', 'active', now(), now());
      INSERT INTO user_roles (user_id, role_id) VALUES (user_id_value, role_id_value);
      n_accounts := n_accounts + 1;
    ELSIF NOT EXISTS (SELECT 1 FROM users WHERE id = user_id_value AND status = 'active') THEN
      RAISE EXCEPTION 'Inactive existing account for source customer %.', source_customer;
    END IF;
    INSERT INTO pg_temp.ra_manage_aliases SELECT unnest(person_phones), user_id_value
      ON CONFLICT (phone) DO NOTHING;
    SELECT id INTO customer_id_value FROM customers WHERE user_id = user_id_value;
    IF NOT FOUND THEN
      customer_id_value := md5(ns || 'customer:' || user_id_value::text)::uuid;
      INSERT INTO customers (id, user_id, internal_notes, created_at, updated_at)
      VALUES (customer_id_value, user_id_value,
        'انتقال از manage؛ نشانی مبدأ: ' || coalesce(person->>'address', '') || E'\n' || coalesce(person->>'notes', ''), now(), now());
      n_customers := n_customers + 1;
    END IF;
    INSERT INTO pg_temp.ra_manage_people VALUES (source_customer, user_id_value, customer_id_value, person_phones[1]);
  END LOOP;

  FOR catalog_extra IN SELECT value FROM jsonb_array_elements(v_payload->'accessories') LOOP
    SELECT array_agg(id) INTO existing_ids FROM product_addons
      WHERE product_id = product_id_value AND title_fa = catalog_extra->>'name';
    IF coalesce(cardinality(existing_ids), 0) > 1 THEN RAISE EXCEPTION 'Ambiguous catalog addon %.', catalog_extra->>'id'; END IF;
    addon_id_value := existing_ids[1];
    IF addon_id_value IS NULL THEN
      addon_id_value := md5(ns || 'addon:' || (catalog_extra->>'id'))::uuid;
      INSERT INTO product_addons (id, product_id, title_fa, description, price_toman, is_active, sort_order, created_at, updated_at)
      VALUES (addon_id_value, product_id_value, catalog_extra->>'name', catalog_extra->>'description',
        (catalog_extra->>'additional_price')::bigint, false, (catalog_extra->>'id')::integer, now(), now());
    END IF;
    INSERT INTO pg_temp.ra_manage_addons VALUES ((catalog_extra->>'id')::integer, addon_id_value);
  END LOOP;

  FOR contract IN SELECT value FROM jsonb_array_elements(v_payload->'contracts') LOOP
    sale := contract->'sale';
    order_id_value := md5(ns || 'sale:' || (sale->>'id'))::uuid;
    item_id_value := md5(ns || 'item:' || (sale->>'id'))::uuid;
    plan_id_value := md5(ns || 'plan:' || (sale->>'id'))::uuid;
    IF EXISTS (SELECT 1 FROM orders WHERE id = order_id_value OR order_number = 'RA-MANAGE-' || (sale->>'id')) THEN
      RAISE EXCEPTION 'An order conflicts with source sale %. No partial overwrite permitted.', sale->>'id';
    END IF;
    SELECT customer_id INTO STRICT customer_id_value FROM pg_temp.ra_manage_people WHERE source_id = (sale->>'customer_id')::integer;
    cancelled := sale->>'status' = 'cancelled';
    created_at_value := ((sale->>'created_at')::timestamp AT TIME ZONE 'Asia/Tehran');
    prepayment := (sale->>'prepayment')::bigint;
    SELECT prepayment + coalesce(sum(coalesce((value->>'paid_amount')::bigint, (value->>'amount')::bigint)) FILTER (WHERE value->>'status' = 'paid'), 0),
      prepayment + coalesce(sum((value->>'amount')::bigint) FILTER (WHERE value->>'status' = 'paid'), 0),
      coalesce(sum((value->>'amount')::bigint) FILTER (WHERE value->>'status' IN ('unpaid', 'overdue')), 0),
      coalesce(bool_or(value->>'status' IN ('unpaid', 'overdue')), false)
    INTO actual_paid, scheduled_paid, outstanding, has_unpaid FROM jsonb_array_elements(contract->'installments');
    status_value := CASE WHEN cancelled THEN 'cancelled' WHEN NOT has_unpaid THEN 'paid'
      WHEN actual_paid > 0 THEN 'partially_paid' ELSE 'pending' END;
    order_status_value := CASE WHEN cancelled THEN 'cancelled' ELSE 'processing' END;
    SELECT (sale->>'base_game_price')::bigint + coalesce(sum((value->>'price_at_sale')::bigint), 0)
      INTO merchandise FROM jsonb_array_elements(contract->'addons');
    plan_description := 'برنامه تاریخی منتقل‌شده؛ مبالغ و سررسیدهای ثبت‌شده ملاک هستند. ' ||
      'فاصله اقساط: ' || (sale->>'interval_days') || ' روز؛ سود: ' || (sale->>'interest_type') ||
      ' ' || (sale->>'interest_value') || '؛ مجموع سود: ' || (sale->>'total_interest') ||
      ' تومان؛ دیرکرد: ' || coalesce(sale->>'late_interest_amount', '0') ||
      ' تومان؛ روش افزونه: ' || (sale->>'accessory_payment_mode');
    INSERT INTO payment_plans (id, slug, name_fa, installment_count, description_fa, is_active)
    VALUES (plan_id_value, 'ra-manage-sale-' || (sale->>'id'), 'اقساط رع — قرارداد ' || (sale->>'id'),
      jsonb_array_length(contract->'installments') + CASE WHEN prepayment > 0 THEN 1 ELSE 0 END, plan_description, false);
    INSERT INTO orders (id, order_number, customer_id, total_items_toman, final_payable_toman,
      payment_status, order_status, recipient_name, recipient_phone, internal_notes, created_at, updated_at)
    SELECT order_id_value, 'RA-MANAGE-' || (sale->>'id'), customer_id_value, merchandise,
      (contract->>'payable')::bigint, status_value, order_status_value,
      p->>'name', m.primary_phone,
      'انتقال manage؛ قرارداد ' || (sale->>'id') || E'\n' || plan_description ||
      E'\nنشانی مبدأ: ' || coalesce(p->>'address', '') || E'\nیادداشت مبدأ: ' || coalesce(sale->>'notes', '') ||
      CASE WHEN sale ? 'migration_settlement' THEN E'\nتسویه کامل به تأیید مالک؛ اختلاف تاریخی مبالغ در سوابق حفظ شده است.' ELSE '' END,
      created_at_value, now()
    FROM jsonb_array_elements(v_payload->'customers') p JOIN pg_temp.ra_manage_people m ON m.source_id = (p->>'id')::integer
    WHERE m.source_id = (sale->>'customer_id')::integer;
    INSERT INTO order_items (id, order_id, product_id, title_fa, unit_price_toman, quantity,
      addons_total_toman, line_total_toman, installment_plan_id, has_addons, cashback_percent)
    VALUES (item_id_value, order_id_value, product_id_value, v_payload->'product'->>'title_fa',
      (sale->>'base_game_price')::bigint, 1, merchandise - (sale->>'base_game_price')::bigint,
      merchandise, plan_id_value, jsonb_array_length(contract->'addons') > 0, 0);

    FOR extra IN SELECT value FROM jsonb_array_elements(contract->'addons') LOOP
      SELECT addon_id INTO STRICT addon_id_value FROM pg_temp.ra_manage_addons WHERE source_id = (extra->>'accessory_id')::integer;
      INSERT INTO ordered_item_addons (id, order_item_id, addon_id, title_fa, price_toman, quantity)
      SELECT md5(ns || 'sold-addon:' || (extra->>'id'))::uuid, item_id_value, addon_id_value, title_fa, (extra->>'price_at_sale')::bigint, 1
      FROM product_addons WHERE id = addon_id_value;
      n_addons := n_addons + 1;
    END LOOP;

    IF prepayment > 0 THEN
      -- Source has no distinct payment timestamp for the advance: keep paid_at/payment_id NULL.
      INSERT INTO payment_installments (id, payment_plan_id, order_id, order_item_id, installment_number,
        amount_toman, due_at, due_label_fa, status)
      VALUES (md5(ns || 'advance:' || (sale->>'id'))::uuid, plan_id_value, order_id_value, item_id_value, 1,
        prepayment, created_at_value, 'پیش‌پرداخت — تاریخ پرداخت تاریخی نامشخص', CASE WHEN cancelled THEN 'cancelled' ELSE 'paid' END);
      n_installments := n_installments + 1;
      n_unknown_paid_dates := n_unknown_paid_dates + CASE WHEN cancelled THEN 0 ELSE 1 END;
    END IF;
    FOR stage IN SELECT value FROM jsonb_array_elements(contract->'installments') LOOP
      stage_number := (stage->>'installment_number')::integer + CASE WHEN prepayment > 0 THEN 1 ELSE 0 END;
      installment_id_value := md5(ns || 'installment:' || (stage->>'id'))::uuid;
      due_at_value := ((stage->>'due_date')::timestamp AT TIME ZONE 'Asia/Tehran');
      paid_at_value := ((stage->>'paid_date')::timestamp AT TIME ZONE 'Asia/Tehran');
      payment_id_value := NULL;
      IF stage->>'status' = 'paid' AND paid_at_value IS NOT NULL THEN
        payment_id_value := md5(ns || 'payment:' || (stage->>'id'))::uuid;
        INSERT INTO payments (id, order_id, customer_id, amount_toman, method, status, reference_id, created_at, updated_at)
        VALUES (payment_id_value, order_id_value, customer_id_value,
          coalesce((stage->>'paid_amount')::bigint, (stage->>'amount')::bigint), 'manual', 'succeeded',
          'ra-manage:installment:' || (stage->>'id'), paid_at_value, now());
        n_payments := n_payments + 1;
      ELSIF stage->>'status' = 'paid' AND NOT cancelled THEN
        n_unknown_paid_dates := n_unknown_paid_dates + 1;
      END IF;
      INSERT INTO payment_installments (id, payment_plan_id, order_id, order_item_id, installment_number,
        amount_toman, due_at, due_label_fa, status, paid_at, payment_id)
      VALUES (installment_id_value, plan_id_value, order_id_value, item_id_value, stage_number,
        (stage->>'amount')::bigint, due_at_value,
        'قسط ' || (stage->>'installment_number') || ' مبدأ' || CASE WHEN stage ? 'migration_confirmation' THEN ' — پرداخت تأییدشده توسط مالک؛ تاریخ نامشخص' ELSE '' END,
        CASE WHEN cancelled THEN 'cancelled' WHEN stage->>'status' = 'unpaid' THEN 'pending' ELSE stage->>'status' END,
        paid_at_value, payment_id_value);
      n_installments := n_installments + 1;
    END LOOP;
    INSERT INTO audit_logs (id, action, entity_kind, entity_id, new_value)
    VALUES (md5(ns || 'audit:' || (sale->>'id'))::uuid, 'IMPORT_RA_MANAGE', 'Order', order_id_value,
      jsonb_build_object('source', ns, 'fingerprint', contract->>'fingerprint', 'contract', contract,
        'notes', 'Unknown payment dates remain null; original source and corrections are in the batch audit; no inventory movement'));
    INSERT INTO order_events (id, order_id, to_status, note)
    VALUES (md5(ns || 'event:' || (sale->>'id'))::uuid, order_id_value, order_status_value,
      'انتقال قرارداد manage ' || (sale->>'id') || '؛ وضعیت پرداخت ' || status_value || '؛ بدون تغییر موجودی');
    INSERT INTO pg_temp.ra_manage_orders VALUES (order_id_value, customer_id_value, actual_paid, outstanding, cancelled, created_at_value);
    n_orders := n_orders + 1;
  END LOOP;

  -- Add only this batch's figures. Preserve the existing customer's aggregates/history.
  -- Outstanding follows unpaid source installments; an overpaid receipt is not silently reassigned.
  UPDATE customers c SET
    total_orders = c.total_orders + a.orders,
    total_spent_toman = c.total_spent_toman + a.received,
    outstanding_toman = c.outstanding_toman + a.outstanding,
    first_order_at = least(c.first_order_at, a.first_at),
    last_order_at = greatest(c.last_order_at, a.last_at), updated_at = now()
  FROM (SELECT m.customer_id, count(*)::integer AS orders, sum(m.received) AS received,
      sum(m.outstanding) AS outstanding, min(m.created_at) AS first_at, max(m.created_at) AS last_at
    FROM pg_temp.ra_manage_orders m WHERE NOT m.cancelled GROUP BY m.customer_id) a
  WHERE c.id = a.customer_id;

  IF n_orders <> (v_payload->'counts'->>'orders')::integer OR n_addons <> (v_payload->'counts'->>'addons')::integer
     OR n_installments <> (v_payload->'counts'->>'installments')::integer THEN
    RAISE EXCEPTION 'Final import counts differ from the prepared source. Everything rolled back.';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_temp.ra_manage_orders m JOIN orders o ON o.id = m.id
    WHERE o.final_payable_toman <> (SELECT coalesce(sum(amount_toman), 0) FROM payment_installments WHERE order_id = o.id)) THEN
    RAISE EXCEPTION 'Order payable does not match its schedule. Everything rolled back.';
  END IF;
  summary := jsonb_build_object('status', 'import_present', 'product_id', product_id_value,
    'source_customer_records', jsonb_array_length(v_payload->'customers'),
    'distinct_accounts_used', (SELECT count(DISTINCT user_id) FROM pg_temp.ra_manage_people),
    'new_accounts_on_first_run', n_accounts, 'new_customer_profiles_on_first_run', n_customers,
    'orders_on_first_run', n_orders, 'addons_on_first_run', n_addons,
    'installments_including_advances', n_installments, 'historical_payment_records', n_payments,
    'paid_stages_with_unknown_payment_date', n_unknown_paid_dates,
    'orphan_addons_preserved_in_audit', jsonb_array_length(v_payload->'orphanAccessories'));
  INSERT INTO audit_logs (id, action, entity_kind, new_value)
  VALUES (batch_id, 'IMPORT_RA_MANAGE_BATCH', 'Import', jsonb_build_object(
    'fingerprint', v_payload->>'fingerprint', 'summary', summary, 'source_and_decisions', v_payload));
END
$ra_import$;

-- Copy this final result after execution. Re-running the same file does not duplicate data.
SELECT jsonb_pretty(new_value->'summary') AS ra_import_result
FROM public.audit_logs WHERE id = md5('onito:boardgame-manage:ra:v1:batch')::uuid;
