# Backend Documentation

This document provides a short overview of the backend documentation and where to find detailed references.

Files

- [ENDPOINTS.md](./ENDPOINTS.md) — API reference listing available endpoints, routes, required inputs, and expected outputs. Start here to see what the backend exposes to clients.
- [GUIDELINES.md](../GUIDELINES.md) — Development and coding guidelines for the backend (conventions, style, testing, deployment notes).

Quick links

- API reference: [ENDPOINTS.md](./ENDPOINTS.md)
- Backend guidelines: [GUIDELINES.md](../GUIDELINES.md)

How to use

1. Read `ENDPOINTS.md` to understand available endpoints, required parameters, and response shapes.
2. Consult `GUIDELINES.md` for contribution rules, linting, and testing practices before making changes.

Generating docs (optional)

If you want to generate HTML documentation from source JSDoc comments, install `jsdoc` and run it against `backend/src`:

```bash
npm install -g jsdoc
jsdoc -c jsdoc.json -r backend/src -d docs/api
```

Adjust the command for your environment and any project-specific `jsdoc` configuration.

If you'd like, I can add example request/response payloads into `ENDPOINTS.md` or wire up a generated HTML site for the API docs.
