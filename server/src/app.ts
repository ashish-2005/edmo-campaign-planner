import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import type Database from 'better-sqlite3';
import { createDatabase, logAudit } from './db.js';
import { requireAuth, requireMarketing, signToken, type AuthRequest } from './auth.js';
import { runAssetChecks } from './checks.js';
import { createTextGenerator, type TextGenerator } from './generator/index.js';
import type {
  Asset,
  AssetContent,
  Campaign,
  CampaignBrief,
  ChannelType,
  Recommendation,
  User,
} from './types.js';

const briefSchema = z.object({
  eventType: z.string().min(1).max(100),
  program: z.string().min(1).max(150),
  title: z.string().min(1).max(200),
  dateTime: z.string().min(1).max(100),
  audience: z.string().min(1).max(300),
  registrationGoal: z.coerce.number().int().positive(),
  paidBudget: z.coerce.number().nonnegative(),
});

const recommendationUpdateSchema = z.object({
  budget: z.coerce.number().nonnegative().optional(),
  selected: z.boolean().optional(),
  costPerRegistration: z.coerce.number().positive().optional(),
});

const assetUpdateSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  content: z.record(z.string(), z.unknown()),
});

function mapCampaign(row: Record<string, unknown>): Campaign {
  return {
    id: row.id as number,
    eventType: row.event_type as string,
    program: row.program as string,
    title: row.title as string,
    dateTime: row.date_time as string,
    audience: row.audience as string,
    registrationGoal: row.registration_goal as number,
    paidBudget: row.paid_budget as number,
    status: row.status as Campaign['status'],
    createdBy: row.created_by as number,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
    launchedAt: (row.launched_at as string | null) ?? null,
  };
}

function mapRecommendation(row: Record<string, unknown>): Recommendation {
  const budget = Number(row.budget);
  const cpr = Number(row.cost_per_registration);
  return {
    id: row.id as number,
    campaignId: row.campaign_id as number,
    channel: row.channel as ChannelType,
    label: row.label as string,
    audience: row.audience as string,
    reason: row.reason as string,
    budget,
    costPerRegistration: cpr,
    estimatedRegistrations: cpr > 0 ? Math.floor(budget / cpr) : 0,
    selected: Boolean(row.selected),
  };
}

function mapAsset(row: Record<string, unknown>): Asset & { issues: ReturnType<typeof runAssetChecks> } {
  const content = JSON.parse(row.content_json as string) as AssetContent;
  const kind = row.kind as Asset['kind'];
  const channel = (row.channel as ChannelType | null) ?? null;
  return {
    id: row.id as number,
    campaignId: row.campaign_id as number,
    recommendationId: (row.recommendation_id as number | null) ?? null,
    channel,
    kind,
    title: row.title as string,
    content,
    status: row.status as Asset['status'],
    provider: row.provider as string,
    version: row.version as number,
    updatedAt: row.updated_at as string,
    approvedAt: (row.approved_at as string | null) ?? null,
    approvedBy: (row.approved_by as number | null) ?? null,
    issues: runAssetChecks(kind, channel, content),
  };
}

