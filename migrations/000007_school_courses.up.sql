CREATE TABLE school_course (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES school(school_id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    published BOOLEAN NOT NULL DEFAULT false,
    content JSONB NOT NULL,
    version BIGINT NOT NULL DEFAULT 1
);
CREATE INDEX school_course_school_idx ON school_course(school_id, title, id);

CREATE TABLE school_course_image (
    id UUID PRIMARY KEY,
    course_id UUID NOT NULL REFERENCES school_course(id) ON DELETE CASCADE,
    media_type TEXT NOT NULL
);
CREATE INDEX school_course_image_course_idx ON school_course_image(course_id);
