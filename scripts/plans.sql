BEGIN;
-- Additive only. Initial plan IDs intentionally equal legacy room UUIDs, so all
-- original result keys, fingerprints, candidates, leases and timestamps stay put.
CREATE TABLE IF NOT EXISTS plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES rooms(id),
  name varchar(100),
  scheduled_date date,
  scheduled_time time,
  timezone text NOT NULL DEFAULT 'Asia/Seoul' CHECK (timezone = 'Asia/Seoul'),
  creator_user_id text REFERENCES app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (room_id, id),
  CHECK (scheduled_time IS NULL OR scheduled_date IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS plans_room_updated_idx ON plans(room_id, updated_at DESC);
CREATE TABLE IF NOT EXISTS legacy_room_plans (
  room_id uuid PRIMARY KEY REFERENCES rooms(id),
  plan_id uuid NOT NULL UNIQUE,
  legacy_result_key text NOT NULL UNIQUE,
  FOREIGN KEY (room_id, plan_id) REFERENCES plans(room_id,id)
);
INSERT INTO plans(id,room_id,name,created_at,updated_at)
  SELECT r.id,r.id,r.name,r.created_at,greatest(r.created_at,
    (SELECT max(p.created_at) FROM participants p WHERE p.room_id=r.id),
    (SELECT max(s.computed_at) FROM saved_calculation_results s WHERE s.room_key=r.id::text))
  FROM rooms r WHERE NOT EXISTS (SELECT 1 FROM legacy_room_plans l WHERE l.room_id=r.id)
  ON CONFLICT(id) DO NOTHING;
INSERT INTO legacy_room_plans(room_id,plan_id,legacy_result_key)
  SELECT r.id,r.id,r.id::text FROM rooms r JOIN plans p ON p.id=r.id AND p.room_id=r.id
  ON CONFLICT DO NOTHING;
ALTER TABLE participants ADD COLUMN IF NOT EXISTS plan_id uuid;
UPDATE participants p SET plan_id=l.plan_id FROM legacy_room_plans l
  WHERE p.room_id=l.room_id AND p.plan_id IS NULL;
-- Composite FK enforces room/plan isolation even for accidental internal callers.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='participants'::regclass AND conname='participants_room_plan_fk') THEN
    ALTER TABLE participants ADD CONSTRAINT participants_room_plan_fk FOREIGN KEY(room_id,plan_id) REFERENCES plans(room_id,id);
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS participants_plan_idx ON participants(plan_id,created_at);
COMMIT;
