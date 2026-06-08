import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { createCampaign, deleteCampaign } from '@outreach/core/src/campaignService';

const supabaseUrl = process.env.SUPABASE_URL!;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

function getSupabaseAdmin() {
  return createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const TEST_OWNER_ID = 'test-lead-owner-' + Date.now();

describe('Lead Operations', () => {
  const supabase = getSupabaseAdmin();
  let testCampaignId: string;

  beforeAll(async () => {
    const campaign = await createCampaign(TEST_OWNER_ID, {
      name: 'Lead Test Campaign ' + Date.now(),
      messageTemplate: 'Hello {{businessName}}',
    });
    testCampaignId = campaign.id;
  });

  afterAll(async () => {
    await supabase.from('leads').delete().eq('campaign_id', testCampaignId);
    await deleteCampaign(testCampaignId, TEST_OWNER_ID);
  });

  it('can insert a lead with valid phone', async () => {
    const { data, error } = await supabase
      .from('leads')
      .insert({
        campaign_id: testCampaignId,
        owner_id: TEST_OWNER_ID,
        business_name: 'Acme Corp',
        phone_number: '+14155552671',
        status: 'pending',
      })
      .select()
      .single();

    expect(error).toBeNull();
    expect(data).not.toBeNull();
    expect(data!.business_name).toBe('Acme Corp');
    expect(data!.phone_number).toBe('+14155552671');
    expect(data!.status).toBe('pending');
  });

  it('enforces unique phone per campaign', async () => {
    const phone = '+14155552000';
    await supabase.from('leads').insert({
      campaign_id: testCampaignId,
      owner_id: TEST_OWNER_ID,
      business_name: 'First',
      phone_number: phone,
      status: 'pending',
    });

    const { error } = await supabase.from('leads').insert({
      campaign_id: testCampaignId,
      owner_id: TEST_OWNER_ID,
      business_name: 'Duplicate',
      phone_number: phone,
      status: 'pending',
    });

    expect(error).not.toBeNull();
    expect(error!.code).toBe('23505'); // unique violation
  });
});