export function createApp(options?: { db?: Database.Database; generator?: TextGenerator }) {
  const db = options?.db ?? createDatabase();
  const generator = options?.generator ?? createTextGenerator();

  const app = express();
  app.use(cors());
  app.use(express.json());

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, generator: generator.name });
  });

  // Auth routes
  app.post('/api/auth/login', (req, res) => {
    const parsed = z
      .object({ email: z.string().email(), password: z.string().min(1) })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid email and password are required' });
      return;
    }
    const row = db
      .prepare('SELECT id, email, name, role, password_hash FROM users WHERE email = ?')
      .get(parsed.data.email.toLowerCase()) as
      | (User & { password_hash: string })
      | undefined;
    if (!row || !bcrypt.compareSync(parsed.data.password, row.password_hash)) {
      res.status(401).json({ error: 'Invalid credentials' });
      return;
    }
    const user: User = { id: row.id, email: row.email, name: row.name, role: row.role };
    const token = signToken(user);
    res.json({ token, user });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthRequest, res) => {
    res.json({ user: req.user, generator: generator.name });
  });

  // All campaign planner endpoints require Marketing role
  app.use('/api/campaigns', requireAuth, requireMarketing);
  app.use('/api/audit-logs', requireAuth, requireMarketing);

  // List campaigns
  app.get('/api/campaigns', (_req, res) => {
    const rows = db
      .prepare('SELECT * FROM campaigns ORDER BY id DESC')
      .all() as Array<Record<string, unknown>>;
    res.json({ campaigns: rows.map(mapCampaign) });
  });

  // Get single campaign with recommendations, assets, and audit logs
  app.get('/api/campaigns/:id', (req, res) => {
    const campaignId = Number(req.params.id);
    const campaignRow = db
      .prepare('SELECT * FROM campaigns WHERE id = ?')
      .get(campaignId) as Record<string, unknown> | undefined;
    if (!campaignRow) {
      res.status(404).json({ error: 'Campaign not found' });
      return;
    }
    const recRows = db
      .prepare('SELECT * FROM recommendations WHERE campaign_id = ? ORDER BY id ASC')
      .all(campaignId) as Array<Record<string, unknown>>;
    const assetRows = db
      .prepare('SELECT * FROM assets WHERE campaign_id = ? ORDER BY id ASC')
      .all(campaignId) as Array<Record<string, unknown>>;
    const auditRows = db
      .prepare('SELECT * FROM audit_logs WHERE campaign_id = ? ORDER BY id DESC')
      .all(campaignId);

    res.json({
      campaign: mapCampaign(campaignRow),
      recommendations: recRows.map(mapRecommendation),
      assets: assetRows.map(mapAsset),
      auditLogs: auditRows,
    });
  });

  // 1. Create Brief
  app.post('/api/campaigns', (req: AuthRequest, res) => {
    const parsed = briefSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid campaign brief', details: parsed.error.flatten() });
      return;
    }
    const b = parsed.data;
    const result = db
      .prepare(`
        INSERT INTO campaigns (event_type, program, title, date_time, audience, registration_goal, paid_budget, status, created_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'brief', ?)
      `)
      .run(
        b.eventType,
        b.program,
        b.title,
        b.dateTime,
        b.audience,
        b.registrationGoal,
        b.paidBudget,
        req.user!.id
      );

    const campaignId = Number(result.lastInsertRowid);
    logAudit(db, {
      campaignId,
      userId: req.user!.id,
      userEmail: req.user!.email,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: 'brief_created',
      details: `Created event brief "${b.title}" for ${b.program}`,
    });

    const row = db
      .prepare('SELECT * FROM campaigns WHERE id = ?')
      .get(campaignId) as Record<string, unknown>;
    res.status(201).json({ campaign: mapCampaign(row) });
  });

  // 2. Generate Recommendations
  app.post('/api/campaigns/:id/recommendations/generate', async (req: AuthRequest, res) => {
    const campaignId = Number(req.params.id);
    const campaignRow = db
      .prepare('SELECT * FROM campaigns WHERE id = ?')
      .get(campaignId) as Record<string, unknown> | undefined;
    if (!campaignRow) {
      res.status(404).json({ error: 'Campaign not found' });
      return;
    }
    const campaign = mapCampaign(campaignRow);
    const brief: CampaignBrief = {
      eventType: campaign.eventType,
      program: campaign.program,
      title: campaign.title,
      dateTime: campaign.dateTime,
      audience: campaign.audience,
      registrationGoal: campaign.registrationGoal,
      paidBudget: campaign.paidBudget,
    };

    const seeds = await generator.generateRecommendations(brief);

    const replaceTx = db.transaction(() => {
      db.prepare('DELETE FROM recommendations WHERE campaign_id = ?').run(campaignId);
      const insert = db.prepare(`
        INSERT INTO recommendations (campaign_id, channel, label, audience, reason, budget, cost_per_registration, selected)
        VALUES (?, ?, ?, ?, ?, ?, ?, 1)
      `);
      for (const s of seeds) {
        insert.run(
          campaignId,
          s.channel,
          s.label,
          s.audience,
          s.reason,
          s.budget,
          s.costPerRegistration
        );
      }
      db.prepare("UPDATE campaigns SET status = 'recommended', updated_at = datetime('now') WHERE id = ?").run(
        campaignId
      );
    });
    replaceTx();

    logAudit(db, {
      campaignId,
      userId: req.user!.id,
      userEmail: req.user!.email,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: 'recommendations_generated',
      details: `Generated ${seeds.length} channel recommendations using ${generator.name} provider`,
    });

    const recRows = db
      .prepare('SELECT * FROM recommendations WHERE campaign_id = ? ORDER BY id ASC')
      .all(campaignId) as Array<Record<string, unknown>>;
    res.json({ recommendations: recRows.map(mapRecommendation), provider: generator.name });
  });

  // Update a recommendation (budget / selected / CPR)
  app.patch('/api/campaigns/:id/recommendations/:recId', (req: AuthRequest, res) => {
    const campaignId = Number(req.params.id);
    const recId = Number(req.params.recId);
    const parsed = recommendationUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid recommendation update' });
      return;
    }
    const existing = db
      .prepare('SELECT * FROM recommendations WHERE id = ? AND campaign_id = ?')
      .get(recId, campaignId) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Recommendation not found' });
      return;
    }

    const nextBudget = parsed.data.budget ?? Number(existing.budget);
    const nextSelected =
      parsed.data.selected !== undefined ? (parsed.data.selected ? 1 : 0) : Number(existing.selected);
    const nextCpr = parsed.data.costPerRegistration ?? Number(existing.cost_per_registration);

    db.prepare(`
      UPDATE recommendations
      SET budget = ?, selected = ?, cost_per_registration = ?
      WHERE id = ? AND campaign_id = ?
    `).run(nextBudget, nextSelected, nextCpr, recId, campaignId);

    logAudit(db, {
      campaignId,
      userId: req.user!.id,
      userEmail: req.user!.email,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: 'recommendation_edited',
      details: `Updated ${existing.label}: budget=$${nextBudget}, selected=${Boolean(nextSelected)}`,
    });

    const updated = db
      .prepare('SELECT * FROM recommendations WHERE id = ?')
      .get(recId) as Record<string, unknown>;
    res.json({ recommendation: mapRecommendation(updated) });
  });

  // 2 -> 3. Approve plan & generate drafts
  app.post('/api/campaigns/:id/approve-plan', async (req: AuthRequest, res) => {
    const campaignId = Number(req.params.id);
    const campaignRow = db
      .prepare('SELECT * FROM campaigns WHERE id = ?')
      .get(campaignId) as Record<string, unknown> | undefined;
    if (!campaignRow) {
      res.status(404).json({ error: 'Campaign not found' });
      return;
    }
    const selectedRecs = db
      .prepare('SELECT * FROM recommendations WHERE campaign_id = ? AND selected = 1 ORDER BY id ASC')
      .all(campaignId) as Array<Record<string, unknown>>;
    if (selectedRecs.length === 0) {
      res.status(400).json({ error: 'Select at least one campaign option before approving the plan.' });
      return;
    }

    const campaign = mapCampaign(campaignRow);
    const brief: CampaignBrief = {
      eventType: campaign.eventType,
      program: campaign.program,
      title: campaign.title,
      dateTime: campaign.dateTime,
      audience: campaign.audience,
      registrationGoal: campaign.registrationGoal,
      paidBudget: campaign.paidBudget,
    };

    // Generate assets for approved options + 1 landing page + 1 registration form
    const generated: Array<{
      recommendationId: number | null;
      channel: ChannelType | null;
      kind: Asset['kind'];
      title: string;
      content: AssetContent;
    }> = [];

    for (const r of selectedRecs) {
      const channel = r.channel as ChannelType;
      const content = await generator.generateAdCopy(brief, channel, 1);
      generated.push({
        recommendationId: r.id as number,
        channel,
        kind: 'ad_copy',
        title: `${r.label} — Ad Copy`,
        content,
      });
    }

    generated.push({
      recommendationId: null,
      channel: null,
      kind: 'landing_page',
      title: 'Event Landing Page',
      content: await generator.generateLandingPage(brief, 1),
    });

    generated.push({
      recommendationId: null,
      channel: null,
      kind: 'registration_form',
      title: 'Event Registration Form',
      content: await generator.generateRegistrationForm(brief),
    });

    const saveTx = db.transaction(() => {
      db.prepare('DELETE FROM assets WHERE campaign_id = ?').run(campaignId);
      const insertAsset = db.prepare(`
        INSERT INTO assets (campaign_id, recommendation_id, channel, kind, title, content_json, status, provider, version)
        VALUES (?, ?, ?, ?, ?, ?, 'draft', ?, 1)
      `);
      for (const a of generated) {
        insertAsset.run(
          campaignId,
          a.recommendationId,
          a.channel,
          a.kind,
          a.title,
          JSON.stringify(a.content),
          generator.name
        );
      }
      db.prepare("UPDATE campaigns SET status = 'plan_approved', updated_at = datetime('now') WHERE id = ?").run(
        campaignId
      );
    });
    saveTx();

    logAudit(db, {
      campaignId,
      userId: req.user!.id,
      userEmail: req.user!.email,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: 'plan_approved',
      details: `Approved plan with ${selectedRecs.length} channels and generated ${generated.length} draft assets`,
    });

    const assetRows = db
      .prepare('SELECT * FROM assets WHERE campaign_id = ? ORDER BY id ASC')
      .all(campaignId) as Array<Record<string, unknown>>;
    res.json({ assets: assetRows.map(mapAsset) });
  });

  // Edit an asset
  app.patch('/api/campaigns/:id/assets/:assetId', (req: AuthRequest, res) => {
    const campaignId = Number(req.params.id);
    const assetId = Number(req.params.assetId);
    const parsed = assetUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid asset update' });
      return;
    }
    const existing = db
      .prepare('SELECT * FROM assets WHERE id = ? AND campaign_id = ?')
      .get(assetId, campaignId) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Asset not found' });
      return;
    }

    const nextTitle = parsed.data.title ?? (existing.title as string);
    // Editing resets status to draft so it must be re-approved after checks
    db.prepare(`
      UPDATE assets
      SET title = ?, content_json = ?, status = 'draft', approved_at = NULL, approved_by = NULL, updated_at = datetime('now')
      WHERE id = ? AND campaign_id = ?
    `).run(nextTitle, JSON.stringify(parsed.data.content), assetId, campaignId);

    logAudit(db, {
      campaignId,
      userId: req.user!.id,
      userEmail: req.user!.email,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: 'asset_edited',
      details: `Edited asset "${nextTitle}" (reset to draft)`,
    });

    const updated = db
      .prepare('SELECT * FROM assets WHERE id = ?')
      .get(assetId) as Record<string, unknown>;
    res.json({ asset: mapAsset(updated) });
  });

  // Regenerate an asset
  app.post('/api/campaigns/:id/assets/:assetId/regenerate', async (req: AuthRequest, res) => {
    const campaignId = Number(req.params.id);
    const assetId = Number(req.params.assetId);
    const campaignRow = db
      .prepare('SELECT * FROM campaigns WHERE id = ?')
      .get(campaignId) as Record<string, unknown> | undefined;
    const existing = db
      .prepare('SELECT * FROM assets WHERE id = ? AND campaign_id = ?')
      .get(assetId, campaignId) as Record<string, unknown> | undefined;
    if (!campaignRow || !existing) {
      res.status(404).json({ error: 'Campaign or asset not found' });
      return;
    }
    const campaign = mapCampaign(campaignRow);
    const brief: CampaignBrief = {
      eventType: campaign.eventType,
      program: campaign.program,
      title: campaign.title,
      dateTime: campaign.dateTime,
      audience: campaign.audience,
      registrationGoal: campaign.registrationGoal,
      paidBudget: campaign.paidBudget,
    };

    const nextVersion = Number(existing.version) + 1;
    const kind = existing.kind as Asset['kind'];
    let newContent: AssetContent;
    if (kind === 'ad_copy') {
      newContent = await generator.generateAdCopy(
        brief,
        existing.channel as ChannelType,
        nextVersion
      );
    } else if (kind === 'landing_page') {
      newContent = await generator.generateLandingPage(brief, nextVersion);
    } else {
      newContent = await generator.generateRegistrationForm(brief);
    }

    db.prepare(`
      UPDATE assets
      SET content_json = ?, status = 'draft', provider = ?, version = ?, approved_at = NULL, approved_by = NULL, updated_at = datetime('now')
      WHERE id = ? AND campaign_id = ?
    `).run(JSON.stringify(newContent), generator.name, nextVersion, assetId, campaignId);

    logAudit(db, {
      campaignId,
      userId: req.user!.id,
      userEmail: req.user!.email,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: 'asset_regenerated',
      details: `Regenerated "${existing.title}" (v${nextVersion}, provider=${generator.name})`,
    });

    const updated = db
      .prepare('SELECT * FROM assets WHERE id = ?')
      .get(assetId) as Record<string, unknown>;
    res.json({ asset: mapAsset(updated) });
  });

  // 4. Approve an asset (SERVER-SIDE CHECKS ENFORCED)
  app.post('/api/campaigns/:id/assets/:assetId/approve', (req: AuthRequest, res) => {
    const campaignId = Number(req.params.id);
    const assetId = Number(req.params.assetId);
    const existing = db
      .prepare('SELECT * FROM assets WHERE id = ? AND campaign_id = ?')
      .get(assetId, campaignId) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Asset not found' });
      return;
    }
    const content = JSON.parse(existing.content_json as string) as AssetContent;
    const issues = runAssetChecks(
      existing.kind as Asset['kind'],
      (existing.channel as ChannelType | null) ?? null,
      content
    );
    if (issues.length > 0) {
      res.status(422).json({
        error: 'Asset failed compliance checks and cannot be approved.',
        issues,
      });
      return;
    }

    db.prepare(`
      UPDATE assets
      SET status = 'approved', approved_at = datetime('now'), approved_by = ?, updated_at = datetime('now')
      WHERE id = ? AND campaign_id = ?
    `).run(req.user!.id, assetId, campaignId);

    logAudit(db, {
      campaignId,
      userId: req.user!.id,
      userEmail: req.user!.email,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: 'asset_approved',
      details: `Approved asset "${existing.title}"`,
    });

    const updated = db
      .prepare('SELECT * FROM assets WHERE id = ?')
      .get(assetId) as Record<string, unknown>;
    res.json({ asset: mapAsset(updated) });
  });

  // 5. Launch campaign (SERVER-SIDE GATE: every asset must be approved and pass checks)
  app.post('/api/campaigns/:id/launch', (req: AuthRequest, res) => {
    const campaignId = Number(req.params.id);
    const campaignRow = db
      .prepare('SELECT * FROM campaigns WHERE id = ?')
      .get(campaignId) as Record<string, unknown> | undefined;
    if (!campaignRow) {
      res.status(404).json({ error: 'Campaign not found' });
      return;
    }
    if (campaignRow.status === 'launched') {
      res.status(409).json({ error: 'Campaign has already been launched.' });
      return;
    }
    const assetRows = db
      .prepare('SELECT * FROM assets WHERE campaign_id = ? ORDER BY id ASC')
      .all(campaignId) as Array<Record<string, unknown>>;
    if (assetRows.length === 0) {
      res.status(400).json({ error: 'Generate and approve assets before launching.' });
      return;
    }

    const mapped = assetRows.map(mapAsset);
    const unapproved = mapped.filter((a) => a.status !== 'approved');
    if (unapproved.length > 0) {
      res.status(409).json({
        error: `Cannot launch: ${unapproved.length} asset(s) are not approved yet.`,
        unapprovedAssetIds: unapproved.map((a) => a.id),
      });
      return;
    }

    const failing = mapped.filter((a) => a.issues.length > 0);
    if (failing.length > 0) {
      res.status(422).json({
        error: 'Cannot launch: one or more assets have compliance issues.',
      });
      return;
    }

    db.prepare(`
      UPDATE campaigns
      SET status = 'launched', launched_at = datetime('now'), updated_at = datetime('now')
      WHERE id = ?
    `).run(campaignId);

    logAudit(db, {
      campaignId,
      userId: req.user!.id,
      userEmail: req.user!.email,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: 'campaign_launched',
      details: `Launched campaign "${campaignRow.title}" with ${mapped.length} approved assets`,
    });

    const updated = db
      .prepare('SELECT * FROM campaigns WHERE id = ?')
      .get(campaignId) as Record<string, unknown>;
    res.json({ campaign: mapCampaign(updated), launchedAssets: mapped });
  });

  // Global audit log endpoint
  app.get('/api/audit-logs', (_req, res) => {
    const logs = db
      .prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 100')
      .all();
    res.json({ auditLogs: logs });
  });

  return app;
}
