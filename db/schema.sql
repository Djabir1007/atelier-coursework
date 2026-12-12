CREATE TABLE IF NOT EXISTS users (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name varchar(100) NOT NULL,
  email varchar(254) NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role text NOT NULL DEFAULT 'viewer'
    CHECK (role IN ('viewer', 'manager', 'master', 'admin')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS services (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code text NOT NULL UNIQUE,
  name varchar(100) NOT NULL,
  category varchar(50) NOT NULL,
  description varchar(500) NOT NULL,
  base_price numeric(10,2) NOT NULL CHECK (base_price > 0),
  days integer NOT NULL CHECK (days BETWEEN 1 AND 365)
);

CREATE TABLE IF NOT EXISTS orders (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  service_id integer NOT NULL REFERENCES services(id),
  customer varchar(100) NOT NULL,
  phone varchar(20) NOT NULL,
  garment varchar(100) NOT NULL,
  notes varchar(1000) NOT NULL DEFAULT '',
  amount numeric(10,2) NOT NULL CHECK (amount > 0),
  accepted_on date NOT NULL DEFAULT (now() AT TIME ZONE 'Europe/Moscow')::date,
  due_on date NOT NULL CHECK (due_on >= accepted_on),
  status text NOT NULL DEFAULT 'new'
    CHECK (status IN ('new', 'in_progress', 'ready', 'issued', 'cancelled')),
  ready_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  version integer NOT NULL DEFAULT 1,
  CHECK ((status IN ('ready', 'issued')) = (ready_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS orders_status_due ON orders(status, due_on);
