BEGIN;
CREATE TABLE invoices (
 id uuid PRIMARY KEY, number serial UNIQUE NOT NULL, revision_id uuid UNIQUE NOT NULL REFERENCES license_revisions(id),
 school_id uuid NOT NULL REFERENCES school_registry(id), school text NOT NULL, issuer text NOT NULL, plan text NOT NULL,
 from_date date NOT NULL, through date NOT NULL, issued date NOT NULL, due date NOT NULL CHECK (due>=issued),
 amount numeric(12,2) NOT NULL CHECK(amount>0),owner_id uuid NOT NULL, created_at timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE collections (
 id uuid PRIMARY KEY, invoice_id uuid NOT NULL REFERENCES invoices(id) ON UPDATE CASCADE ON DELETE RESTRICT,
 amount numeric(12,2) NOT NULL CHECK(amount>0),method text NOT NULL,reference text,paid date NOT NULL,
 owner_id uuid NOT NULL, created_at timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(method,reference)
);
CREATE INDEX collections_invoice_id_idx ON collections(invoice_id);
CREATE TABLE portal_settings(id int PRIMARY KEY CHECK(id=1), issuer text NOT NULL, due_days int NOT NULL CHECK(due_days BETWEEN 0 AND 365),
 reminder_days int NOT NULL CHECK(reminder_days BETWEEN 1 AND 365),changed_by uuid NOT NULL,updated_at timestamp(3) NOT NULL);
CREATE TABLE portal_members(id uuid PRIMARY KEY,first_name text NOT NULL,last_name text NOT NULL,email text UNIQUE NOT NULL,
 password_hash text NOT NULL,role text NOT NULL CHECK(role IN ('sales','finance','support')),status text NOT NULL DEFAULT 'active',
 sponsor uuid NOT NULL REFERENCES platform_owners(id),updated_at timestamp(3) NOT NULL);
CREATE TABLE second_factors(id uuid PRIMARY KEY,encrypted text NOT NULL,active boolean NOT NULL DEFAULT false,counter integer NOT NULL DEFAULT 0);
DO $$
BEGIN
IF EXISTS(SELECT FROM pg_roles WHERE rolname='veyho_platform_app') THEN
GRANT SELECT, INSERT ON invoices, collections TO veyho_platform_app;
GRANT USAGE ON SEQUENCE invoices_number_seq TO veyho_platform_app;
GRANT SELECT, INSERT, UPDATE ON portal_settings, portal_members, second_factors TO veyho_platform_app;
END IF;
END $$;
COMMIT;
