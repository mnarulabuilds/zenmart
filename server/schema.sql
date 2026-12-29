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
