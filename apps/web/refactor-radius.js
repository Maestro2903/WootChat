const fs = require('fs');
const path = require('path');

const directoryPath = path.join(__dirname, 'src');

const replacements = [
  // Hardcoded pixel values in tailwind classes
  { regex: /rounded-\[4px\]/g, replacement: 'rounded-xs' },
  { regex: /rounded-\[6px\]/g, replacement: 'rounded-sm' },
  { regex: /rounded-\[8px\]/g, replacement: 'rounded-md' },
  { regex: /rounded-\[10px\]/g, replacement: 'rounded-lg' },
  { regex: /rounded-\[12px\]/g, replacement: 'rounded-lg' },
  { regex: /rounded-\[16px\]/g, replacement: 'rounded-xl' },
  { regex: /rounded-\[20px\]/g, replacement: 'rounded-xl' }, // Standardizing to xl
  { regex: /rounded-\[24px\]/g, replacement: 'rounded-2xl' },
  { regex: /rounded-\[var\(--radius\)\]/g, replacement: 'rounded-md' },
  { regex: /rounded-\[var\(--radius-md\)\]/g, replacement: 'rounded-md' },
];

function processDirectory(dir) {
  const files = fs.readdirSync(dir);
  for (const file of files) {
    const fullPath = path.join(dir, file);
    if (fs.statSync(fullPath).isDirectory()) {
      processDirectory(fullPath);
    } else if (fullPath.endsWith('.tsx') || fullPath.endsWith('.ts') || fullPath.endsWith('.css') || fullPath.endsWith('.js') || fullPath.endsWith('.jsx')) {
      let content = fs.readFileSync(fullPath, 'utf8');
      let modified = content;
      
      for (const rule of replacements) {
        modified = modified.replace(rule.regex, rule.replacement);
      }
      
      if (content !== modified) {
        fs.writeFileSync(fullPath, modified, 'utf8');
        console.log(`Updated: ${fullPath}`);
      }
    }
  }
}

processDirectory(directoryPath);
console.log('Refactor complete!');
