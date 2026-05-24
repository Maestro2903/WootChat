import { createClient } from '@supabase/supabase-js';
import { env } from '../config/env';

// Use service role key to bypass RLS for server-side uploads
const supabase = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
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
