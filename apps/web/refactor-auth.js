const fs = require('fs');
const path = require('path');

const directoryPath = path.join(__dirname, 'src', 'app', 'api');

function processDirectory(dir) {
  const files = fs.readdirSync(dir);
  for (const file of files) {
    const fullPath = path.join(dir, file);
    if (fs.statSync(fullPath).isDirectory()) {
      processDirectory(fullPath);
    } else if (fullPath.endsWith('.ts') || fullPath.endsWith('.tsx')) {
      let content = fs.readFileSync(fullPath, 'utf8');
      let modified = content;
      
      if (!modified.includes('supabase.auth.getUser()')) continue;

      // Replace import
      modified = modified.replace(
        /import { createClient } from "(@\/utils\/supabase\/server)";/,
        'import { getClerkSupabaseClient } from "$1";\nimport { auth } from "@clerk/nextjs/server";'
      );

      // We might have multiple variations of `createClient(cookieStore)`
      // Instead of complex regex, let's just replace the exact lines that fetch user.
      
      // Variation 1: const { data: { user }, error: authError } = await supabase.auth.getUser();
      modified = modified.replace(
        /const cookieStore = await cookies\(\);\n\s*const supabase = await createClient\(cookieStore\);\n\s*const \{ data: \{ user \}, error: authError \} = await supabase\.auth\.getUser\(\);/g,
        'const { userId } = await auth();\n  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });\n  const user = { id: userId };\n  const supabase = await getClerkSupabaseClient();\n  const authError = null;'
      );

      // Variation 2: const { data: { user }, error } = await supabase.auth.getUser();
      modified = modified.replace(
        /const cookieStore = await cookies\(\);\n\s*const supabase = await createClient\(cookieStore\);\n\s*const \{ data: \{ user \}, error \} = await supabase\.auth\.getUser\(\);/g,
        'const { userId } = await auth();\n  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });\n  const user = { id: userId };\n  const supabase = await getClerkSupabaseClient();\n  const error = null;'
      );

      // Variation 3: const { data } = await supabase.auth.getUser(); (used in evolution/stream and messages/send)
      modified = modified.replace(
        /const cookieStore = await cookies\(\);\n\s*const supabase = await createClient\(cookieStore\);\n\s*const \{ data \} = await supabase\.auth\.getUser\(\);/g,
        'const { userId } = await auth();\n  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });\n  const data = { user: { id: userId } };\n  const supabase = await getClerkSupabaseClient();'
      );

      // Variation 4: const { data, error } = await supabase.auth.getUser();
      modified = modified.replace(
        /const cookieStore = await cookies\(\);\n\s*const supabase = await createClient\(cookieStore\);\n\s*const \{ data, error \} = await supabase\.auth\.getUser\(\);/g,
        'const { userId } = await auth();\n  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });\n  const data = { user: { id: userId } };\n  const supabase = await getClerkSupabaseClient();\n  const error = null;'
      );
      
      // Clean up unused cookies import if it's not used anywhere else
      if (modified.includes('import { cookies } from "next/headers";') && !modified.includes('await cookies()')) {
        modified = modified.replace(/import { cookies } from "next\/headers";\n/g, '');
      }

      if (content !== modified) {
        fs.writeFileSync(fullPath, modified, 'utf8');
        console.log(`Updated: ${fullPath}`);
      } else {
        console.log(`Failed to match regex in: ${fullPath}`);
      }
    }
  }
}

processDirectory(directoryPath);
console.log('Refactor complete!');
