-- The skeleton's tables, from its design (specs/design/capabilities/notebooks/design.json): one per entity,
-- a column per attribute, by the design's names. Applied by the runtime at start on PostgreSQL
-- (mde-runtime-postgres); MDX's own tables (users, history, events) are the runtime's, not here.

CREATE TABLE members (
  id uuid PRIMARY KEY,
  full_name text NOT NULL,
  email text NOT NULL
);

CREATE TABLE notebooks (
  id uuid PRIMARY KEY,
  title text,
  status text NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft', 'Published')),
  owner_id uuid NOT NULL REFERENCES members (id) ON DELETE RESTRICT
);
CREATE INDEX notebooks_owner ON notebooks (owner_id);

CREATE TABLE notebook_pages (
  id uuid PRIMARY KEY,
  notebook_id uuid NOT NULL REFERENCES notebooks (id) ON DELETE CASCADE,
  heading text NOT NULL,
  body text
);
CREATE INDEX notebook_pages_notebook ON notebook_pages (notebook_id);
