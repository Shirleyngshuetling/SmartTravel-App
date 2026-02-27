# FrontEnd

This document provides an overview of the frontend architecture, how to run the project and how to interpret the UML diagrams.

## Quick Navigation
- [How to use?](#how-to-use)
- [UML](#frontend-uml)
- [References](#references)

## How to use?
### Note:

1. Make sure you have installed native code dependencies [here](https://reactnative.dev/docs/environment-setup#installing-dependencies)
2. Make sure your `node version` is minimum `23`.

### To preview and run the project on your device:

1. Open project folder in <u>Visual Studio Code</u>
2. Run `npm install` in the terminal
3. Run `npx expo start` in the terminal
4. #### iOS (MacOS only) 
   - Press `i` to view on iOS simulator.
   - Or follow the instructions [here](https://docs.expo.dev/workflow/run-on-device/) to run on a physical device.
5. #### Android 
   - Press `a` to view on Android Virtual Device 
   - Or follow the instructions [here](https://docs.expo.dev/workflow/run-on-device/) to run on a physical device.


## Frontend UML
Here is the current UML diagram for our frontend, created by Elizabeth Hickmott (psyeh8) using visual paradigm (see references). 
![Frontend UML diagram](admin_documents/Images/frontend_images/FrontendUML.png)

As our system relies on other parts of the system, we created a UML which doesn't contain the connected dependency arrows. So the architecture can clealy be outlined and be more use friendly.
![Frontend UML diagram 2](admin_documents/Images/frontend_images/FrontEndNoArrow.png)

The main components consist of: Screens, Components, Contexts, Hooks, Settings, Scripts, Utils to provide a front end inteface that the user will interact with. For more information with regards to the individual responsibilies look at: [Guidelines](frontend/docs/GUIDELINES.md)

Note: This is the current frontend architecture in the master branch and is subject to future changes. 

For a clearer picture of the indiviual components of the UML diagram, see below:

### Component UML
![Frontend Component UML diagram](admin_documents/Images/frontend_images/FrontendUMLComponents.png)

This contains the reusable UI features and their dependencies. It illustrates how components rely on shared logic from contexts, hooks, and utility functions to maintain separation between presentation and logic.

### Context UML
![Frontend Context UML diagram](admin_documents/Images/frontend_images/FrontendUMLContext.png)
This contains the shared logic used by multiple screens to enhance user experience. As most features are linked between two or more screens, we believe it was best to combine them into one file to reduce code smells. By looking at the UML, it illustrates how components rely on shared logic from themselves. 

### Hooks UML
![Frontend Hooks UML diagram](admin_documents/Images/frontend_images/FrontendUMLHooks.png)
This file contains a hook which is used for tracking card visibility and interactions. Hooks only rely on utils to help train the ml model.

### Settings UML
![Frontend Settings UML diagram](admin_documents/Images/frontend_images/FrontendUMLsettings.png)

This UML contains the settings from the front end architecture. It doesn't necessairly rely on other components of the system but is a vital component to tailor the user settings to improve their overall experience. This is done through changing currency, distance or temperature units.

### Screens UML
![Frontend Screens UML diagram](admin_documents/Images/frontend_images/FrontendUMLScreens.png)

The screens show the main files for the application and only contain structure and layout. Therefore, any logic is imported from components, utils and context, as seen in the UML diagram.

### Screens UML
![Frontend Scripts UML diagram](admin_documents/Images/frontend_images/FrontendUMLScripts.png)

Scripts do not rely on any other part of the frontend architecture and contain a script that validates SVG files which are not empty and set up documents.  

## References
 Visual Paradigm (2020). Visual Paradigm Online - Suite of Powerful Tools. [online] Visual-paradigm.com. Available at: https://online.visual-paradigm.com.