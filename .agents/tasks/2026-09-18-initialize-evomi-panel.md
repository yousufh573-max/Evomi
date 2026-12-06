# 2026-09-18 — Initialize Evomi reseller panel

## Goal

Turn the empty workspace into a secure, runnable reseller panel based on the official Evomi API documentation.

## Findings

- The workspace starts with `backend/` and `frontend/` directories and no Git repository.
- The live reseller key must remain in a local ignored environment file.

## Plan

- [x] Map the official API.
- [x] Select and scaffold the stack.
- [x] Implement the backend integration.
- [x] Implement the dashboard.
- [x] Verify and document the project.

## Decisions

- Use a server-side API boundary for all requests authenticated with the reseller key.
- Use Node 24 native TypeScript execution and built-in APIs so the project has no runtime dependencies.
- Bind to `127.0.0.1` by default; deployment requires an authenticated reverse proxy.
