# ADR 0001: Modular monolith for the first commercial product

Status: Accepted

The first production product uses a Next.js modular monolith with a separate deterministic domain package and PostgreSQL database package. This keeps transactions, authorization, and audit behavior cohesive while retaining interfaces for later job, AI, and integration services. A microservice split is deferred until measured scaling or ownership needs justify its operational cost.

