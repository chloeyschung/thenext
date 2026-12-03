CREATE TABLE IF NOT EXISTS participant_batches (
 request_id uuid PRIMARY KEY,
 room_id uuid NOT NULL,
 plan_id uuid NOT NULL,
 payload_hash text NOT NULL,
 participant_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
 created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT participant_batches_room_plan_fk FOREIGN KEY(room_id,plan_id) REFERENCES plans(room_id,id)
);
