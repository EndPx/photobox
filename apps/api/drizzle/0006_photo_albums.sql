CREATE TABLE photo_albums (
  album_key TEXT PRIMARY KEY NOT NULL,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  slot INTEGER NOT NULL CHECK (slot BETWEEN 1 AND 3),
  status TEXT NOT NULL CHECK (status IN ('uploading','ready','failed')),
  attempts INTEGER NOT NULL DEFAULT 1 CHECK (attempts BETWEEN 1 AND 3),
  updated_at INTEGER NOT NULL,
  UNIQUE (order_id,slot)
);
