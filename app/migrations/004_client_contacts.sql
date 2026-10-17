CREATE TABLE client_contact_roles (value text PRIMARY KEY, active boolean NOT NULL DEFAULT true);
INSERT INTO client_contact_roles(value) VALUES ('Sponsor'), ('Decision maker'), ('Operational contact'), ('Procurement') ON CONFLICT DO NOTHING;
CREATE TABLE client_contacts (id uuid PRIMARY KEY, version integer NOT NULL DEFAULT 1, client_id uuid NOT NULL REFERENCES clients(id), project_id uuid NOT NULL REFERENCES projects(id), name text NOT NULL, email text NOT NULL, role text NOT NULL REFERENCES client_contact_roles(value));
CREATE INDEX client_contacts_client_idx ON client_contacts(client_id);
CREATE INDEX client_contacts_project_idx ON client_contacts(project_id);
