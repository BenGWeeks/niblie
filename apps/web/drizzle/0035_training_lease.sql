CREATE TABLE training_lease (
 recording_id text PRIMARY KEY NOT NULL REFERENCES recording(id) ON DELETE CASCADE,
 member_id text NOT NULL,
 expires_at integer NOT NULL
);
