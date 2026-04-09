# Backend Documentation

This document provides a short overview of the backend documentation and where to find detailed references.

Files

- [ENDPOINTS.md](./ENDPOINTS.md) - API reference listing available endpoints, routes, required inputs, and expected outputs. Start here to see what the backend exposes to clients.
- [ANALYTICS_EVENT_ENDPOINT.md](./ANALYTICS_EVENT_ENDPOINT.md) - Detailed documentation for the `PUT /api/interactions/event` endpoint (Explore-page and itinerary analytics, 26 event types, MongoDB `user_events` collection).
- [GUIDELINES.md](./GUIDELINES.md) - Development and coding guidelines for the backend (conventions, style, testing, deployment notes).

Quick links

- API reference: [ENDPOINTS.md](./ENDPOINTS.md)
- Backend guidelines: [GUIDELINES.md](./GUIDELINES.md)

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
 
Generate API docs (recommended)

From the `backend/` directory you can run the locally-installed jsdoc via npm scripts. This repository includes `backend/jsdoc.json` and a `docs/api` output directory in the backend:

```bash
# install locally (recommended)
npm install --save-dev jsdoc

# generate docs using the configured jsdoc.json
npm run docs
```

If `npm run docs` fails, the common fixes are:
- Ensure `backend/jsdoc.json` exists and points to `src` as the included folder.
- Install `jsdoc` as a dev dependency (see command above) instead of relying on a global install.
- If you want me to run this for you, I can install `jsdoc` and generate the docs locally.

## UML's:
Here is the current Ml diagram for our backend, created by Elizabeth Hickmott using Visual Paradigm.

![Backend UML diagram](../../admin_documents/Images/Backend_images/BackendUML.png)

The main components consist of: Controllers, routers, services, clients, middleware, utils to provide authentication, user management and ancillary services such as email and token management. The UML covers the majority of the internal server components, API endpoints and the general overall structure of the backend architecture. This diagram does not include any other components such as the front end, in which the backend supports. 

Note: This is the current backend architecture in the master branch and is subject to future changes. 

For a clearer picture of the indiviual components of the UML diagram, see below:

### Client UML
The client component does not rely on any other components in the backend but others rely on it. This is because it imports it's logic from axios (external service).

### Controller UML
This UML highlights what the controller component relies on in the backend architecture, i.e. clients and services.
![Backend Controller UML diagram](../../admin_documents/Images/Backend_images/ControllerUML.png)

### Middlware UML
This UML highlights what the middleware component relies on in the backend architecture, i.e. utils and jsonwebtoken
![Backend Middleware UML diagram](../../admin_documents/Images/Backend_images/MiddlewareUML.png)

### Routes UML
This UML highlights what the routes component relies on in the backend architecture, i.e. controllers
![Backend Routes UML diagram](../../admin_documents/Images/Backend_images/RoutesUML.png)

### Services UML
This UML highlights what the services component relies on in the backend architecture, i.e. clients and utils. 
![Backend Services UML diagram](../../admin_documents/Images/Backend_images/ServicesUML.png)

### Utils UML
This UML highlights what the services component relies on in the backend architecture, i.e. itself. It acts more as a reliant for other components rather than relying on anything else.
![Backend Services UML diagram](../../admin_documents/Images/Backend_images/UtilsUML.png)

### Index.js UML
This UML highlights what the index component relies on in the backend architecture, i.e. routes, utils and middlware
![Backend Services UML diagram](../../admin_documents/Images/Backend_images/IndexUML.png)
