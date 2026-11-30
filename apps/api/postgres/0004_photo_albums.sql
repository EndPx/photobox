CREATE TABLE photo_albums (
  album_key text PRIMARY KEY,
  order_id text NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  slot integer NOT NULL CHECK (slot BETWEEN 1 AND 3),
  status text NOT NULL CHECK (status IN ('uploading','ready','failed')),
  attempts integer NOT NULL DEFAULT 1 CHECK (attempts BETWEEN 1 AND 3),
  updated_at bigint NOT NULL,
  UNIQUE (order_id,slot)
);
