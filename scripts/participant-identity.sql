-- Nullable evidence only. Actor room_memberships cannot identify a participant.
-- No name matching or guessed legacy backfill.
ALTER TABLE participants ADD COLUMN IF NOT EXISTS participant_user_id text
  REFERENCES app_users(id) ON DELETE SET NULL;
