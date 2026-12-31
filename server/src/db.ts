import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import fs from 'node:fs';
import path from 'node:path';

export function createDatabase(dbPath?: string): Database.Database {
  const target = dbPath ?? process.env.DATABASE_PATH ?? './data/edmo.sqlite';
  if (target !== ':memory:') {
    const dir = path.dirname(path.resolve(target));
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new Database(target);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('marketing', 'admissions_advisor')),
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS campaigns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_type TEXT NOT NULL,
      program TEXT NOT NULL,
      title TEXT NOT NULL,
      date_time TEXT NOT NULL,
      audience TEXT NOT NULL,
      registration_goal INTEGER NOT NULL,
      paid_budget REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'brief' CHECK(status IN ('brief', 'recommended', 'plan_approved', 'launched')),
      created_by INTEGER NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      launched_at TEXT
    );

    CREATE TABLE IF NOT EXISTS recommendations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      campaign_id INTEGER NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
      channel TEXT NOT NULL,
      label TEXT NOT NULL,
      audience TEXT NOT NULL,
      reason TEXT NOT NULL,
      budget REAL NOT NULL,
      cost_per_registration REAL NOT NULL,
      selected INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS assets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      campaign_id INTEGER NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
      recommendation_id INTEGER REFERENCES recommendations(id) ON DELETE CASCADE,
      channel TEXT,
      kind TEXT NOT NULL CHECK(kind IN ('ad_copy', 'landing_page', 'registration_form')),
      title TEXT NOT NULL,
      content_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'approved')),
      provider TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      approved_at TEXT,
      approved_by INTEGER REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      campaign_id INTEGER REFERENCES campaigns(id) ON DELETE SET NULL,
      user_id INTEGER NOT NULL REFERENCES users(id),
      user_email TEXT NOT NULL,
      user_name TEXT NOT NULL,
      user_role TEXT NOT NULL,
      action TEXT NOT NULL,
      details TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Seed default fictional Connected University users
  const insertUser = db.prepare(`
    INSERT OR IGNORE INTO users (email, name, role, password_hash)
    VALUES (?, ?, ?, ?)
  `);
  const marketingHash = bcrypt.hashSync('password123', 8);
  const advisorHash = bcrypt.hashSync('password123', 8);

  insertUser.run('maya.patel@example.edu', 'Maya Patel', 'marketing', marketingHash);
  insertUser.run('jordan.lee@example.edu', 'Jordan Lee', 'admissions_advisor', advisorHash);

  return db;
}

export function logAudit(
  db: Database.Database,
  params: {
    campaignId: number | null;
    userId: number;
    userEmail: string;
    userName: string;
    userRole: string;
    action: string;
    details: string;
  }
) {
  db.prepare(`
    INSERT INTO audit_logs (campaign_id, user_id, user_email, user_name, user_role, action, details)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    params.campaignId,
    params.userId,
    params.userEmail,
    params.userName,
    params.userRole,
    params.action,
    params.details
  );
}
