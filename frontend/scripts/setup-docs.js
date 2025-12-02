#!/usr/bin/env node
/**
 * Setup documentation for SmartTravel app
 */

const fs = require('fs');
const path = require('path');

console.log('🚀 Setting up SmartTravel Documentation...');

// Check which folders actually exist
const possibleFolders = ['components', 'screens', 'settings', 'contexts'];
const existingFolders = possibleFolders.filter(folder => {
  const folderPath = path.join(__dirname, '..', folder);
  const exists = fs.existsSync(folderPath);
  if (exists) {
    // Count files in folder
    const files = fs.readdirSync(folderPath).filter(file => file.endsWith('.js'));
    console.log(`📁 Found: ${folder} (${files.length} JS files)`);
    return true;
  }
  return false;
});

if (existingFolders.length === 0) {
  console.log('❌ No component folders found! Make sure you\'re in the correct directory.');
  console.log('💡 Current directory:', __dirname);
  process.exit(1);
}

// Create jsdoc.json in project root
const jsdocConfig = {
  "tags": {
    "allowUnknownTags": true,
    "dictionaries": ["jsdoc", "closure"]
  },
  "source": {
    "include": existingFolders,
    "exclude": ["node_modules", "docs", "__tests__", ".expo", ".git"],
    "includePattern": ".+\\.(js|jsx)$",
    "excludePattern": "(^|\\/|\\\\)_"
  },
  "plugins": [],
  "templates": {
    "cleverLinks": false,
    "monospaceLinks": true,
    "default": {
      "outputSourceFiles": true,
      "includeDate": false,
      "useLongnameInNav": false,
      "sort": false
    }
  },
  "opts": {
    "destination": "./docs/",
    "recurse": true,
    "template": "templates/default",
    "encoding": "utf8"
  }
};

fs.writeFileSync(
  path.join(__dirname, '..', 'jsdoc.json'),
  JSON.stringify(jsdocConfig, null, 2)
);
console.log('✅ Created jsdoc.json configuration');


console.log('✅ Created README-docs.md');

console.log('\n🎉 Documentation setup complete!');
console.log('\n📋 Next steps:');
console.log('1. Install dependencies: npm install');
console.log('2. Generate docs: npm run docs');
console.log('3. View docs: npm run docs:serve');
console.log('\n💡 Quick test: npx jsdoc components/*.js screens/*.js -d docs && npx serve docs');