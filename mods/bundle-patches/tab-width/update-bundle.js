const fs = require('fs');
const path = require('path');

// Usage: node update-bundle.js <path to bundle.js>   (or set BUNDLE_PATH)
// e.g. %LOCALAPPDATA%\Vivaldi\Application\<version>\resources\vivaldi\bundle.js
const BUNDLE_FILE_PATH = process.argv[2] || process.env.BUNDLE_PATH;
if (!BUNDLE_FILE_PATH) {
  console.error('Usage: node update-bundle.js <path to bundle.js>  (or set BUNDLE_PATH)');
  process.exit(1);
}
const SEARCH_PATTERN = /const\s+\w+\s*=\s*180\s*[;,]/;
const REPLACE_PATTERN = (match) => match.replace('180', '300');

// Main function
function updateBundle() {
  try {
    const filePath = path.resolve(BUNDLE_FILE_PATH);

    if (!fs.existsSync(filePath)) {
      console.error(`❌ Error: File not found at ${filePath}`);
      process.exit(1);
    }

    console.log(`📖 Reading file: ${filePath}`);
    const content = fs.readFileSync(filePath, 'utf-8');

    const matches = content.match(SEARCH_PATTERN);
    if (!matches) {
      console.warn('⚠️  No const declarations with value 180 found.');
      process.exit(0);
    }

    const updatedContent = content.replace(SEARCH_PATTERN, REPLACE_PATTERN);

    if (updatedContent === content) {
      console.warn('⚠️  No changes were made.');
      process.exit(0);
    }

    fs.writeFileSync(filePath, updatedContent, 'utf-8');
    console.log(`✅ Successfully updated: 180 → 300`);
    console.log(`📁 File saved: ${filePath}`);
  } catch (error) {
    console.error(`❌ Error: ${error.message}`);
    process.exit(1);
  }
}

updateBundle();
