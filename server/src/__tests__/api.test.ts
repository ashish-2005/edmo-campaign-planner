import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { createDatabase } from '../db.js';
import { TemplateTextGenerator } from '../generator/template.js';

function setup() {
  const db = createDatabase(':memory:');
  const app = createApp({ db, generator: new TemplateTextGenerator() });
  return { app, db };
}

async function login(app: ReturnType<typeof createApp>, email: string) {
  const res = await request(app)
    .post('/api/auth/login')
    .send({ email, password: 'password123' });
  expect(res.status).toBe(200);
  return res.body.token as string;
}

const sampleBrief = {
  eventType: 'Virtual Webinar',
  program: 'Online MBA',
  title: 'Online MBA Live Info Session',
  dateTime: '2027-01-14 6:00 PM EST',
  audience: 'Mid-career professionals with 3+ years of experience',
  registrationGoal: 120,
  paidBudget: 4000,
};

describe('EDMO 360 Campaign Planner API', () => {
  let app: ReturnType<typeof createApp>;
  let marketingToken: string;
  let advisorToken: string;

  beforeEach(async () => {
    const ctx = setup();
    app = ctx.app;
    marketingToken = await login(app, 'maya.patel@example.edu');
    advisorToken = await login(app, 'jordan.lee@example.edu');
  });

  it('rejects unauthenticated access to planner endpoints with 401', async () => {
    const res = await request(app).get('/api/campaigns');
    expect(res.status).toBe(401);
  });

  it('blocks Admissions Advisor from accessing planner APIs with 403', async () => {
    const listRes = await request(app)
      .get('/api/campaigns')
      .set('Authorization', `Bearer ${advisorToken}`);
    expect(listRes.status).toBe(403);

    const createRes = await request(app)
      .post('/api/campaigns')
      .set('Authorization', `Bearer ${advisorToken}`)
      .send(sampleBrief);
    expect(createRes.status).toBe(403);

    const auditRes = await request(app)
      .get('/api/audit-logs')
      .set('Authorization', `Bearer ${advisorToken}`);
    expect(auditRes.status).toBe(403);
  });

  it('generates 4 to 6 recommendations and blocks plan approval when none are selected', async () => {
    const createRes = await request(app)
      .post('/api/campaigns')
      .set('Authorization', `Bearer ${marketingToken}`)
      .send(sampleBrief);
    expect(createRes.status).toBe(201);
    const campaignId = createRes.body.campaign.id as number;

    const genRes = await request(app)
      .post(`/api/campaigns/${campaignId}/recommendations/generate`)
      .set('Authorization', `Bearer ${marketingToken}`);
    expect(genRes.status).toBe(200);
    expect(genRes.body.recommendations.length).toBeGreaterThanOrEqual(4);
    expect(genRes.body.recommendations.length).toBeLessThanOrEqual(6);

    // Unselect all options
    for (const rec of genRes.body.recommendations) {
      await request(app)
        .patch(`/api/campaigns/${campaignId}/recommendations/${rec.id}`)
        .set('Authorization', `Bearer ${marketingToken}`)
        .send({ selected: false });
    }

    const approvePlanRes = await request(app)
      .post(`/api/campaigns/${campaignId}/approve-plan`)
      .set('Authorization', `Bearer ${marketingToken}`);
    expect(approvePlanRes.status).toBe(400);
  });

  it('blocks approval when Google Search headline exceeds 30 characters', async () => {
    const campaignId = await createPlanWithAssets(app, marketingToken);
    const detail = await getCampaign(app, marketingToken, campaignId);
    const googleAsset = detail.assets.find((a: { channel: string }) => a.channel === 'google_search');
    expect(googleAsset).toBeDefined();

    await request(app)
      .patch(`/api/campaigns/${campaignId}/assets/${googleAsset.id}`)
      .set('Authorization', `Bearer ${marketingToken}`)
      .send({
        content: {
          headline: 'This Google Headline Is Definitely Way Too Long',
          description: 'Valid short description.',
          cta: 'Register',
        },
      });

    const approveRes = await request(app)
      .post(`/api/campaigns/${campaignId}/assets/${googleAsset.id}/approve`)
      .set('Authorization', `Bearer ${marketingToken}`);
    expect(approveRes.status).toBe(422);
    expect(approveRes.body.issues.some((i: { code: string }) => i.code === 'HEADLINE_TOO_LONG')).toBe(
      true
    );
  });

  it('blocks approval when Google Search description exceeds 90 characters', async () => {
    const campaignId = await createPlanWithAssets(app, marketingToken);
    const detail = await getCampaign(app, marketingToken, campaignId);
    const googleAsset = detail.assets.find((a: { channel: string }) => a.channel === 'google_search');

    await request(app)
      .patch(`/api/campaigns/${campaignId}/assets/${googleAsset.id}`)
      .set('Authorization', `Bearer ${marketingToken}`)
      .send({
        content: {
          headline: 'Online MBA Info Event',
          description:
            'This description is intentionally much longer than ninety characters so that the server-side validation check rejects it.',
          cta: 'Register',
        },
      });

    const approveRes = await request(app)
      .post(`/api/campaigns/${campaignId}/assets/${googleAsset.id}/approve`)
      .set('Authorization', `Bearer ${marketingToken}`);
    expect(approveRes.status).toBe(422);
    expect(
      approveRes.body.issues.some((i: { code: string }) => i.code === 'DESCRIPTION_TOO_LONG')
    ).toBe(true);
  });

  it('blocks approval when text promises admission or outcomes', async () => {
    const campaignId = await createPlanWithAssets(app, marketingToken);
    const detail = await getCampaign(app, marketingToken, campaignId);
    const landingPage = detail.assets.find((a: { kind: string }) => a.kind === 'landing_page');

    await request(app)
      .patch(`/api/campaigns/${campaignId}/assets/${landingPage.id}`)
      .set('Authorization', `Bearer ${marketingToken}`)
      .send({
        content: {
          headline: 'Guaranteed admission when you attend this session!',
          subheadline: '100% job placement after graduation.',
          body: 'Join Connected University.',
          cta: 'Register',
        },
      });

    const approveRes = await request(app)
      .post(`/api/campaigns/${campaignId}/assets/${landingPage.id}/approve`)
      .set('Authorization', `Bearer ${marketingToken}`);
    expect(approveRes.status).toBe(422);
    expect(approveRes.body.issues.some((i: { code: string }) => i.code === 'FORBIDDEN_PROMISE')).toBe(
      true
    );
  });

  it('blocks approval when registration form has no email-consent field', async () => {
    const campaignId = await createPlanWithAssets(app, marketingToken);
    const detail = await getCampaign(app, marketingToken, campaignId);
    const formAsset = detail.assets.find((a: { kind: string }) => a.kind === 'registration_form');

    await request(app)
      .patch(`/api/campaigns/${campaignId}/assets/${formAsset.id}`)
      .set('Authorization', `Bearer ${marketingToken}`)
      .send({
        content: {
          headline: 'Register Now',
          description: 'Sign up for the webinar.',
          cta: 'Submit',
          fields: [
            { name: 'firstName', label: 'First Name', type: 'text', required: true },
            { name: 'email', label: 'Email', type: 'email', required: true },
          ],
        },
      });

    const approveRes = await request(app)
      .post(`/api/campaigns/${campaignId}/assets/${formAsset.id}/approve`)
      .set('Authorization', `Bearer ${marketingToken}`);
    expect(approveRes.status).toBe(422);
    expect(
      approveRes.body.issues.some((i: { code: string }) => i.code === 'MISSING_EMAIL_CONSENT')
    ).toBe(true);
  });

  it('blocks launch until every asset is approved, then launches and logs audit trail', async () => {
    const campaignId = await createPlanWithAssets(app, marketingToken);

    // Attempt launch before approving assets
    const earlyLaunch = await request(app)
      .post(`/api/campaigns/${campaignId}/launch`)
      .set('Authorization', `Bearer ${marketingToken}`);
    expect(earlyLaunch.status).toBe(409);

    // Approve all assets
    const detail = await getCampaign(app, marketingToken, campaignId);
    for (const asset of detail.assets) {
      const approveRes = await request(app)
        .post(`/api/campaigns/${campaignId}/assets/${asset.id}/approve`)
        .set('Authorization', `Bearer ${marketingToken}`);
      expect(approveRes.status).toBe(200);
    }

    // Launch should now succeed
    const launchRes = await request(app)
      .post(`/api/campaigns/${campaignId}/launch`)
      .set('Authorization', `Bearer ${marketingToken}`);
    expect(launchRes.status).toBe(200);
    expect(launchRes.body.campaign.status).toBe('launched');
    expect(launchRes.body.launchedAssets.length).toBe(detail.assets.length);

    // Audit log contains approvals and launch
    const auditRes = await request(app)
      .get('/api/audit-logs')
      .set('Authorization', `Bearer ${marketingToken}`);
    expect(auditRes.status).toBe(200);
    const actions = auditRes.body.auditLogs.map((l: { action: string }) => l.action);
    expect(actions).toContain('asset_approved');
    expect(actions).toContain('campaign_launched');
  });

  it('resets an approved asset back to draft when edited', async () => {
    const campaignId = await createPlanWithAssets(app, marketingToken);
    const detail = await getCampaign(app, marketingToken, campaignId);
    const metaAsset = detail.assets.find((a: { channel: string }) => a.channel === 'meta');

    const approveRes = await request(app)
      .post(`/api/campaigns/${campaignId}/assets/${metaAsset.id}/approve`)
      .set('Authorization', `Bearer ${marketingToken}`);
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.asset.status).toBe('approved');

    const editRes = await request(app)
      .patch(`/api/campaigns/${campaignId}/assets/${metaAsset.id}`)
      .set('Authorization', `Bearer ${marketingToken}`)
      .send({
        content: {
          headline: 'Updated Meta Headline',
          description: 'Join Connected University live for our upcoming Online MBA webinar.',
          cta: 'Save Seat',
        },
      });
    expect(editRes.status).toBe(200);
    expect(editRes.body.asset.status).toBe('draft');
  });
});

async function createPlanWithAssets(
  app: ReturnType<typeof createApp>,
  token: string
): Promise<number> {
  const createRes = await request(app)
    .post('/api/campaigns')
    .set('Authorization', `Bearer ${token}`)
    .send(sampleBrief);
  const campaignId = createRes.body.campaign.id as number;

  await request(app)
    .post(`/api/campaigns/${campaignId}/recommendations/generate`)
    .set('Authorization', `Bearer ${token}`);

  const approvePlanRes = await request(app)
    .post(`/api/campaigns/${campaignId}/approve-plan`)
    .set('Authorization', `Bearer ${token}`);
  expect(approvePlanRes.status).toBe(200);

  return campaignId;
}

async function getCampaign(
  app: ReturnType<typeof createApp>,
  token: string,
  campaignId: number
) {
  const res = await request(app)
    .get(`/api/campaigns/${campaignId}`)
    .set('Authorization', `Bearer ${token}`);
  expect(res.status).toBe(200);
  return res.body;
}
