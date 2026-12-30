-- Esquema inicial. Las reglas de autenticación, sellos, caducidad y Wallet
-- se implementarán en servicios transaccionales en las siguientes etapas.

CREATE TABLE businesses (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL CHECK (length(btrim(name)) > 0),
    slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','suspended')),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL CHECK (length(btrim(name)) > 0),
    email text NOT NULL UNIQUE CHECK (email = lower(btrim(email)) AND length(email) > 0),
    password_hash text NOT NULL CHECK (length(password_hash) > 0),
    is_platform_admin boolean NOT NULL DEFAULT false,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE business_users (
    business_id uuid NOT NULL REFERENCES businesses(id),
    user_id uuid NOT NULL REFERENCES users(id),
    role text NOT NULL CHECK (role IN ('owner','employee')),
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (business_id,user_id)
);

CREATE TABLE loyalty_programs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid NOT NULL REFERENCES businesses(id),
    name text NOT NULL CHECK (length(btrim(name)) > 0),
    required_stamps integer NOT NULL CHECK (required_stamps > 0),
    reward_description text NOT NULL CHECK (length(btrim(reward_description)) > 0),
    expiry_days integer CHECK (expiry_days > 0),
    primary_color text NOT NULL DEFAULT '#285B46' CHECK (primary_color ~ '^#[0-9a-fA-F]{6}$'),
    logo_url text,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (business_id,id)
);
-- Un solo programa activo por establecimiento para el MVP.
CREATE UNIQUE INDEX one_active_program_per_business ON loyalty_programs(business_id) WHERE is_active;

CREATE TABLE customers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid NOT NULL REFERENCES businesses(id),
    name text NOT NULL CHECK (length(btrim(name)) > 0),
    email text NOT NULL CHECK (email = lower(btrim(email)) AND length(email) > 0),
    email_verified_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (business_id,email),
    UNIQUE (business_id,id)
);

CREATE TABLE loyalty_cards (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid NOT NULL REFERENCES businesses(id),
    program_id uuid NOT NULL,
    customer_id uuid NOT NULL,
    qr_token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
    stamp_count integer NOT NULL DEFAULT 0 CHECK (stamp_count >= 0),
    cycle_expires_at timestamptz,
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (business_id,program_id) REFERENCES loyalty_programs(business_id,id),
    FOREIGN KEY (business_id,customer_id) REFERENCES customers(business_id,id),
    UNIQUE (business_id,id)
);
CREATE UNIQUE INDEX one_active_card_per_customer_program ON loyalty_cards(program_id,customer_id) WHERE status = 'active';

CREATE TABLE stamp_transactions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid NOT NULL,
    card_id uuid NOT NULL,
    actor_user_id uuid,
    type text NOT NULL CHECK (type IN ('add','redeem','expire','adjust')),
    quantity integer NOT NULL CHECK (quantity <> 0),
    balance_after integer NOT NULL CHECK (balance_after >= 0),
    idempotency_key uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (business_id,card_id) REFERENCES loyalty_cards(business_id,id),
    FOREIGN KEY (business_id,actor_user_id) REFERENCES business_users(business_id,user_id),
    CHECK ((type = 'add' AND quantity > 0) OR
           (type IN ('redeem','expire') AND quantity < 0) OR type = 'adjust'),
    CHECK (type = 'expire' OR actor_user_id IS NOT NULL),
    UNIQUE (card_id,idempotency_key)
);
CREATE INDEX stamp_transactions_history_idx ON stamp_transactions(card_id,created_at DESC);

CREATE TABLE subscriptions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid NOT NULL REFERENCES businesses(id),
    status text NOT NULL CHECK (status IN ('trial','active','expired','cancelled')),
    price_cents integer NOT NULL DEFAULT 29900 CHECK (price_cents >= 0),
    currency char(3) NOT NULL DEFAULT 'MXN' CHECK (currency = 'MXN'),
    starts_at timestamptz NOT NULL,
    ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX one_current_subscription ON subscriptions(business_id) WHERE status IN ('trial','active');

CREATE TABLE wallet_passes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    card_id uuid NOT NULL REFERENCES loyalty_cards(id),
    provider text NOT NULL CHECK (provider IN ('apple','google')),
    provider_pass_id text NOT NULL,
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','inactive','error')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (provider,provider_pass_id),
    UNIQUE (card_id,provider)
);

CREATE TABLE wallet_sync_jobs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    wallet_pass_id uuid NOT NULL REFERENCES wallet_passes(id),
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','completed','failed')),
    attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    available_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    completed_at timestamptz
);
CREATE INDEX wallet_sync_jobs_pending_idx ON wallet_sync_jobs(available_at) WHERE status = 'pending';
