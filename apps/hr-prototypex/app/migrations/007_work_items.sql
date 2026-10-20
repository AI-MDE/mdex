-- Ad-hoc work on the work-items Feature (specs/design/capabilities/ad-hoc-work/design.json): its
-- contributed concepts, stored apart (wi_), replacing the application's own cases and activities.
-- A target attribute is its parts' columns (<column>_kind, _entity, _meta, _id, _anchor, _title).
DO $$
BEGIN
  IF (SELECT count(*) FROM cases) + (SELECT count(*) FROM case_objects) + (SELECT count(*) FROM activities) + (SELECT count(*) FROM activity_comments) > 0 THEN
    RAISE EXCEPTION 'cases or activities hold records: move them into work items before this migration drops their tables';
  END IF;
END $$;
DROP TABLE activity_comments;
DROP TABLE activities;
DROP TABLE case_objects;
DROP TABLE cases;

CREATE TABLE wi_work_item_type (
 code text PRIMARY KEY,
 title text NOT NULL,
 description text,
 active boolean NOT NULL DEFAULT true,
 process text
);
CREATE TABLE wi_assignment_type (
 code text PRIMARY KEY,
 title text NOT NULL,
 description text,
 active boolean NOT NULL DEFAULT true
);
CREATE TABLE wi_work_item (
 id uuid PRIMARY KEY,
 parent_id uuid REFERENCES wi_work_item(id) ON DELETE RESTRICT,
 type_code text NOT NULL REFERENCES wi_work_item_type(code) ON DELETE RESTRICT,
 title text NOT NULL,
 description text,
 status text NOT NULL CHECK (status IN ('open','completed','cancelled')),
 origin text NOT NULL CHECK (origin IN ('entered','website','workbench','comment','process','import')),
 origin_ref text,
 original_type text NOT NULL,
 original_text text,
 created_at timestamptz NOT NULL,
 created_by text NOT NULL,
 completed_at timestamptz,
 process text,
 element text,
 input jsonb,
 output jsonb
);
CREATE INDEX wi_work_item_parent_idx ON wi_work_item(parent_id);
CREATE INDEX wi_work_item_type_idx ON wi_work_item(type_code);
CREATE TABLE wi_assignment (
 id uuid PRIMARY KEY,
 work_item_id uuid NOT NULL REFERENCES wi_work_item(id) ON DELETE RESTRICT,
 assignee_kind text NOT NULL, assignee_entity text, assignee_meta text, assignee_id text NOT NULL, assignee_anchor text, assignee_title text,
 type_code text NOT NULL REFERENCES wi_assignment_type(code) ON DELETE RESTRICT,
 active boolean NOT NULL,
 assigned_by text NOT NULL,
 assigned_at timestamptz NOT NULL,
 ended_at timestamptz
);
CREATE INDEX wi_assignment_work_item_idx ON wi_assignment(work_item_id);
CREATE INDEX wi_assignment_type_idx ON wi_assignment(type_code);
CREATE INDEX wi_assignment_assignee_idx ON wi_assignment(assignee_kind, assignee_entity, assignee_id);
CREATE TABLE wi_link (
 id uuid PRIMARY KEY,
 work_item_id uuid NOT NULL REFERENCES wi_work_item(id) ON DELETE RESTRICT,
 target_kind text NOT NULL, target_entity text, target_meta text, target_id text NOT NULL, target_anchor text, target_title text,
 name text
);
CREATE INDEX wi_link_work_item_idx ON wi_link(work_item_id);
CREATE INDEX wi_link_target_idx ON wi_link(target_kind, target_entity, target_id);
CREATE TABLE wi_comment (
 id uuid PRIMARY KEY,
 about_kind text NOT NULL, about_entity text, about_meta text, about_id text NOT NULL, about_anchor text, about_title text,
 text text NOT NULL CHECK (length(btrim(text)) > 0),
 created_at timestamptz NOT NULL,
 created_by text NOT NULL
);
CREATE INDEX wi_comment_about_idx ON wi_comment(about_kind, about_entity, about_id);

-- The capability's initial lists (specs/requirements/capabilities/ad-hoc-work/overview.md, Lists).
INSERT INTO wi_work_item_type (code, title, description) VALUES
 ('Case', 'Case', 'A business situation whose follow-up work is coordinated.'),
 ('Task', 'Task', 'A piece of follow-up work within a case.'),
 ('Follow-up', 'Follow-up', 'A follow-up conversation or check within a case.');
INSERT INTO wi_assignment_type (code, title, description) VALUES
 ('Responsible', 'Responsible', 'The one Employee or ClientContact who does the work.'),
 ('Candidate', 'Candidate', 'Someone who may take the work on.');
