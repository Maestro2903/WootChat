const { execSync } = require('child_process');
const cwd = '/Users/shreeshanthr/Developer/out';

try {
  console.log('=== Building Frontend ===');
  execSync('npx next build', { cwd: cwd + '/apps/frontend', stdio: 'inherit' });
  
  console.log('\n✅ Frontend build completed successfully!');
} catch (err) {
  console.error('Build failed:', err.message);
  process.exit(1);
}
