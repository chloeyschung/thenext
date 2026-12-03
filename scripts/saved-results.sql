-- Apply only with explicit database-owner approval, before deploying this code.
-- Additive/idempotent. No quota, lease or old payload is changed or removed.
BEGIN;
CREATE TABLE IF NOT EXISTS saved_calculation_results (
  room_key text NOT NULL,
  fingerprint text NOT NULL,
  payload jsonb NOT NULL,
  computed_at timestamptz NOT NULL,
  PRIMARY KEY (room_key, fingerprint)
);
-- Additive discovery metadata only. Existing payloads/fingerprints are untouched.
ALTER TABLE saved_calculation_results ADD COLUMN IF NOT EXISTS options jsonb;
-- Legacy publication always used clock_timestamp() + 600 seconds, even after expiry.
-- Recover that recorded completion time, not migration/visit time. Payloads with
-- no trustworthy fingerprint/time are retained untouched in calculation_cache.
INSERT INTO saved_calculation_results (room_key, fingerprint, payload, computed_at)
SELECT room_key, fingerprint, payload, cache_until - interval '600 seconds'
FROM calculation_cache
WHERE fingerprint IS NOT NULL AND payload IS NOT NULL AND cache_until IS NOT NULL
  AND jsonb_typeof(payload) = 'array'
ON CONFLICT (room_key, fingerprint) DO NOTHING;
COMMIT;
