CREATE TABLE photo_email_deliveries (
  order_id text PRIMARY KEY REFERENCES orders(id) ON DELETE RESTRICT,
  recipient_digest text NOT NULL,
  status text NOT NULL CHECK (status IN ('sending','accepted','failed','uncertain')),
  attempts integer NOT NULL CHECK (attempts BETWEEN 1 AND 3),
  updated_at bigint NOT NULL
);
