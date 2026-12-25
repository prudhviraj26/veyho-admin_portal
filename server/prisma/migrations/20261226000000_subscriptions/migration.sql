BEGIN;
CREATE TABLE subscription_plans (
 id uuid PRIMARY KEY, name varchar(80) NOT NULL UNIQUE,
 months integer NOT NULL CHECK (months BETWEEN 1 AND 60),
 price numeric(12,2) NOT NULL CHECK (price>=0),
 seats integer CHECK (seats>0), created_by uuid NOT NULL,
 created_at timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 retired_at timestamp(3), retired_by uuid,
 CHECK ((retired_at IS NULL) = (retired_by IS NULL))
);
CREATE UNIQUE INDEX subscription_plans_name_lower ON subscription_plans(lower(name));
CREATE TABLE license_revisions (
 id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES school_registry(id) ON UPDATE CASCADE ON DELETE RESTRICT,
 plan_id uuid NOT NULL REFERENCES subscription_plans(id) ON UPDATE CASCADE ON DELETE RESTRICT,
 revision integer NOT NULL CHECK (revision>0),
 action text NOT NULL CHECK (action IN ('Assign','Renew','Cancel')),
 "start" date NOT NULL, "end" date NOT NULL CHECK ("end">="start"),
 note varchar(500) NOT NULL, owner_id uuid NOT NULL,
 created_at timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(school_id,revision)
);
DO $$
BEGIN
 IF EXISTS (SELECT FROM pg_roles WHERE rolname='veyho_platform_app') THEN
GRANT SELECT, INSERT, UPDATE(retired_at, retired_by) ON subscription_plans TO veyho_platform_app;
GRANT SELECT, INSERT ON license_revisions TO veyho_platform_app;
GRANT UPDATE(updated_at) ON platform_owners TO veyho_platform_app;
 END IF;
END $$;
COMMIT;
