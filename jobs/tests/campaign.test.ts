import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import {
  createCampaign,
  getCampaigns,
  getCampaignById,
  updateCampaign,
  deleteCampaign,
} from '@outreach/core/src/campaignService';

const supabaseUrl = process.env.SUPABASE_URL!;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

function getSupabaseAdmin() {
  return createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const TEST_OWNER_ID = 'test-owner-' + Date.now();

describe('Campaign Service', () => {
  const supabase = getSupabaseAdmin();
  const createdCampaignIds: string[] = [];

  afterAll(async () => {
    // Clean up test campaigns
    for (const id of createdCampaignIds) {
      await supabase.from('campaigns').delete().eq('id', id);
    }
    await supabase.from('leads').delete().eq('owner_id', TEST_OWNER_ID);
  });

  it('createCampaign creates a campaign with defaults', async () => {
    const campaign = await createCampaign(TEST_OWNER_ID, {
      name: 'Test Campaign ' + Date.now(),
      messageTemplate: 'Hello {{businessName}}',
    });

    createdCampaignIds.push(campaign.id);

    expect(campaign).toHaveProperty('id');
    expect(campaign.name).toContain('Test Campaign');
    expect(campaign.status).toBe('draft');
    expect(campaign.dailyLimit).toBe(30);
    expect(campaign.minDelay).toBe(45);
    expect(campaign.maxDelay).toBe(180);
    expect(campaign.messageTemplate).toBe('Hello {{businessName}}');
  });

  it('createCampaign accepts custom limits', async () => {
    const campaign = await createCampaign(TEST_OWNER_ID, {
      name: 'Custom Limits ' + Date.now(),
      messageTemplate: 'Test',
      dailyLimit: 100,
      minDelay: 10,
      maxDelay: 60,
    });

    createdCampaignIds.push(campaign.id);

    expect(campaign.dailyLimit).toBe(100);
    expect(campaign.minDelay).toBe(10);
    expect(campaign.maxDelay).toBe(60);
  });

  it('getCampaigns returns campaigns for owner', async () => {
    const campaigns = await getCampaigns(TEST_OWNER_ID);
    expect(Array.isArray(campaigns)).toBe(true);
    expect(campaigns.length).toBeGreaterThanOrEqual(2);

    const campaign = campaigns.find((c: any) => createdCampaignIds.includes(c.id));
    expect(campaign).toBeDefined();
    expect(campaign).toHaveProperty('leadStats');
    expect(campaign.leadStats).toHaveProperty('total');
  });

  it('getCampaignById returns campaign with leads and steps', async () => {
    const created = await createCampaign(TEST_OWNER_ID, {
      name: 'Detail Test ' + Date.now(),
      messageTemplate: 'Test detail',
    });
    createdCampaignIds.push(created.id);

    const campaign = await getCampaignById(created.id, TEST_OWNER_ID);
    expect(campaign).toHaveProperty('id', created.id);
    expect(campaign).toHaveProperty('leads');
    expect(Array.isArray(campaign.leads)).toBe(true);
    expect(campaign).toHaveProperty('steps');
    expect(Array.isArray(campaign.steps)).toBe(true);
    expect(campaign).toHaveProperty('leadStats');
  });

  it('updateCampaign updates campaign fields', async () => {
    const created = await createCampaign(TEST_OWNER_ID, {
      name: 'Update Test ' + Date.now(),
      messageTemplate: 'Original',
    });
    createdCampaignIds.push(created.id);

    const updated = await updateCampaign(created.id, TEST_OWNER_ID, {
      name: 'Updated Name',
      messageTemplate: 'Updated message',
    });

    expect(updated.name).toBe('Updated Name');
    expect(updated.messageTemplate).toBe('Updated message');
  });

  it('updateCampaign throws for non-existent campaign', async () => {
    await expect(
      updateCampaign('00000000-0000-0000-0000-000000000000', TEST_OWNER_ID, { name: 'X' })
    ).rejects.toThrow('Campaign not found');
  });

  it('deleteCampaign removes campaign', async () => {
    const created = await createCampaign(TEST_OWNER_ID, {
      name: 'Delete Test ' + Date.now(),
      messageTemplate: 'Test',
    });

    const result = await deleteCampaign(created.id, TEST_OWNER_ID);
    expect(result.deleted).toBe(true);

    // Verify it's gone
    const { data } = await supabase.from('campaigns').select('id').eq('id', created.id).single();
    expect(data).toBeNull();
  });
});
