-- Unusable parts that wait to be cut again, as the app at the machines (DETEL) last gave them.
CREATE TABLE bad_part (
  id         bigint PRIMARY KEY,          -- DETEL's
  order_no   text,                        -- NULL: not known
  orders     text[] NOT NULL DEFAULT '{}',-- then these have the drawing
  drawing    text NOT NULL,
  pos        text NOT NULL DEFAULT '',
  n          int NOT NULL,
  why        text NOT NULL,
  machine    text NOT NULL,
  sheet      text NOT NULL,
  mat        text NOT NULL DEFAULT '',    -- material and thickness
  by_name    text NOT NULL,
  at         timestamptz NOT NULL
);
