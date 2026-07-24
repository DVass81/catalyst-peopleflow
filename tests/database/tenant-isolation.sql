\set ON_ERROR_STOP on

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'catalyst_app_test') THEN
    CREATE ROLE catalyst_app_test NOLOGIN;
  END IF;
END $$;

GRANT USAGE ON SCHEMA public TO catalyst_app_test;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO catalyst_app_test;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO catalyst_app_test;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO catalyst_app_test;

INSERT INTO "Tenant" ("id", "name", "slug", "updatedAt")
VALUES (
  '00000000-0000-4000-8000-000000000002',
  'Isolation Test Tenant',
  'isolation-test-tenant',
  CURRENT_TIMESTAMP
)
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "Department" ("id", "tenantId", "name", "updatedAt")
VALUES (
  '00000000-0000-4000-8000-000000000299',
  '00000000-0000-4000-8000-000000000002',
  'Should remain isolated',
  CURRENT_TIMESTAMP
)
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "AuditEvent" (
  "id", "tenantId", "actorUserId", "source", "eventType", "entityType", "entityId", "metadata"
)
VALUES (
  '00000000-0000-4000-8000-000000000999',
  '00000000-0000-4000-8000-000000000001',
  NULL,
  'SYSTEM',
  'ISOLATION_TEST',
  'Tenant',
  '00000000-0000-4000-8000-000000000001',
  '{}'::jsonb
)
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "JobRequisition" (
  "id", "tenantId", "sourceProvider", "title", "departmentName", "locationName",
  "employmentType", "description", "updatedAt"
)
VALUES (
  '00000000-0000-4000-8000-000000000998',
  '00000000-0000-4000-8000-000000000002',
  'CSV',
  'Must remain isolated',
  'Operations',
  'Remote',
  'Full-time',
  'Cross-tenant recruiting data must never be visible.',
  CURRENT_TIMESTAMP
)
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "Candidate" (
  "id", "tenantId", "externalCandidateId", "sourceProvider", "displayName",
  "retentionExpiresAt", "updatedAt"
)
VALUES (
  '00000000-0000-4000-8000-000000000997',
  '00000000-0000-4000-8000-000000000002',
  'isolated-candidate',
  'CSV',
  'Must Remain Isolated',
  CURRENT_TIMESTAMP + INTERVAL '30 days',
  CURRENT_TIMESTAMP
)
ON CONFLICT ("id") DO NOTHING;

SET ROLE catalyst_app_test;
BEGIN;
SELECT set_config('app.current_tenant_id', '00000000-0000-4000-8000-000000000001', true);

DO $$
DECLARE
  visible_departments integer;
BEGIN
  SELECT count(*) INTO visible_departments FROM "Department";
  IF visible_departments <> 2 THEN
    RAISE EXCEPTION 'expected exactly two seeded departments, saw %', visible_departments;
  END IF;
END $$;

DO $$
DECLARE
  leaked_candidates integer;
  leaked_requisitions integer;
BEGIN
  SELECT count(*) INTO leaked_candidates
  FROM "Candidate"
  WHERE "id" = '00000000-0000-4000-8000-000000000997';
  SELECT count(*) INTO leaked_requisitions
  FROM "JobRequisition"
  WHERE "id" = '00000000-0000-4000-8000-000000000998';
  IF leaked_candidates <> 0 OR leaked_requisitions <> 0 THEN
    RAISE EXCEPTION 'cross-tenant recruiting records were visible';
  END IF;
END $$;

DO $$
BEGIN
  BEGIN
    INSERT INTO "Department" ("tenantId", "name", "updatedAt")
    VALUES (
      '00000000-0000-4000-8000-000000000002',
      'Cross-tenant insert must fail',
      CURRENT_TIMESTAMP
    );
    RAISE EXCEPTION 'cross-tenant insert unexpectedly succeeded';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;
END $$;

DO $$
BEGIN
  BEGIN
    INSERT INTO "Candidate" (
      "tenantId", "externalCandidateId", "sourceProvider", "displayName",
      "retentionExpiresAt", "updatedAt"
    )
    VALUES (
      '00000000-0000-4000-8000-000000000002',
      'cross-tenant-insert',
      'CSV',
      'Cross Tenant Candidate',
      CURRENT_TIMESTAMP + INTERVAL '30 days',
      CURRENT_TIMESTAMP
    );
    RAISE EXCEPTION 'cross-tenant candidate insert unexpectedly succeeded';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;
END $$;

DO $$
DECLARE
  mutation_blocked boolean := false;
BEGIN
  BEGIN
    UPDATE "AuditEvent"
    SET "eventType" = 'MUTATED'
    WHERE "id" = '00000000-0000-4000-8000-000000000999';
  EXCEPTION
    WHEN raise_exception THEN mutation_blocked := true;
  END;
  IF NOT mutation_blocked THEN
    RAISE EXCEPTION 'audit mutation unexpectedly succeeded';
  END IF;
END $$;

ROLLBACK;
RESET ROLE;
