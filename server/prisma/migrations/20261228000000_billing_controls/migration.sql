BEGIN;
ALTER TABLE portal_settings ADD tax_rate numeric(5,2) NOT NULL DEFAULT 0 CHECK(tax_rate BETWEEN 0 AND 100);
ALTER TABLE invoices ADD tax_rate numeric(5,2) NOT NULL DEFAULT 0 CHECK(tax_rate BETWEEN 0 AND 100), ADD tax numeric(12,2) NOT NULL DEFAULT 0;
ALTER TABLE second_factors ADD recovery text;
CREATE TABLE corrections (
 id uuid PRIMARY KEY, number serial UNIQUE NOT NULL, invoice_id uuid NOT NULL REFERENCES invoices(id) ON UPDATE CASCADE,
 payment_id uuid UNIQUE REFERENCES collections(id) ON UPDATE CASCADE ON DELETE SET NULL,
 kind text NOT NULL CHECK(kind IN ('Credit','Void','Reversal')), amount numeric(12,2) NOT NULL CHECK(amount>0),
 reason text NOT NULL,owner_id uuid NOT NULL,created_at timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK ((payment_id IS NOT NULL)=(kind='Reversal'))
);
CREATE INDEX corrections_invoice_id_idx ON corrections(invoice_id);
CREATE TABLE checkouts (
 id uuid PRIMARY KEY, invoice_id uuid NOT NULL REFERENCES invoices(id) ON UPDATE CASCADE,
 owner_id uuid NOT NULL, amount numeric(12,2) NOT NULL CHECK(amount>0), external_id text UNIQUE, url text,state text NOT NULL,
 created_at timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at timestamp(3) NOT NULL
);
CREATE UNIQUE INDEX single_open_checkout ON checkouts(invoice_id) WHERE state IN ('Creating','Open','Review');
CREATE TABLE renewal_notices(revision_id uuid PRIMARY KEY,status text NOT NULL,created_at timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
DO $$
BEGIN
 IF EXISTS(SELECT FROM pg_roles WHERE rolname='veyho_platform_app') THEN
GRANT SELECT, INSERT ON corrections TO veyho_platform_app;
GRANT USAGE ON SEQUENCE corrections_number_seq TO veyho_platform_app;
GRANT SELECT, INSERT, UPDATE ON checkouts, renewal_notices TO veyho_platform_app;
 END IF;
END $$;
COMMIT;
