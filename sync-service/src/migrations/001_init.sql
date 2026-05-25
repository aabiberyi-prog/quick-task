PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS devices (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  platform TEXT NOT NULL CHECK (platform IN ('windows', 'ios_app', 'ios_keyboard')),
  token_hash TEXT NOT NULL UNIQUE,
  paired_at TEXT NOT NULL,
  last_seen_at TEXT,
  revoked_at TEXT
);

CREATE TABLE IF NOT EXISTS pairing_codes (
  code TEXT PRIMARY KEY,
  created_by_device_name TEXT NOT NULL,
  created_by_platform TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT
);

CREATE TABLE IF NOT EXISTS copy_items (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  text TEXT NOT NULL DEFAULT '',
  order_value INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  last_used_at TEXT
);

CREATE TABLE IF NOT EXISTS copy_images (
  id TEXT PRIMARY KEY,
  copy_item_id TEXT NOT NULL REFERENCES copy_items(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  width INTEGER,
  height INTEGER,
  sha256 TEXT,
  storage_path TEXT NOT NULL,
  thumbnail_path TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS latest_clipboard (
  id TEXT PRIMARY KEY CHECK (id = 'shared'),
  source_device_id TEXT NOT NULL REFERENCES devices(id),
  kind TEXT NOT NULL CHECK (kind IN ('text', 'image')),
  text TEXT,
  image_id TEXT REFERENCES copy_images(id),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS changes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  action TEXT NOT NULL,
  changed_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_copy_items_updated_at ON copy_items(updated_at);
CREATE INDEX IF NOT EXISTS idx_copy_items_search ON copy_items(title, text);
CREATE INDEX IF NOT EXISTS idx_copy_images_item ON copy_images(copy_item_id);
CREATE INDEX IF NOT EXISTS idx_changes_changed_at ON changes(changed_at);
