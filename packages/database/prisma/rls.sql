-- Apply after the Prisma-generated foundation migration.
CREATE OR REPLACE FUNCTION app_current_tenant_id() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
$$;

CREATE OR REPLACE FUNCTION prevent_audit_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit events are append-only';
END;
$$;

CREATE TRIGGER audit_event_immutable
BEFORE UPDATE OR DELETE ON "AuditEvent"
FOR EACH ROW EXECUTE FUNCTION prevent_audit_mutation();

DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'Membership','Role','Department','Location','Employee','WorkflowTemplate',
    'TemplateVersion','TaskTemplate','WorkflowInstance','TaskInstance',
    'TaskDependency','TaskAssignment','AuditEvent','IdempotencyRecord',
    'EmployeePortalAccess','KnowledgeDocument','KnowledgeDocumentVersion',
    'KnowledgeChunk','AIConversation','AIInteraction','AIInteractionCitation',
    'AIActionProposal','EmployeeHelpRequest','NotificationTemplate',
    'AutomationRule','AutomationRun','NotificationDelivery',
    'RecruitingConnection','JobRequisition','QualificationCriterion',
    'Candidate','Application','CandidateDocument','CandidateDocumentSegment',
    'CandidateEvidenceRun','CandidateEvidenceFinding','CandidateEvidenceCitation',
    'ScreeningReview','InterviewPlan','RecruitingIntegrationEvent',
    'RecruitingApproval','HiringHandoff'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', table_name);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING ("tenantId" = app_current_tenant_id()) WITH CHECK ("tenantId" = app_current_tenant_id())',
      table_name
    );
  END LOOP;
END $$;
