-- Datos públicos básicos e idempotencia del alta de un establecimiento.
ALTER TABLE businesses
    ADD COLUMN category text NOT NULL DEFAULT 'other' CHECK (category IN ('cafe','barbershop','beauty','clinic','other')),
    ADD COLUMN city text NOT NULL DEFAULT 'Coatepec' CHECK (length(btrim(city)) BETWEEN 2 AND 100),
    ADD COLUMN created_by_user_id uuid REFERENCES users(id),
    ADD COLUMN creation_key uuid,
    ADD CONSTRAINT businesses_creation_pair CHECK ((created_by_user_id IS NULL) = (creation_key IS NULL)),
    ADD CONSTRAINT businesses_creation_unique UNIQUE (created_by_user_id,creation_key);
CREATE INDEX business_users_by_user ON business_users(user_id,business_id) WHERE is_active;
CREATE INDEX subscriptions_by_business ON subscriptions(business_id,created_at DESC);
