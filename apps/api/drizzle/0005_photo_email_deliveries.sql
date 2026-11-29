CREATE TABLE photo_email_deliveries (
  order_id TEXT PRIMARY KEY NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  recipient_digest TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('sending','accepted','failed','uncertain')),
  attempts INTEGER NOT NULL CHECK (attempts BETWEEN 1 AND 3),
  updated_at INTEGER NOT NULL
);
