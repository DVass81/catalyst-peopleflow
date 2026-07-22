# AI safety and data handling

AI workflow drafting is the next product milestone, not an active capability in the vertical slice.

The provider interface will accept approved onboarding inputs and return a schema-valid draft. Drafts remain visibly AI-generated, run through deterministic dependency and ownership validation, and require explicit human publication. Prompts and traces must exclude prohibited sensitive data. Provider, model, prompt version, actor, tenant, review state, and source references are auditable.

AI must never publish a workflow, complete a task, provision access, send communication, or answer tenant-policy questions from general model knowledge without the specified approval and grounding controls.

