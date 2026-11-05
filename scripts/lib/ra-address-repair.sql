-- Run the ENTIRE FILE on the same online database as the successful Ra import.
-- One atomic correction. Existing different addresses/defaults are retained.
-- Only the original Ra batch's orders with no address are linked automatically.
DO $ra_addresses$
DECLARE
  v_payload jsonb := /*__RA_ADDRESSES__*/;
  v_ns text := 'onito:boardgame-manage:ra:v1:';
  v_audit_id uuid := md5(v_ns || 'address-repair:v2')::uuid;
  v_batch jsonb; v_previous jsonb; v_person jsonb; v_contract jsonb; v_address jsonb;
  v_users uuid[]; v_customers uuid[]; v_phones text[];
  v_customer uuid; v_user uuid; v_address_id uuid; v_order_id uuid; v_order_customer uuid;
  v_existing_address uuid; v_candidates uuid[];
  v_full text; v_postal text; v_key text; v_is_default boolean;
  v_created integer := 0; v_reused integer := 0; v_linked integer := 0; v_unchanged integer := 0;
  v_unavailable jsonb := '[]'::jsonb; v_conflicts jsonb := '[]'::jsonb;
BEGIN
  PERFORM set_config('search_path', 'public,pg_temp', true);
  PERFORM set_config('lock_timeout', '15s', true);
  PERFORM pg_advisory_xact_lock(447201109);
  LOCK TABLE users, customers, customer_addresses, orders, audit_logs IN SHARE ROW EXCLUSIVE MODE;
  SELECT new_value INTO v_batch FROM audit_logs WHERE id=md5(v_ns || 'batch')::uuid;
  IF NOT FOUND OR v_batch->>'fingerprint' IS DISTINCT FROM v_payload->>'importFingerprint' THEN
    RAISE EXCEPTION 'The exact successful Ra import batch was not found. No address changes made.';
  END IF;
  SELECT new_value INTO v_previous FROM audit_logs WHERE id=v_audit_id;
  IF FOUND THEN
    IF v_previous->>'fingerprint' IS DISTINCT FROM v_payload->>'fingerprint' THEN
      RAISE EXCEPTION 'A different address repair already ran. Manual review required.';
    END IF;
    RETURN;
  END IF;
  CREATE TEMP TABLE ra_address_people (source_id integer PRIMARY KEY, customer_id uuid NOT NULL,
    phone text NOT NULL, name text NOT NULL, address_id uuid) ON COMMIT DROP;

  FOR v_person IN SELECT value FROM jsonb_array_elements(v_payload->'people') LOOP
    SELECT array_agg(value) INTO v_phones FROM jsonb_array_elements_text(v_person->'phones');
    SELECT array_agg(DISTINCT u.id),array_agg(DISTINCT c.id) INTO v_users,v_customers
    FROM users u JOIN customers c ON c.user_id=u.id CROSS JOIN LATERAL (
      SELECT regexp_replace(translate(u.phone,'۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩','01234567890123456789'), '[[:space:]+().-]','','g') AS digits
    ) n WHERE n.digits ~ '^(0098|98|0)?9[0-9]{9}$' AND ('0'||right(n.digits,10))=ANY(v_phones);
    IF coalesce(cardinality(v_users),0)<>1 OR coalesce(cardinality(v_customers),0)<>1 THEN
      RAISE EXCEPTION 'Missing or ambiguous imported customer %.',v_person->>'sourceId';
    END IF;
    v_user:=v_users[1]; v_customer:=v_customers[1];
    IF v_person->>'expectedUserId' IS NOT NULL AND v_user IS DISTINCT FROM (v_person->>'expectedUserId')::uuid THEN
      RAISE EXCEPTION 'Existing identity changed for source customer %.',v_person->>'sourceId';
    END IF;
    INSERT INTO pg_temp.ra_address_people VALUES ((v_person->>'sourceId')::integer,v_customer,v_phones[1],v_person->>'name',NULL);
    v_address:=v_person->'address';
    IF v_address='null'::jsonb OR coalesce((v_person->>'skipAddress')::boolean,false) THEN CONTINUE; END IF;
    v_full:=v_address->>'fullAddress'; v_postal:=v_address->>'postalCode';
    -- Normalize only for comparison, without changing the stored street text.
    v_key:=lower(regexp_replace(translate(v_full,'۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩يىكأإآ','01234567890123456789ییکااا'),'[[:space:],،.\-_/\\|]','','g'));
    SELECT array_agg(a.id ORDER BY a.is_default DESC,a.created_at,a.id) INTO v_candidates
    FROM customer_addresses a WHERE a.customer_id=v_customer AND (
      lower(regexp_replace(
        regexp_replace(regexp_replace(regexp_replace(
          translate(a.full_address,'۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩يىكأإآ','01234567890123456789ییکااا'),
          '[0-9]{10,}','','g'),'کد[[:space:]‌]*پستی[[:space:]:：]*','','g'),
          '^[[:space:]]*(ادرس|آدرس)[[:space:]]*[:：][[:space:]]*',''),
        '[[:space:],،.\-_/\\|]','','g'))=v_key
    );
    v_address_id:=NULL;
    IF cardinality(v_candidates)>0 THEN
      -- Reuse a same-place address only when its postal code is compatible.
      SELECT a.id INTO v_address_id FROM customer_addresses a WHERE a.id=ANY(v_candidates)
        AND (nullif(a.postal_code,'') IS NULL OR v_postal IS NULL OR
          regexp_replace(translate(a.postal_code,'۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩','01234567890123456789'),'[[:space:]-]','','g')=v_postal OR
          regexp_replace(translate(a.postal_code,'۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩','01234567890123456789'),'[[:space:]-]','','g')=v_address->'postalCorrection'->>'from')
        ORDER BY a.is_default DESC,a.created_at,a.id LIMIT 1;
    END IF;
    IF v_address_id IS NULL THEN
      v_address_id:=md5(v_ns || 'address:' || v_customer::text || ':' || v_key || ':' || coalesce(v_postal,''))::uuid;
      SELECT NOT EXISTS(SELECT 1 FROM customer_addresses a WHERE a.customer_id=v_customer AND a.is_default) INTO v_is_default;
      INSERT INTO customer_addresses(id,customer_id,title,recipient_name,phone,province,city,postal_code,full_address,is_default)
      VALUES(v_address_id,v_customer,'نشانی سفارش رع',v_person->>'name',v_phones[1],
        v_address->>'province',v_address->>'city',v_postal,v_full,v_is_default);
      v_created:=v_created+1;
    ELSE
      -- Fill gaps on the compatible same-place address. Keep its existing nonempty values/default.
      UPDATE customer_addresses a SET postal_code=CASE
        WHEN regexp_replace(translate(a.postal_code,'۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩','01234567890123456789'),'[[:space:]-]','','g')=v_address->'postalCorrection'->>'from'
          THEN v_postal ELSE coalesce(nullif(a.postal_code,''),v_postal) END,
        province=coalesce(nullif(a.province,''),v_address->>'province'),
        city=coalesce(nullif(a.city,''),v_address->>'city'),
        is_default=a.is_default OR NOT EXISTS(SELECT 1 FROM customer_addresses d WHERE d.customer_id=v_customer AND d.is_default)
      WHERE a.id=v_address_id;
      v_reused:=v_reused+1;
    END IF;
    UPDATE pg_temp.ra_address_people SET address_id=v_address_id WHERE source_id=(v_person->>'sourceId')::integer;
  END LOOP;

  FOR v_contract IN SELECT value FROM jsonb_array_elements(v_payload->'contracts') LOOP
    v_order_id:=md5(v_ns || 'sale:' || (v_contract->>'sourceId'))::uuid;
    SELECT o.customer_id,o.address_id INTO v_order_customer,v_existing_address FROM orders o WHERE o.id=v_order_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Imported order missing: %.',v_contract->>'sourceId'; END IF;
    SELECT p.customer_id,p.address_id INTO v_customer,v_address_id FROM pg_temp.ra_address_people p
      WHERE p.source_id=(v_contract->>'customerSourceId')::integer;
    IF v_customer IS DISTINCT FROM v_order_customer THEN RAISE EXCEPTION 'Order identity changed: %.',v_contract->>'sourceId'; END IF;
    IF v_address_id IS NULL THEN
      -- A placeholder source record can use the one real source address on its shared account.
      SELECT array_agg(DISTINCT p.address_id) INTO v_candidates FROM pg_temp.ra_address_people p
        WHERE p.customer_id=v_customer AND p.address_id IS NOT NULL;
      IF cardinality(v_candidates)=1 THEN v_address_id:=v_candidates[1]; END IF;
    END IF;
    IF v_existing_address IS NOT NULL THEN
      v_unchanged:=v_unchanged+1;
      IF v_address_id IS NOT NULL AND v_existing_address<>v_address_id THEN
        v_conflicts:=v_conflicts||jsonb_build_array(jsonb_build_object('source_sale',v_contract->>'sourceId','reason','existing_order_address_retained'));
      END IF;
    ELSIF v_address_id IS NOT NULL THEN
      UPDATE orders SET address_id=v_address_id,updated_at=now() WHERE id=v_order_id AND address_id IS NULL;
      v_linked:=v_linked+1;
    ELSE
      v_unavailable:=v_unavailable||jsonb_build_array(jsonb_build_object('source_sale',v_contract->>'sourceId','source_customer',v_contract->>'customerSourceId','reason','no_real_source_address'));
    END IF;
  END LOOP;
  INSERT INTO audit_logs(id,action,entity_kind,new_value) VALUES(v_audit_id,'REPAIR_RA_ADDRESSES','Import',
    jsonb_build_object('fingerprint',v_payload->>'fingerprint','source_and_extraction',v_payload,
      'summary',jsonb_build_object('status','addresses_repaired','addresses_created',v_created,
        'existing_same_place_addresses_reused',v_reused,'orders_linked',v_linked,
        'existing_order_addresses_retained',v_unchanged,'orders_without_source_address',v_unavailable,
        'existing_address_conflicts',v_conflicts,'source_postal_codes',v_payload->'counts'->'postalCodes')));
END
$ra_addresses$;
SELECT jsonb_pretty(new_value->'summary') AS ra_address_repair_result
FROM public.audit_logs WHERE id=md5('onito:boardgame-manage:ra:v1:address-repair:v2')::uuid;
