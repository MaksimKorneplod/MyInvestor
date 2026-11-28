BEGIN;

CREATE TABLE student_sessions (
    session_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES student(student_id) ON DELETE CASCADE,
    token_hash CHAR(64) NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX student_sessions_student_id_idx ON student_sessions (student_id);
CREATE INDEX student_sessions_expires_at_idx ON student_sessions (expires_at);

COMMIT;
