CREATE TABLE IF NOT EXISTS shops (
  id text PRIMARY KEY,
  settings jsonb NOT NULL CHECK (settings->>'id' = id),
  revision integer NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS accounts (
  id uuid PRIMARY KEY,
  email text UNIQUE NOT NULL,
  password_hash text NOT NULL
);
CREATE TABLE IF NOT EXISTS memberships (
  shop_id text REFERENCES shops ON DELETE CASCADE,
  account_id uuid REFERENCES accounts ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner','staff')),
  PRIMARY KEY(shop_id, account_id)
);
CREATE TABLE IF NOT EXISTS sessions (
  digest text PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
CREATE TABLE IF NOT EXISTS shop_drafts (
  shop_id text NOT NULL,
  account_id uuid NOT NULL,
  revision integer NOT NULL,
  settings jsonb NOT NULL,
  PRIMARY KEY(shop_id, account_id),
  FOREIGN KEY(shop_id,account_id) REFERENCES memberships(shop_id,account_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS products (
  shop_id text REFERENCES shops ON DELETE CASCADE,
  id text NOT NULL,
  product jsonb NOT NULL CHECK (product->>'id' = id),
  PRIMARY KEY(shop_id, id)
);
CREATE TABLE IF NOT EXISTS settings_history (
  shop_id text REFERENCES shops ON DELETE CASCADE,
  revision integer NOT NULL,
  actor uuid NOT NULL REFERENCES accounts,
  previous_settings jsonb NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(shop_id, revision)
);
ALTER TABLE shops ADD COLUMN IF NOT EXISTS catalog_revision integer NOT NULL DEFAULT 1;
CREATE TABLE IF NOT EXISTS categories (
  shop_id text REFERENCES shops ON DELETE CASCADE,
  name text NOT NULL,
  PRIMARY KEY(shop_id,name)
);
INSERT INTO categories SELECT DISTINCT shop_id,product->>'category' FROM products ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS shop_media (
  shop_id text REFERENCES shops ON DELETE CASCADE,
  id text NOT NULL,
  bytes bytea NOT NULL,
  PRIMARY KEY(shop_id,id)
);
CREATE TABLE IF NOT EXISTS catalog_log (
  shop_id text REFERENCES shops ON DELETE CASCADE,
  revision integer NOT NULL,
  actor uuid NOT NULL REFERENCES accounts,
  action text NOT NULL,
  changes jsonb NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(shop_id,revision)
);
CREATE TABLE IF NOT EXISTS schema_changes (name text PRIMARY KEY);
DO $$
BEGIN
  INSERT INTO schema_changes VALUES ('catalog-role') ON CONFLICT DO NOTHING;
  IF FOUND THEN
    ALTER TABLE memberships DROP CONSTRAINT IF EXISTS memberships_role_check;
    ALTER TABLE memberships ADD CONSTRAINT memberships_role_check CHECK(role IN ('owner','catalog','staff'));
  END IF;
END $$;

UPDATE products SET product=product || jsonb_build_object(
  'alt', product->>'name', 'low', (product->>'stock')::int<=5,
  'variants', jsonb_build_array(jsonb_build_object('label','Default','sku','ITEM-'||id,
    'price',product->'price','stock',product->'stock'))) WHERE NOT (product ? 'variants');

CREATE TABLE IF NOT EXISTS invitations (
  shop_id text REFERENCES shops ON DELETE CASCADE,
  email text NOT NULL,
  digest text NOT NULL UNIQUE,
  creator uuid REFERENCES accounts NOT NULL,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '24 hours',
  PRIMARY KEY(shop_id,email)
);
CREATE TABLE IF NOT EXISTS access_history (
  shop_id text REFERENCES shops ON DELETE CASCADE,
  actor uuid REFERENCES accounts NOT NULL,
  target_email text NOT NULL,
  operation text NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS products_name ON products (shop_id, lower(product->>'name'), id);
CREATE INDEX IF NOT EXISTS products_category ON products (shop_id, (product->>'category'));
CREATE INDEX IF NOT EXISTS products_variants ON products USING gin ((product->'variants') jsonb_path_ops);

ALTER TABLE shops ADD COLUMN IF NOT EXISTS checkout jsonb NOT NULL DEFAULT '{}';
CREATE TABLE IF NOT EXISTS shoppers (
  shop_id text REFERENCES shops ON DELETE CASCADE,
  id uuid NOT NULL,
  email text NOT NULL,
  password_hash text NOT NULL,
  address jsonb,
  PRIMARY KEY(shop_id,id),
  UNIQUE(shop_id,email)
);
CREATE TABLE IF NOT EXISTS shopper_sessions (
  shop_id text NOT NULL,
  shopper uuid NOT NULL,
  digest text PRIMARY KEY,
  expires_at timestamptz NOT NULL DEFAULT now()+interval '24 hours',
  FOREIGN KEY(shop_id,shopper) REFERENCES shoppers ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS orders (
  shop_id text REFERENCES shops ON DELETE RESTRICT,
  id uuid NOT NULL,
  attempt text NOT NULL,
  buyer text NOT NULL,
  fingerprint text NOT NULL,
  data jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(shop_id,id),
  UNIQUE(shop_id, buyer, attempt)
);
CREATE INDEX IF NOT EXISTS orders_by_buyer ON orders(shop_id,buyer,created_at DESC);
CREATE INDEX IF NOT EXISTS orders_by_shop ON orders(shop_id,created_at DESC);
CREATE TABLE IF NOT EXISTS order_activity (
  shop_id text NOT NULL, order_id uuid NOT NULL, version integer NOT NULL,
  actor text NOT NULL, action text NOT NULL, happened_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(shop_id,order_id,version),
  FOREIGN KEY(shop_id,order_id) REFERENCES orders
);
CREATE TABLE IF NOT EXISTS inventory_events (
  shop_id text REFERENCES shops, sku text NOT NULL, delta integer NOT NULL,
  balance integer NOT NULL, reason text NOT NULL, happened_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS inventory_events_by_shop ON inventory_events(shop_id,happened_at DESC);
CREATE TABLE IF NOT EXISTS payment_events (
  shop_id text REFERENCES shops, event_id text NOT NULL, order_id uuid NOT NULL,
  PRIMARY KEY(shop_id,event_id)
);
DO $$
BEGIN
  INSERT INTO schema_changes VALUES ('order-roles') ON CONFLICT DO NOTHING;
  IF FOUND THEN
    ALTER TABLE memberships DROP CONSTRAINT IF EXISTS memberships_role_check;
    ALTER TABLE memberships ADD CONSTRAINT memberships_role_check CHECK(role IN ('owner','catalog','staff','fulfillment','support'));
  END IF;
END $$;
