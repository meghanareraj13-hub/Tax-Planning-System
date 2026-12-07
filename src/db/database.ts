import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import path from 'node:path';

const DB_PATH = path.resolve(process.cwd(), 'tax_assistant.db');

export const db = new DatabaseSync(DB_PATH);

export function initDatabase() {
  db.exec(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_profiles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      age_group TEXT NOT NULL DEFAULT 'below60',
      employment_type TEXT NOT NULL DEFAULT 'salaried',
      is_metro INTEGER NOT NULL DEFAULT 1,
      is_govt_employee INTEGER NOT NULL DEFAULT 0,
      default_fy TEXT NOT NULL DEFAULT 'FY 2025-26',
      pan_masked TEXT DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS income_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      financial_year TEXT NOT NULL,
      label TEXT NOT NULL,
      gross_salary REAL NOT NULL DEFAULT 0,
      basic_plus_da REAL NOT NULL DEFAULT 0,
      hra_received REAL NOT NULL DEFAULT 0,
      rent_paid REAL NOT NULL DEFAULT 0,
      lta_claimed REAL NOT NULL DEFAULT 0,
      professional_tax REAL NOT NULL DEFAULT 0,
      self_occupied_loan_interest REAL NOT NULL DEFAULT 0,
      rental_income REAL NOT NULL DEFAULT 0,
      municipal_taxes_paid REAL NOT NULL DEFAULT 0,
      let_out_loan_interest REAL NOT NULL DEFAULT 0,
      business_net_profit REAL NOT NULL DEFAULT 0,
      stcg_111a REAL NOT NULL DEFAULT 0,
      ltcg_112a REAL NOT NULL DEFAULT 0,
      other_stcg REAL NOT NULL DEFAULT 0,
      savings_interest REAL NOT NULL DEFAULT 0,
      fd_other_interest REAL NOT NULL DEFAULT 0,
      dividend_income REAL NOT NULL DEFAULT 0,
      unsupported_income_amount REAL NOT NULL DEFAULT 0,
      unsupported_income_category TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS deduction_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      financial_year TEXT NOT NULL,
      label TEXT NOT NULL,
      sec_80c REAL NOT NULL DEFAULT 0,
      sec_80ccd_1b REAL NOT NULL DEFAULT 0,
      sec_80ccd_2 REAL NOT NULL DEFAULT 0,
      sec_80d_self REAL NOT NULL DEFAULT 0,
      sec_80d_parents REAL NOT NULL DEFAULT 0,
      parents_senior INTEGER NOT NULL DEFAULT 0,
      sec_80e REAL NOT NULL DEFAULT 0,
      sec_80g REAL NOT NULL DEFAULT 0,
      sec_80tt REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS tax_calculations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      financial_year TEXT NOT NULL,
      title TEXT NOT NULL,
      input_json TEXT NOT NULL,
      result_json TEXT NOT NULL,
      gross_income REAL NOT NULL,
      old_tax REAL NOT NULL,
      new_tax REAL NOT NULL,
      recommended_regime TEXT NOT NULL,
      potential_savings REAL NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS tax_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      calculation_id INTEGER REFERENCES tax_calculations(id) ON DELETE CASCADE,
      action_type TEXT NOT NULL,
      summary TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_conversations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
      message TEXT NOT NULL,
      context_calculation_id INTEGER REFERENCES tax_calculations(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS generated_reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      calculation_id INTEGER NOT NULL REFERENCES tax_calculations(id) ON DELETE CASCADE,
      report_title TEXT NOT NULL,
      financial_year TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}
