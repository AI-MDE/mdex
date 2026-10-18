CREATE TABLE assignment_requests (
 id uuid PRIMARY KEY, version integer NOT NULL DEFAULT 1,
 project_id uuid NOT NULL REFERENCES projects(id), employee_id uuid NOT NULL REFERENCES employees(id),
 manager_id uuid NOT NULL REFERENCES employees(id), client_contact_id uuid NOT NULL REFERENCES client_contacts(id),
 responsibility text NOT NULL, start_date date NOT NULL, end_date date NOT NULL,
 allocation_percent numeric(5,2) NOT NULL CHECK(allocation_percent > 0 AND allocation_percent <= 100),
 rate numeric(12,2) NOT NULL CHECK(rate > 0), currency text NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 rate_basis text NOT NULL CHECK(rate_basis IN ('hour','day')),
 status text NOT NULL CHECK(status IN ('Internal approval','Client approval','Confirmed','Rejected','Cancelled')),
 employee_decision text NOT NULL DEFAULT 'Pending', manager_decision text NOT NULL DEFAULT 'Pending',
 client_decision text NOT NULL DEFAULT 'Pending', history text NOT NULL,
 assignment_id uuid UNIQUE REFERENCES project_assignments(id),
 CHECK(end_date >= start_date), CHECK(employee_id <> manager_id)
);
CREATE INDEX assignment_requests_employee_idx ON assignment_requests(employee_id);
CREATE INDEX assignment_requests_project_idx ON assignment_requests(project_id);
