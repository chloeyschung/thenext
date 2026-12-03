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
-- Compatibility across the migration/deployment window: the previous release
-- still inserts bare rooms/participants. Fill only their missing initial scope;
-- explicit non-initial attendance never changes or inherits anything.
CREATE OR REPLACE FUNCTION thenext_initial_plan_on_room_insert() RETURNS trigger
LANGUAGE plpgsql AS $$ BEGIN
  INSERT INTO plans(id,room_id,name,created_at,updated_at)
    VALUES(NEW.id,NEW.id,NEW.name,NEW.created_at,NEW.created_at) ON CONFLICT DO NOTHING;
  INSERT INTO legacy_room_plans(room_id,plan_id,legacy_result_key)
    VALUES(NEW.id,NEW.id,NEW.id::text) ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION thenext_scope_legacy_participant() RETURNS trigger
LANGUAGE plpgsql AS $$ BEGIN
  IF NEW.plan_id IS NULL THEN
    SELECT plan_id INTO NEW.plan_id FROM legacy_room_plans WHERE room_id=NEW.room_id;
    IF NEW.plan_id IS NULL THEN RAISE EXCEPTION 'Missing initial plan'; END IF;
  END IF;
  RETURN NEW;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='rooms'::regclass AND tgname='thenext_initial_plan_insert') THEN
    CREATE TRIGGER thenext_initial_plan_insert AFTER INSERT ON rooms FOR EACH ROW EXECUTE FUNCTION thenext_initial_plan_on_room_insert();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='participants'::regclass AND tgname='thenext_legacy_participant_scope') THEN
    CREATE TRIGGER thenext_legacy_participant_scope BEFORE INSERT ON participants FOR EACH ROW EXECUTE FUNCTION thenext_scope_legacy_participant();
  END IF;
END $$;
COMMIT;
