# Tenant isolation regression test

From the repository root on Node 24 run:

    npm ci --prefix tests/dbtest
    npm test --prefix tests/dbtest

The runner creates an in-memory PostgreSQL instance with pgvector and minimal auth and storage schemas. It applies migrations in filename order and tests two synthetic owners under the authenticated role, including contacts with identical numbers, conversations, messages, membership permissions and chat attachment metadata. No database URL is accepted. Run the SQL only through this runner.

This checks row policies, not Supabase token verification, signed URL delivery, real object access or service-role handlers. Verify those separately in staging.
