ALTER TABLE loyalty_programs
    ADD COLUMN stamps_per_tap integer NOT NULL DEFAULT 1 CHECK(stamps_per_tap BETWEEN 1 AND required_stamps),
    ADD COLUMN min_stamp_minutes integer NOT NULL DEFAULT 60 CHECK(min_stamp_minutes BETWEEN 0 AND 1440);

-- Un mismo navegador puede guardar una tarjeta distinta de cada establecimiento.
CREATE TABLE customer_device_cards (
    device_hash char(64) NOT NULL CHECK(device_hash ~ '^[0-9a-f]{64}$'),
    business_id uuid NOT NULL,
    card_id uuid NOT NULL,
    expires_at timestamptz NOT NULL DEFAULT now()+interval '180 days',
    PRIMARY KEY(device_hash,business_id),
    FOREIGN KEY(business_id,card_id) REFERENCES loyalty_cards(business_id,id)
);
CREATE INDEX customer_device_expiry ON customer_device_cards(expires_at);

CREATE TABLE nfc_tags (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid NOT NULL REFERENCES businesses(id),
    kind text NOT NULL CHECK(kind IN ('stamp','redeem')),
    mode text NOT NULL CHECK(mode IN ('demo','ntag424')),
    uid_hex text UNIQUE CHECK(uid_hex ~ '^[a-f0-9]{14}$'),
    last_counter integer NOT NULL DEFAULT -1 CHECK(last_counter BETWEEN -1 AND 16777215),
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(business_id,id),
    CHECK((mode='ntag424')=(uid_hex IS NOT NULL))
);
CREATE UNIQUE INDEX one_active_tag_kind_mode ON nfc_tags(business_id,kind,mode) WHERE is_active;

CREATE TABLE nfc_demo_reads (
    token_hash char(64) PRIMARY KEY CHECK(token_hash ~ '^[0-9a-f]{64}$'),
    tag_id uuid NOT NULL REFERENCES nfc_tags(id),
    expires_at timestamptz NOT NULL,
    consumed_at timestamptz
);
CREATE INDEX nfc_demo_expiry ON nfc_demo_reads(expires_at);
ALTER TABLE stamp_transactions ADD COLUMN nfc_tag_id uuid,
    ADD FOREIGN KEY(business_id,nfc_tag_id) REFERENCES nfc_tags(business_id,id);
-- El nombre automático del CHECK en 001 se resuelve por su definición para preservar otras restricciones.
DO $$
DECLARE rule_name text; found_count integer;
BEGIN
  SELECT count(*),min(conname) INTO found_count,rule_name
    FROM pg_constraint
    WHERE conrelid='stamp_transactions'::regclass AND contype='c'
      AND pg_get_constraintdef(oid) LIKE '%actor_user_id IS NOT NULL%';
  IF found_count<>1 THEN RAISE EXCEPTION 'No se encontró la restricción original de actor'; END IF;
  EXECUTE format('ALTER TABLE stamp_transactions DROP CONSTRAINT %I',rule_name);
END $$;
ALTER TABLE stamp_transactions ADD CONSTRAINT stamp_actor_or_tag CHECK(type='expire' OR actor_user_id IS NOT NULL OR nfc_tag_id IS NOT NULL);
ALTER TABLE stamp_transactions ADD CONSTRAINT stamp_one_source CHECK(actor_user_id IS NULL OR nfc_tag_id IS NULL);

-- Fuente autenticada por el servidor; esta función nunca se expone directamente al navegador.
-- La fila de etiqueta y la tarjeta quedan bloqueadas, y contador, saldo y ledger son atómicos.
CREATE FUNCTION apply_nfc_tap(p_tag uuid,p_device char(64),p_counter integer,p_demo_hash char(64))
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  tag nfc_tags%ROWTYPE;
  card loyalty_cards%ROWTYPE;
  program loyalty_programs%ROWTYPE;
  v_now timestamptz:=now();
  v_amount integer;
  v_expired boolean:=false;
  v_event uuid;
  v_allowed boolean;
  v_result text;
