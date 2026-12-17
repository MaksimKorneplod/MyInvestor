CREATE TABLE portfolio_snapshot (
 student_id UUID NOT NULL REFERENCES student(student_id) ON DELETE CASCADE,
 observed_at TIMESTAMPTZ NOT NULL,
 total_value NUMERIC(30,2) NOT NULL CHECK (total_value >= 0),
 PRIMARY KEY (student_id, observed_at)
);
