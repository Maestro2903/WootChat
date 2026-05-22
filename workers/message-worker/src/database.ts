import { getSupabaseAdmin } from './supabase';

export async function checkDatabaseConnection(retries = 5, delay = 2000) {
  for (let i = 0; i < retries; i++) {
    try {
      const supabase = getSupabaseAdmin();
      if (!supabase) throw new Error('Supabase client not initialized');
      
      const { error } = await supabase.from('campaigns').select('id').limit(1);
      if (error) throw error;

      console.log('[Worker Database] Connected to Supabase successfully.');
      return;
    } catch (err) {
      console.error(`[Worker Database] Connection failed (Attempt ${i + 1}/${retries}):`, err);
      if (i === retries - 1) throw err;
      await new Promise(res => setTimeout(res, delay));
    }
  }
}