BEGIN
  SELECT * INTO tag FROM nfc_tags WHERE id=p_tag AND is_active FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','unavailable'); END IF;
  IF tag.mode='ntag424' AND (p_counter IS NULL OR p_counter<=tag.last_counter OR p_counter>16777215 OR p_demo_hash IS NOT NULL) THEN
    RETURN jsonb_build_object('status','replayed');
  END IF;
  IF tag.mode='demo' AND (p_counter IS NOT NULL OR p_demo_hash IS NULL OR NOT EXISTS(
    SELECT 1 FROM nfc_demo_reads WHERE token_hash=p_demo_hash AND tag_id=tag.id AND expires_at>v_now AND consumed_at IS NULL
  )) THEN RETURN jsonb_build_object('status','replayed'); END IF;
  PERFORM 1 FROM businesses WHERE id=tag.business_id AND status='active' FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','unavailable'); END IF;
  SELECT EXISTS(SELECT 1 FROM subscriptions WHERE business_id=tag.business_id AND status IN ('trial','active')
    AND starts_at<=v_now AND ends_at>v_now) INTO v_allowed;
  IF NOT v_allowed THEN RETURN jsonb_build_object('status','unavailable'); END IF;
  SELECT c.* INTO card FROM loyalty_cards c JOIN customer_device_cards d ON d.card_id=c.id AND d.business_id=c.business_id
    WHERE d.device_hash=p_device AND d.business_id=tag.business_id AND d.expires_at>v_now AND c.status='active' FOR UPDATE OF c;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','not_linked'); END IF;
  SELECT * INTO program FROM loyalty_programs WHERE id=card.program_id AND business_id=tag.business_id AND is_active FOR SHARE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','unavailable'); END IF;
  -- Consumir la lectura incluso si se rechaza por regla de visita; no podrá aprovecharse más tarde.
  IF tag.mode='ntag424' THEN UPDATE nfc_tags SET last_counter=p_counter WHERE id=tag.id;
  ELSE
    UPDATE nfc_demo_reads SET consumed_at=v_now WHERE token_hash=p_demo_hash AND tag_id=tag.id AND consumed_at IS NULL AND expires_at>v_now;
    IF NOT FOUND THEN RETURN jsonb_build_object('status','replayed'); END IF;
  END IF;
  IF card.stamp_count>0 AND card.cycle_expires_at IS NOT NULL AND card.cycle_expires_at<=v_now THEN
    INSERT INTO stamp_transactions(business_id,card_id,type,quantity,balance_after,idempotency_key,nfc_tag_id)
    VALUES(tag.business_id,card.id,'expire',-card.stamp_count,0,gen_random_uuid(),tag.id);
    UPDATE loyalty_cards SET stamp_count=0,cycle_expires_at=NULL WHERE id=card.id RETURNING * INTO card;
    v_expired:=true;
  END IF;
  IF tag.kind='stamp' THEN
    IF card.stamp_count>=program.required_stamps THEN v_result:='reward_ready';
    ELSIF EXISTS(SELECT 1 FROM stamp_transactions WHERE card_id=card.id AND type='add'
        AND created_at>v_now-program.min_stamp_minutes*interval '1 minute') THEN v_result:='cooldown';
    ELSE
      v_amount:=least(program.stamps_per_tap,program.required_stamps-card.stamp_count);
      UPDATE loyalty_cards SET stamp_count=stamp_count+v_amount,
        cycle_expires_at=CASE WHEN stamp_count=0 THEN (CASE WHEN program.expiry_days IS NULL THEN NULL ELSE v_now+program.expiry_days*interval '24 hours' END) ELSE cycle_expires_at END
        WHERE id=card.id RETURNING * INTO card;
      INSERT INTO stamp_transactions(business_id,card_id,type,quantity,balance_after,idempotency_key,nfc_tag_id)
        VALUES(tag.business_id,card.id,'add',v_amount,card.stamp_count,gen_random_uuid(),tag.id) RETURNING id INTO v_event;
      v_result:='stamped';
    END IF;
  ELSE
    IF card.stamp_count<program.required_stamps THEN v_result:='not_ready';
    ELSE
      v_amount:=card.stamp_count;
      UPDATE loyalty_cards SET stamp_count=0,cycle_expires_at=NULL WHERE id=card.id RETURNING * INTO card;
      INSERT INTO stamp_transactions(business_id,card_id,type,quantity,balance_after,idempotency_key,nfc_tag_id)
        VALUES(tag.business_id,card.id,'redeem',-v_amount,0,gen_random_uuid(),tag.id) RETURNING id INTO v_event;
      v_result:='redeemed';
    END IF;
  END IF;
  IF v_event IS NOT NULL OR v_expired THEN
    INSERT INTO wallet_sync_jobs(wallet_pass_id) SELECT id FROM wallet_passes WHERE card_id=card.id AND status='active';
  END IF;
  RETURN jsonb_build_object('status',v_result,'stampCount',card.stamp_count,'requiredStamps',program.required_stamps,
    'reward',program.reward_description,'qrToken',card.qr_token,'cycleExpiresAt',card.cycle_expires_at,
    'eventId',v_event,'confirmedAt',CASE WHEN v_event IS NOT NULL THEN v_now ELSE NULL END);
END;
$$;
