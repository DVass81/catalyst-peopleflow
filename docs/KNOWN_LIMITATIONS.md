# Known limitations

- The public Streamlit pilot is session-only, unauthenticated, and synthetic.
- Clerk, Neon, Vercel, Streamlit Community Cloud, email, jobs, storage, and Microsoft Graph require external account provisioning.
- The vertical slice does not yet include employee self-service, files, approvals, notifications, reports, CSV imports, AI execution, webhooks, or live integrations.
- Department-level record scopes need completion before non-admin production users are enabled.
- RLS requires live PostgreSQL verification with the final runtime role.
- The July 22, 2026 npm audit reports one moderate PostCSS advisory and two high Sharp/libvips advisories through Next.js 15.5.21. The application does not accept CSS or process uploaded images in this slice, but production release remains blocked until the framework ships compatible patched transitive versions or the image/CSS paths are independently remediated and retested.
- Billing, retention configuration, export/deletion workflows, and formal compliance controls remain later milestones.
