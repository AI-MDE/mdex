CREATE TABLE cases (
 id uuid PRIMARY KEY,
 title text NOT NULL CHECK (length(btrim(title)) > 0),
 description text,
 version integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(),
 created_by text NOT NULL
);
CREATE TABLE case_objects (
 id uuid PRIMARY KEY,
 case_id uuid NOT NULL REFERENCES cases(id) ON DELETE RESTRICT,
 object_type text NOT NULL CHECK (object_type IN ('Employee','Client','Project','ProjectAssignment','PerformanceReview','ClientContact')),
 object_id uuid NOT NULL,
 UNIQUE (case_id, object_type, object_id)
);
CREATE INDEX case_objects_case_idx ON case_objects(case_id);
CREATE INDEX case_objects_record_idx ON case_objects(object_type,object_id);
CREATE TABLE activities (
 id uuid PRIMARY KEY,
 case_id uuid NOT NULL REFERENCES cases(id) ON DELETE RESTRICT,
 title text NOT NULL CHECK (length(btrim(title)) > 0),
 description text,
 type text DEFAULT 'Task',
 status text NOT NULL DEFAULT 'created' CHECK (status IN ('created','completed')),
 assigned_employee_id uuid REFERENCES employees(id) ON DELETE RESTRICT,
 assigned_contact_id uuid REFERENCES client_contacts(id) ON DELETE RESTRICT,
 processed_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 created_by text NOT NULL,
 version integer NOT NULL DEFAULT 1,
 CHECK (num_nonnulls(assigned_employee_id,assigned_contact_id) <= 1),
 CHECK ((status='created' AND processed_at IS NULL) OR (status='completed' AND processed_at IS NOT NULL))
);
CREATE INDEX activities_case_idx ON activities(case_id);
CREATE INDEX activities_employee_idx ON activities(assigned_employee_id);
CREATE INDEX activities_contact_idx ON activities(assigned_contact_id);
CREATE INDEX activities_case_status_idx ON activities(case_id,status);
CREATE TABLE activity_comments (
 id uuid PRIMARY KEY,
 activity_id uuid NOT NULL REFERENCES activities(id) ON DELETE RESTRICT,
 text text NOT NULL CHECK (length(btrim(text)) > 0),
 created_at timestamptz NOT NULL DEFAULT now(),
 created_by text NOT NULL
);
CREATE INDEX activity_comments_activity_idx ON activity_comments(activity_id);
