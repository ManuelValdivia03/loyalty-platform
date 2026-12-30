-- Las condiciones de recompensa y caducidad se conservan después de emitir tarjetas.
ALTER TABLE loyalty_programs ADD COLUMN rules_locked boolean NOT NULL DEFAULT false;
UPDATE loyalty_programs p SET rules_locked=true WHERE EXISTS (
  SELECT 1 FROM loyalty_cards c WHERE c.business_id=p.business_id AND c.program_id=p.id
);
CREATE INDEX customers_by_business_created ON customers(business_id,created_at DESC,id DESC);
