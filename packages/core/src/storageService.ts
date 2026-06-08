import { createClient } from '@supabase/supabase-js';
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || '';
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

// Use service role key to bypass RLS for server-side uploads
const supabase = createClient(supabaseUrl, supabaseServiceKey, {
  auth: { persistSession: false },
});

export async function uploadMedia(fileBuffer: Buffer, fileName: string, mimeType: string, ownerId: string): Promise<string> {
  const filePath = `${ownerId}/${Date.now()}-${fileName}`;

  const { data, error } = await supabase.storage
    .from('media') // Assuming 'media' is the bucket name
    .upload(filePath, fileBuffer, {
      contentType: mimeType,
      upsert: false,
    });

  if (error) {
    throw new Error(`Supabase upload failed: ${error.message}`);
  }

  // Get public URL
  const { data: publicUrlData } = supabase.storage
    .from('media')
    .getPublicUrl(filePath);

  return publicUrlData.publicUrl;
}
