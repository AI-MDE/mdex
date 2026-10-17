-- Retain record UUIDs and all relationships; retire the three business-code fields.
ALTER TABLE employees DROP COLUMN employee_number;
ALTER TABLE clients DROP COLUMN client_code;
ALTER TABLE projects DROP COLUMN project_code;
