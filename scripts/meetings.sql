CREATE TABLE IF NOT EXISTS room_memberships (
  user_id text NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  room_id uuid NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, room_id)
);
