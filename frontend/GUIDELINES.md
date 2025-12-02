Coding guidelines 

These guidelines are for contributing to the expresses frontend of the code. 

1. Project Structure 

/frontend 

/assets -> list of images for the UI 

/components -> load features that appears in some pages 

/context -> for features that linked for more than one screen  

/screens -> codes for the main screens 

/scripts -> to insure that there is no empty svg files 

/tests 

 

2. Style & Formatting 

2.1 Language 

Prefer JavaScript over TypeScript. 

Use import/export for external modules. 

2.2 Code Style 

Use camelCase for variables and functions. 

Use PascalCase for classes and constructors. 

Avoid abbreviations except for well-known ones (e.g. req, res, db). 

2.3 Formatting rules 

Indentation 4 spaces. 

Line length: max 100 characters. 

Use semicolons. 

Trailing commas in objects/arrays. 

Using const to declare variables 

No nested components or getComponent inside render method. Always try to separate the components if possible! 

 

 

Used patterns: 

State Management pattern 

Event handling pattern 

Props pattern 

Context usage pattern 

 

 

3. Express Conventions 

3.1 components 

 

The folder contains main features that appears in the UI, where the main screens implement the codes from this folder. 

These functions can only be used inside screen files. 

 

 

3.2 context 

Similar to components but these files contain hidden features that makes the experience more friendly 

These functions are linked between two screens or more. 

3.3 screens 

Inside this folder the four main screens files appear where they only contain their main structure and implement their features from context and components folders 

3.4 Scripts 

Inside this folder there is only one file that uses functions to validate that when using SVG files check it is not empty. 

4. App.js 

- The main file works as a hub for the other folders  

- this file implements its functions from the above folders using different methods   

4. GlobalStayles.js 

- global file that works as styling file for all JavaScript files   		 

 

 

 