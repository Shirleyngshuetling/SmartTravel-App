# Couding guidelines
These guidelines are for contributing to the expressjs backend of the code.

## 1. Project Structure
```
/src
	/routes -> route definitions
	/controllers -> route handlers & business logic
	/middleware -> custom middleware functions
	/services -> reusble application services
	/utils -> helper utilities (e.g. for databases)
/tests
```

## 2. Style & Formatting
### 2.1 Language
- Prefer JavaScript over TypeScript.
- Use `import/export` for external modules.
### 2.2 Code Style
- Use **camelCase** for variables and functions.
- Use PascalCase for classes and constructors.
- Avoid abbreviations except for well-known ones (e.g. `req`, `res`, `db`).
### 2.3 Formatting rules
- Indentation **4 spaces**.
- Line length: **max 100 characters**.
- Use semicolons.
- Trailing commas in objects/arrays.

## 3. Express Conventions
### 3.1 Routes
- Use the `router` object, never attach routes directly to `app` inside module files
- Group routes by domain (e.g., `/auth`, `/feed`)
- Avoid deep nesting

### 3.2 Controllers
- A controller function should:
	- Validate inputs
	- Call a service function
	- Send a response
- Must **never** contain database logic

### 3.3 Middleware
- Keep middleware pure and reusable
- Order should be explicit in the main server file

## 4. Logging
- Never use console.log in production code

