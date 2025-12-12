# Expresses Frontend – Coding Guidelines

## 1. Project Structure

### Frontend:
- Assets 
  - Images used in the UI
- Components 
  - Reusable UI features
- Context 
  - Shared logic used by multiple screens
- Screens 
  - Main screen components
- Scripts 
  - Utility scripts (e.g., SVG validation)
- Tests 
  - Testing files

### Folder Descriptions

#### **/assets**
- Contains image assets for the user interface.

#### **/components**
- Contains UI features reused across multiple screens.
- Should only be used inside screen files.
- Should not contain screen-specific structure or layout.

#### **/context**
- Contains shared or background logic enhancing user experience.
- Used for features linked between two or more screens.

#### **/screens**
- The main screen files for the application.
- Should only contain structure and layout.
- Logic must be imported from `/components` and `/context`.

#### **/scripts**
- Contains a single script to validate that SVG files are not empty.

---

## 2. Style & Formatting

### 2.1 Language
- Prefer **JavaScript** over TypeScript.
- Use ES module syntax (`import` / `export`).

### 2.2 Code Style
- Use **camelCase** for variables and functions.
- Use **PascalCase** for classes and constructors.
- Avoid abbreviations except well-known ones (`req`, `res`, `db`).
- Do **not** nest components inside render methods.  
  Always separate components into their own files.

### 2.3 Formatting Rules
- Indentation: **4 spaces**
- Maximum line length: **100 characters**
- Always use **semicolons**
- Use **trailing commas** in arrays and objects
- Use **const** for variable declarations unless reassignment is needed

### Design Patterns Used
- State Management Pattern  
- Event Handling Pattern  
- Props Pattern  
- Context Usage Pattern  

---

## 3. Express Conventions

### 3.1 Components
- Contains UI features used across multiple screens.
- These functions/components should only be used in the `/screens` folder.

### 3.2 Context
- Similar to components but used for hidden/shared features.
- Helps connect logic between multiple screens.

### 3.3 Screens
- Contains the four main screen components.
- Only includes structural layout.
- Imports UI logic from `/components` and `/context`.

### 3.4 Scripts
- Contains an SVG validation script ensuring no empty SVG files are used.

---

## 4. Core Files

### `App.js`
- The main application entry point.
- Works as a hub connecting all major folders.
- Implements functions imported from components, screens, and context.

### `GlobalStyles.js`
- Global styling file used across all JavaScript files.

---

## 5. Documentation Standard

### File Header Documentation
```js

/**
 * Description
 * @tag {type} name - Description
 * @returns {type} Description
 * @author [name]
 */
 
React Native Component Documentation:
/**
 * Main component description
 * @param {Object} props - Component props
 * @returns {JSX.Element}
 * @author [name]
 */
 
Important Function Documentation:
/**
 * What the function does
 * @param {string} param - What the param is
 * @returns {type} What it returns
 * @author [name]
 */
 
Inline Comments
// What this loop does