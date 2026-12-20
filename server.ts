import 'dotenv/config';
import express, { NextFunction, Request, Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import {
  db,
  hashPassword,
  hashToken,
  initDatabase,
  pruneExpiredSessions,
  verifyPassword,
} from './src/db/database.ts';
import { calculateTaxes } from './src/tax_engine/calculator.ts';
import { TAX_RULES_BY_FY } from './src/tax_engine/rules.ts';
import { TaxCalculationOutput, TaxInput } from './src/tax_engine/types.ts';
import {
  checkAiRateLimit,
  generatePersonalizedRecommendations,
  generateTaxAdvice,
} from './src/services/gemini.ts';
import { generateTaxReportPdfBuffer } from './src/services/pdf.ts';
import { buildRecommendationAnalysis, buildTaxSummary } from './src/services/recommendation.ts';
import {
  ApiValidationError,
  sanitizeText,
  SUPPORTED_TAX_YEARS,
  validateTaxPayload,
} from './src/utils/validation.ts';

initDatabase();

interface AuthenticatedRequest extends Request {
  user?: {
    id: number;
    email: string;
    fullName: string;
  };
}

function getBearerToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  return token.length > 0 ? token : null;
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const token = getBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const tokenHash = hashToken(token);
  const sessionRow = db
    .prepare(
      `SELECT s.user_id, s.expires_at, u.email, u.full_name
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as
    | { user_id: number; expires_at: string; email: string; full_name: string }
    | undefined;

  if (!sessionRow) {
    res.status(401).json({ error: 'Session is invalid or has been signed out.' });
    return;
  }

  if (new Date(sessionRow.expires_at).getTime() < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
    return;
  }

  req.user = {
    id: sessionRow.user_id,
    email: sessionRow.email,
    fullName: sessionRow.full_name,
  };
  next();
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function createSessionForUser(userId: number): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare('INSERT INTO sessions (user_id, token_hash, expires_at) VALUES (?, ?, ?)').run(
    userId,
    tokenHash,
    expiresAt
  );
  return rawToken;
}

function parsePositiveIntId(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isSafeInteger(raw) && raw > 0 ? raw : null;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    const parsed = Number(trimmed);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

type AsyncRouteHandler = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) => Promise<void>;

function asyncHandler(fn: AsyncRouteHandler) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function getSafeErrorLogMeta(err: unknown): { errorName: string; statusCode?: number } {
  const errorName =
    err instanceof Error && typeof err.name === 'string'
      ? err.name.slice(0, 64)
      : 'UnknownError';
  const errObj = err as { statusCode?: unknown; status?: unknown };
  const rawStatus =
    typeof errObj?.statusCode === 'number'
      ? errObj.statusCode
      : typeof errObj?.status === 'number'
      ? errObj.status
      : undefined;
  return rawStatus !== undefined && Number.isInteger(rawStatus)
    ? { errorName, statusCode: rawStatus }
    : { errorName };
}

function formatAiClientError(err: unknown): { status: number; message: string } {
  const errorObj = err as Error & { statusCode?: number; status?: number };
  const status = errorObj?.statusCode || errorObj?.status || 500;
  const rawMessage = typeof errorObj?.message === 'string' ? errorObj.message : '';

  if (status === 503) {
    if (rawMessage.includes('Gemini API key is not configured')) {
      return {
        status: 503,
        message: 'Gemini API key is not configured. Please set GEMINI_API_KEY in Settings > Secrets.',
      };
    }
    return {
      status: 503,
      message: 'Gemini AI advisory service is temporarily unavailable. Please try again shortly.',
    };
  }

  if (status === 429) {
    return {
      status: 429,
      message: 'AI advisory service is temporarily rate-limited. Please try again shortly.',
    };
  }

  if (status === 504) {
    return {
      status: 504,
      message: 'Gemini AI advisory service timed out. Please try again shortly.',
    };
  }

  return {
    status: 500,
    message: 'Unable to reach Gemini AI advisory service. Please try again later.',
  };
}

function createAuthRateLimiter(options: { windowMs: number; maxAttempts: number }) {
  const attempts = new Map<string, { count: number; windowStart: number }>();
  return (scope: string, req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    for (const [key, item] of attempts.entries()) {
      if (now - item.windowStart > options.windowMs) {
        attempts.delete(key);
      }
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const bucketKey = `${scope}:${clientIp}`;
    const existing = attempts.get(bucketKey);
    if (!existing || now - existing.windowStart > options.windowMs) {
      attempts.set(bucketKey, { count: 1, windowStart: now });
      next();
      return;
    }
    if (existing.count >= options.maxAttempts) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((options.windowMs - (now - existing.windowStart)) / 1000)
      );
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        success: false,
        error: `Too many authentication attempts. Please wait ${retryAfterSec} seconds and try again.`,
      });
      return;
    }
    existing.count += 1;
    next();
  };
}

export interface CreateAppOptions {
  aiService?: {
    generateTaxAdvice?: typeof generateTaxAdvice;
    generatePersonalizedRecommendations?: typeof generatePersonalizedRecommendations;
  };
  authRateLimit?: {
    windowMs?: number;
    maxAttempts?: number;
  };
}

export function createApp(options: CreateAppOptions = {}) {
  const aiAdviceFn = options.aiService?.generateTaxAdvice ?? generateTaxAdvice;
  const aiRecommendationsFn =
    options.aiService?.generatePersonalizedRecommendations ?? generatePersonalizedRecommendations;
  const checkAuthRateLimit = createAuthRateLimiter({
    windowMs: options.authRateLimit?.windowMs ?? 15 * 60 * 1000,
    maxAttempts: options.authRateLimit?.maxAttempts ?? 20,
  });

  const app = express();
  app.disable('x-powered-by');
  if (process.env.TRUST_PROXY !== 'false') {
    app.set('trust proxy', 1);
  }
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });
  app.use(express.json({ limit: '1mb' }));

  // Health & rules metadata
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'tax-saving-assistant', backend: 'express-sqlite' });
  });

  app.get('/api/tax/rules', (_req, res) => {
    res.json({ supported_tax_years: SUPPORTED_TAX_YEARS, rules: TAX_RULES_BY_FY });
  });

  app.get('/api/tax/deductions', (req, res) => {
    const fy = String(req.query?.tax_year || req.query?.fy || 'FY 2025-26');
    if (!SUPPORTED_TAX_YEARS.includes(fy as (typeof SUPPORTED_TAX_YEARS)[number])) {
      res.status(400).json({
        success: false,
        error: `Unsupported tax year '${fy}'. Supported tax years: ${SUPPORTED_TAX_YEARS.join(', ')}.`,
        supported_tax_years: SUPPORTED_TAX_YEARS,
      });
      return;
    }
    const rules = TAX_RULES_BY_FY[fy as (typeof SUPPORTED_TAX_YEARS)[number]];
    const caps = rules.oldRegime.deductionCaps;
    res.json({
      success: true,
      tax_year: fy,
      financial_year: fy,
      assessment_year: rules.assessmentYear,
      rule_version: rules.ruleVersion,
      source_references: rules.sourceReferences,
      supported_tax_years: SUPPORTED_TAX_YEARS,
      categories: [
        { section: '80C', name: 'EPF / PPF / ELSS / LIC', old_regime_limit: caps.sec80C, new_regime_limit: 0, old_regime_eligible: true, new_regime_eligible: false },
        { section: '80CCD(1B)', name: 'NPS Self Tier-I', old_regime_limit: caps.sec80CCD1B, new_regime_limit: 0, old_regime_eligible: true, new_regime_eligible: false },
        { section: '80CCD(2)', name: 'Employer NPS Contribution', old_regime_limit: '10% Basic+DA (Private) / 14% (Govt)', new_regime_limit: '14% Basic+DA (All Employees)', old_regime_eligible: true, new_regime_eligible: true },
        { section: '80D', name: 'Health Insurance (Self & Parents)', old_regime_limit: { self_below60: caps.sec80DSelfBelow60, self_senior: caps.sec80DSelfSenior, parents_below60: caps.sec80DParentsBelow60, parents_senior: caps.sec80DParentsSenior }, new_regime_limit: 0, old_regime_eligible: true, new_regime_eligible: false },
        { section: '10(13A)', name: 'HRA Exemption', old_regime_limit: 'Min(Actual HRA, Rent-10% Basic, 50%/40% Basic)', new_regime_limit: 0, old_regime_eligible: true, new_regime_eligible: false },
        { section: '24(b)', name: 'Self-Occupied Home Loan Interest', old_regime_limit: rules.oldRegime.selfOccupiedHpInterestCap, new_regime_limit: 0, old_regime_eligible: true, new_regime_eligible: false },
        { section: '80E', name: 'Education Loan Interest', old_regime_limit: 'No monetary upper cap', new_regime_limit: 0, old_regime_eligible: true, new_regime_eligible: false },
        { section: '80TTA', name: 'Savings Interest (<60 yrs)', old_regime_limit: caps.sec80TTA, new_regime_limit: 0, old_regime_eligible: true, new_regime_eligible: false },
        { section: '80TTB', name: 'Deposit Interest (60+ yrs)', old_regime_limit: caps.sec80TTB, new_regime_limit: 0, old_regime_eligible: true, new_regime_eligible: false },
      ],
    });
  });

  // Public deterministic preview calculator (does not persist)
  app.post('/api/tax/preview', (req, res, next) => {
    try {
      const validated = validateTaxPayload(req.body || {});
      const result = calculateTaxes(validated);
      res.json({ success: true, calculation: result });
    } catch (err) {
      if (err instanceof ApiValidationError) {
        res.status(err.statusCode).json({ success: false, error: err.message, errors: err.errors });
        return;
      }
      next(err);
    }
  });

  // Authentication
  app.post(
    '/api/auth/register',
    (req, res, next) => checkAuthRateLimit('register', req, res, next),
    (req, res) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      const fullName = String(req.body?.fullName || '').trim();

      if (!fullName || fullName.length < 2) {
        res.status(400).json({ error: 'Full name must be at least 2 characters.' });
        return;
      }
      if (!isValidEmail(email)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (password.length < 8) {
        res.status(400).json({ error: 'Password must be at least 8 characters long.' });
        return;
      }

      const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
      if (existing) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      const passwordHash = hashPassword(password);
      const insertUser = db
        .prepare('INSERT INTO users (email, password_hash, full_name) VALUES (?, ?, ?)')
        .run(email, passwordHash, fullName);
      const userId = Number(insertUser.lastInsertRowid);

      db.prepare('INSERT INTO user_profiles (user_id) VALUES (?)').run(userId);
      const token = createSessionForUser(userId);

      res.status(201).json({
        token,
        user: { id: userId, email, fullName },
      });
    } catch (err) {
      console.error('Register error', getSafeErrorLogMeta(err));
      res.status(500).json({ error: 'Failed to create account.' });
    }
  });

  app.post(
    '/api/auth/login',
    (req, res, next) => checkAuthRateLimit('login', req, res, next),
    (req, res) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');

      if (!isValidEmail(email) || !password) {
        res.status(400).json({ error: 'Email and password are required.' });
        return;
      }

      const userRow = db
        .prepare('SELECT id, email, password_hash, full_name FROM users WHERE email = ?')
        .get(email) as
        | { id: number; email: string; password_hash: string; full_name: string }
        | undefined;

      if (!userRow || !verifyPassword(password, userRow.password_hash)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const token = createSessionForUser(userRow.id);
      res.json({
        token,
        user: { id: userRow.id, email: userRow.email, fullName: userRow.full_name },
      });
    } catch (err) {
      console.error('Login error', getSafeErrorLogMeta(err));
      res.status(500).json({ error: 'Sign in failed.' });
    }
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
    const token = getBearerToken(req);
    if (token) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
    }
    res.json({ message: 'Signed out successfully.' });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.user });
  });

  // Profile
  app.get('/api/profile', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.user!.id;
    let profile = db
      .prepare(
        `SELECT age_group, employment_type, is_metro, is_govt_employee, default_fy, pan_masked, updated_at
         FROM user_profiles WHERE user_id = ?`
      )
      .get(userId) as
      | {
          age_group: string;
          employment_type: string;
          is_metro: number;
          is_govt_employee: number;
          default_fy: string;
          pan_masked: string;
          updated_at: string;
        }
      | undefined;

    if (!profile) {
      db.prepare('INSERT INTO user_profiles (user_id) VALUES (?)').run(userId);
      profile = {
        age_group: 'below60',
        employment_type: 'salaried',
        is_metro: 1,
        is_govt_employee: 0,
        default_fy: 'FY 2025-26',
        pan_masked: '',
        updated_at: new Date().toISOString(),
      };
    }

    res.json({
      profile: {
        fullName: req.user!.fullName,
        email: req.user!.email,
        ageGroup: profile.age_group,
        employmentType: profile.employment_type,
        isMetro: Boolean(profile.is_metro),
        isGovtEmployee: Boolean(profile.is_govt_employee),
        defaultFy: profile.default_fy,
        panMasked: profile.pan_masked || '',
        updatedAt: profile.updated_at,
      },
    });
  });

  app.put('/api/profile', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.user!.id;
    const fullName = String(req.body?.fullName || req.user!.fullName).trim();
    const ageGroup =
      req.body?.ageGroup === 'senior' || req.body?.ageGroup === 'super_senior'
        ? req.body.ageGroup
        : 'below60';
    const employmentType =
      req.body?.employmentType === 'self_employed' ||
      req.body?.employmentType === 'business' ||
      req.body?.employmentType === 'pensioner'
        ? req.body.employmentType
        : 'salaried';
    const isMetro = req.body?.isMetro ? 1 : 0;
    const isGovtEmployee = req.body?.isGovtEmployee ? 1 : 0;
    const defaultFy = req.body?.defaultFy === 'FY 2024-25' ? 'FY 2024-25' : 'FY 2025-26';
    const panMasked = String(req.body?.panMasked || '')
      .trim()
      .toUpperCase()
      .slice(0, 10);

    if (fullName.length < 2) {
      res.status(400).json({ error: 'Full name must be at least 2 characters.' });
      return;
    }

    db.prepare('UPDATE users SET full_name = ? WHERE id = ?').run(fullName, userId);
    db.prepare(
      `UPDATE user_profiles
       SET age_group = ?, employment_type = ?, is_metro = ?, is_govt_employee = ?, default_fy = ?, pan_masked = ?, updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(ageGroup, employmentType, isMetro, isGovtEmployee, defaultFy, panMasked, userId);

    res.json({
      profile: {
        fullName,
        email: req.user!.email,
        ageGroup,
        employmentType,
        isMetro: Boolean(isMetro),
        isGovtEmployee: Boolean(isGovtEmployee),
        defaultFy,
        panMasked,
      },
    });
  });

  // Income CRUD
  app.get('/api/income', requireAuth, (req: AuthenticatedRequest, res) => {
    const rows = db
      .prepare('SELECT * FROM income_records WHERE user_id = ? ORDER BY updated_at DESC, id DESC')
      .all(req.user!.id);
    res.json({ records: rows });
  });

  app.post('/api/income', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const userId = req.user!.id;
      const n = validateTaxPayload(req.body || {});
      const label = sanitizeText(req.body?.label || `${n.financialYear} Income Profile`, 80);

      const result = db
        .prepare(
          `INSERT INTO income_records (
            user_id, financial_year, label,
            gross_salary, basic_plus_da, hra_received, rent_paid, lta_claimed, professional_tax,
            self_occupied_loan_interest, rental_income, municipal_taxes_paid, let_out_loan_interest,
            business_net_profit, stcg_111a, ltcg_112a, other_stcg,
            savings_interest, fd_other_interest, dividend_income,
            unsupported_income_amount, unsupported_income_category
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          userId,
          n.financialYear,
          label,
          n.grossSalary,
          n.basicPlusDa,
          n.hraReceived,
          n.rentPaid,
          n.ltaClaimed,
          n.professionalTax,
          n.selfOccupiedLoanInterest,
          n.rentalIncome,
          n.municipalTaxesPaid,
          n.letOutLoanInterest,
          n.businessNetProfit,
          n.stcg111A,
          n.ltcg112A,
          n.otherStcg,
          n.savingsInterest,
          n.fdOtherInterest,
          n.dividendIncome,
          n.unsupportedIncomeAmount,
          n.unsupportedIncomeCategory
        );

      const record = db
        .prepare('SELECT * FROM income_records WHERE id = ? AND user_id = ?')
        .get(Number(result.lastInsertRowid), userId);
      res.status(201).json({ record });
    } catch (err) {
      if (err instanceof ApiValidationError) {
        res.status(err.statusCode).json({ success: false, error: err.message, errors: err.errors });
        return;
      }
      next(err);
    }
  });

  app.put('/api/income/:id', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const userId = req.user!.id;
      const id = parsePositiveIntId(req.params.id);
      if (!id) {
        res.status(400).json({ success: false, error: 'Invalid income record ID.' });
        return;
      }
      const existing = db
        .prepare('SELECT id FROM income_records WHERE id = ? AND user_id = ?')
        .get(id, userId);
      if (!existing) {
        res.status(404).json({ error: 'Income record not found.' });
        return;
      }

      const n = validateTaxPayload(req.body || {});
      const label = sanitizeText(req.body?.label || `${n.financialYear} Income Profile`, 80);

      db.prepare(
        `UPDATE income_records SET
          financial_year = ?, label = ?,
          gross_salary = ?, basic_plus_da = ?, hra_received = ?, rent_paid = ?, lta_claimed = ?, professional_tax = ?,
          self_occupied_loan_interest = ?, rental_income = ?, municipal_taxes_paid = ?, let_out_loan_interest = ?,
          business_net_profit = ?, stcg_111a = ?, ltcg_112a = ?, other_stcg = ?,
          savings_interest = ?, fd_other_interest = ?, dividend_income = ?,
          unsupported_income_amount = ?, unsupported_income_category = ?,
          updated_at = datetime('now')
         WHERE id = ? AND user_id = ?`
      ).run(
        n.financialYear,
        label,
        n.grossSalary,
        n.basicPlusDa,
        n.hraReceived,
        n.rentPaid,
        n.ltaClaimed,
        n.professionalTax,
        n.selfOccupiedLoanInterest,
        n.rentalIncome,
        n.municipalTaxesPaid,
        n.letOutLoanInterest,
        n.businessNetProfit,
        n.stcg111A,
        n.ltcg112A,
        n.otherStcg,
        n.savingsInterest,
        n.fdOtherInterest,
        n.dividendIncome,
        n.unsupportedIncomeAmount,
        n.unsupportedIncomeCategory,
        id,
        userId
      );

      const updated = db
        .prepare('SELECT * FROM income_records WHERE id = ? AND user_id = ?')
        .get(id, userId);
      res.json({ record: updated });
    } catch (err) {
      if (err instanceof ApiValidationError) {
        res.status(err.statusCode).json({ success: false, error: err.message, errors: err.errors });
        return;
      }
      next(err);
    }
  });

  app.delete('/api/income/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const id = parsePositiveIntId(req.params.id);
    if (!id) {
      res.status(400).json({ success: false, error: 'Invalid income record ID.' });
      return;
    }
    const info = db
      .prepare('DELETE FROM income_records WHERE id = ? AND user_id = ?')
      .run(id, req.user!.id);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Income record not found.' });
      return;
    }
    res.json({ deleted: true });
  });

  // Deductions CRUD
  app.get('/api/deductions', requireAuth, (req: AuthenticatedRequest, res) => {
    const rows = db
      .prepare('SELECT * FROM deduction_records WHERE user_id = ? ORDER BY updated_at DESC, id DESC')
      .all(req.user!.id);
    res.json({ records: rows });
  });

  app.post('/api/deductions', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const userId = req.user!.id;
      const n = validateTaxPayload(req.body || {});
      const label = sanitizeText(req.body?.label || `${n.financialYear} Deductions`, 80);

      const result = db
        .prepare(
          `INSERT INTO deduction_records (
            user_id, financial_year, label,
            sec_80c, sec_80ccd_1b, sec_80ccd_2, sec_80d_self, sec_80d_parents,
            parents_senior, hra_claimed, sec_24b, sec_80e, sec_80g, sec_80tt
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          userId,
          n.financialYear,
          label,
          n.sec80C,
          n.sec80CCD1B,
          n.sec80CCD2,
          n.sec80DSelf,
          n.sec80DParents,
          n.parentsSenior ? 1 : 0,
          n.hraReceived,
          n.selfOccupiedLoanInterest,
          n.sec80E,
          n.sec80G,
          n.sec80TT
        );

      const record = db
        .prepare('SELECT * FROM deduction_records WHERE id = ? AND user_id = ?')
        .get(Number(result.lastInsertRowid), userId);
      res.status(201).json({ record });
    } catch (err) {
      if (err instanceof ApiValidationError) {
        res.status(err.statusCode).json({ success: false, error: err.message, errors: err.errors });
        return;
      }
      next(err);
    }
  });

  app.delete('/api/deductions/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const id = parsePositiveIntId(req.params.id);
    if (!id) {
      res.status(400).json({ success: false, error: 'Invalid deduction record ID.' });
      return;
    }
    const info = db
      .prepare('DELETE FROM deduction_records WHERE id = ? AND user_id = ?')
      .run(id, req.user!.id);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Deduction record not found.' });
      return;
    }
    res.json({ deleted: true });
  });

  // Deterministic Tax Calculation (saves calculation & history)
  app.post('/api/tax/calculate', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const userId = req.user!.id;
      const saveRecord = req.body?.save !== false;
      const normalized = validateTaxPayload(req.body || {});
      const title = sanitizeText(
        req.body?.title || `${normalized.financialYear} Assessment`,
        100
      );

      const calculation = calculateTaxes(normalized);
      const recommendations = buildRecommendationAnalysis(normalized, calculation);

      let calculationId: number | null = null;
      let createdAt: string | null = null;
      if (saveRecord) {
        const totalDeductionsOld =
          calculation.oldRegime.deductionsTotal + calculation.oldRegime.exemptionsTotal;
        const insert = db
          .prepare(
            `INSERT INTO tax_calculations (
              user_id, financial_year, rule_version, title, input_json, result_json,
              gross_income, total_deductions, old_taxable_income, new_taxable_income,
              old_tax, new_tax, recommended_regime, potential_savings
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            userId,
            calculation.financialYear,
            calculation.ruleVersion || '2025.1-FA-2025',
            title,
            JSON.stringify(normalized),
            JSON.stringify(calculation),
            calculation.incomeSummary.totalGrossIncome,
            totalDeductionsOld,
            calculation.oldRegime.totalTaxableIncome,
            calculation.newRegime.totalTaxableIncome,
            calculation.oldRegime.finalTaxLiability,
            calculation.newRegime.finalTaxLiability,
            calculation.recommendedRegime,
            calculation.taxSavings
          );
        calculationId = Number(insert.lastInsertRowid);
        createdAt = new Date().toISOString();

        db.prepare(
          `INSERT INTO tax_history (user_id, calculation_id, action_type, summary)
           VALUES (?, ?, 'CALCULATION', ?)`
        ).run(
          userId,
          calculationId,
          `${calculation.financialYear}: Recommended ${calculation.recommendedRegime.toUpperCase()} Regime (Saves ₹${calculation.taxSavings.toLocaleString('en-IN')})`
        );
      }

      const summary = buildTaxSummary({
        input: normalized,
        calculation,
        calculationId,
        calculationDate: createdAt,
      });

      const recLabel =
        calculation.recommendedRegime === 'old'
          ? 'Old'
          : calculation.recommendedRegime === 'new'
          ? 'New'
          : 'Tie';

      res.json({
        success: true,
        tax_year: calculation.financialYear,
        rule_version: calculation.ruleVersion,
        old_regime: {
          gross_income: calculation.oldRegime.grossIncome,
          total_deductions:
            calculation.oldRegime.deductionsTotal + calculation.oldRegime.exemptionsTotal,
          taxable_income: calculation.oldRegime.totalTaxableIncome,
          final_tax: calculation.oldRegime.finalTaxLiability,
        },
        new_regime: {
          gross_income: calculation.newRegime.grossIncome,
          total_deductions:
            calculation.newRegime.deductionsTotal + calculation.newRegime.exemptionsTotal,
          taxable_income: calculation.newRegime.totalTaxableIncome,
          final_tax: calculation.newRegime.finalTaxLiability,
        },
        recommended_regime: recLabel,
        potential_savings: calculation.taxSavings,
        calculationId,
        input: normalized,
        calculation,
        recommendations,
        summary,
      });
    } catch (err) {
      if (err instanceof ApiValidationError) {
        res.status(err.statusCode).json({ success: false, error: err.message, errors: err.errors });
        return;
      }
      next(err);
    }
  });

  app.get('/api/tax/compare', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.user!.id;
    const calcIdParam =
      req.query?.calculationId !== undefined ? req.query.calculationId : req.query?.calculation_id;
    let row:
      | { id: number; result_json: string; rule_version?: string }
      | undefined;

    if (calcIdParam !== undefined) {
      const parsed = parsePositiveIntId(calcIdParam);
      if (!parsed) {
        res.status(400).json({ success: false, error: 'Invalid calculationId query parameter.' });
        return;
      }
      row = db
        .prepare('SELECT id, result_json, rule_version FROM tax_calculations WHERE id = ? AND user_id = ?')
        .get(parsed, userId) as { id: number; result_json: string; rule_version?: string } | undefined;
    } else {
      row = db
        .prepare('SELECT id, result_json, rule_version FROM tax_calculations WHERE user_id = ? ORDER BY id DESC LIMIT 1')
        .get(userId) as { id: number; result_json: string; rule_version?: string } | undefined;
    }

    if (!row) {
      res.status(404).json({ success: false, error: 'No saved tax calculation found to compare.' });
      return;
    }

    const calc = JSON.parse(row.result_json) as TaxCalculationOutput;
    const recLabel =
      calc.recommendedRegime === 'old' ? 'Old' : calc.recommendedRegime === 'new' ? 'New' : 'Tie';
    res.json({
      success: true,
      calculation_id: row.id,
      tax_year: calc.financialYear,
      assessment_year: calc.assessmentYear,
      rule_version: calc.ruleVersion || row.rule_version,
      old_regime: {
        gross_income: calc.oldRegime.grossIncome,
        total_deductions: calc.oldRegime.deductionsTotal + calc.oldRegime.exemptionsTotal,
        taxable_income: calc.oldRegime.totalTaxableIncome,
        final_tax: calc.oldRegime.finalTaxLiability,
      },
      new_regime: {
        gross_income: calc.newRegime.grossIncome,
        total_deductions: calc.newRegime.deductionsTotal + calc.newRegime.exemptionsTotal,
        taxable_income: calc.newRegime.totalTaxableIncome,
        final_tax: calc.newRegime.finalTaxLiability,
      },
      tax_difference: Math.abs(calc.oldRegime.finalTaxLiability - calc.newRegime.finalTaxLiability),
      recommended_regime: recLabel,
      potential_savings: calc.taxSavings,
      breakeven_deductions_for_old: calc.breakevenDeductionsForOld,
      comparison_narrative: calc.comparisonNarrative,
      assumptions: calc.assumptions,
      calculation: calc,
    });
  });

  app.get('/api/tax/summary/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const calcId = parsePositiveIntId(req.params.id);
    if (!calcId) {
      res.status(400).json({ success: false, error: 'Invalid calculation ID.' });
      return;
    }
    const row = db
      .prepare('SELECT id, input_json, result_json, created_at FROM tax_calculations WHERE id = ? AND user_id = ?')
      .get(calcId, req.user!.id) as
      | { id: number; input_json: string; result_json: string; created_at: string }
      | undefined;

    if (!row) {
      res.status(404).json({ success: false, error: 'Calculation not found.' });
      return;
    }

    const summary = buildTaxSummary({
      input: JSON.parse(row.input_json) as TaxInput,
      calculation: JSON.parse(row.result_json) as TaxCalculationOutput,
      calculationId: row.id,
      calculationDate: row.created_at,
    });
    res.json({ success: true, summary });
  });

  app.post('/api/tax/optimize', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const normalized = validateTaxPayload(req.body || {});
      const calculation = calculateTaxes(normalized);
      const recommendations = buildRecommendationAnalysis(normalized, calculation);
      res.json({
        success: true,
        financialYear: calculation.financialYear,
        ruleVersion: calculation.ruleVersion,
        optimisationOpportunities: calculation.optimisationOpportunities,
        recommendations,
        oldRegimeTax: calculation.oldRegime.finalTaxLiability,
        newRegimeTax: calculation.newRegime.finalTaxLiability,
        recommendedRegime: calculation.recommendedRegime,
      });
    } catch (err) {
      if (err instanceof ApiValidationError) {
        res.status(err.statusCode).json({ success: false, error: err.message, errors: err.errors });
        return;
      }
      next(err);
    }
  });

  // Calculation history
  app.get('/api/tax/history', requireAuth, (req: AuthenticatedRequest, res) => {
    const rows = db
      .prepare(
        `SELECT id, financial_year, rule_version, title, gross_income, total_deductions, old_tax, new_tax, recommended_regime, potential_savings, input_json, result_json, created_at
         FROM tax_calculations
         WHERE user_id = ?
         ORDER BY created_at DESC, id DESC`
      )
      .all(req.user!.id) as Array<{
      id: number;
      financial_year: string;
      rule_version?: string;
      title: string;
      gross_income: number;
      total_deductions?: number;
      old_tax: number;
      new_tax: number;
      recommended_regime: string;
      potential_savings: number;
      input_json: string;
      result_json: string;
      created_at: string;
    }>;

    const calculations = rows.map((r) => ({
      id: r.id,
      financialYear: r.financial_year,
      ruleVersion: r.rule_version,
      title: r.title,
      grossIncome: r.gross_income,
      totalDeductions: r.total_deductions ?? 0,
      oldTax: r.old_tax,
      newTax: r.new_tax,
      recommendedRegime: r.recommended_regime,
      potentialSavings: r.potential_savings,
      input: JSON.parse(r.input_json) as TaxInput,
      result: JSON.parse(r.result_json) as TaxCalculationOutput,
      createdAt: r.created_at,
    }));

    res.json({ calculations });
  });

  app.delete('/api/tax/history/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const calcId = parsePositiveIntId(req.params.id);
    if (!calcId) {
      res.status(400).json({ success: false, error: 'Invalid calculation ID.' });
      return;
    }
    const info = db
      .prepare('DELETE FROM tax_calculations WHERE id = ? AND user_id = ?')
      .run(calcId, req.user!.id);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Calculation record not found.' });
      return;
    }
    res.json({ deleted: true });
  });

  // AI Tax Assistant
  app.get('/api/ai/history', requireAuth, (req: AuthenticatedRequest, res) => {
    const messages = db
      .prepare(
        `SELECT id, role, message, context_calculation_id, created_at
         FROM ai_conversations
         WHERE user_id = ?
         ORDER BY id ASC`
      )
      .all(req.user!.id);
    res.json({ messages });
  });

  app.delete('/api/ai/history', requireAuth, (req: AuthenticatedRequest, res) => {
    db.prepare('DELETE FROM ai_conversations WHERE user_id = ?').run(req.user!.id);
    res.json({ cleared: true });
  });

  const handleAiQuestion: AsyncRouteHandler = async (req: AuthenticatedRequest, res: Response) => {
    try {
      const userId = req.user!.id;
      const question = sanitizeText(req.body?.question || req.body?.message || '', 2000);
      if (!question) {
        res.status(400).json({ success: false, error: 'Please enter a question for the AI Tax Advisor.' });
        return;
      }

      const rateCheck = checkAiRateLimit(userId);
      if (!rateCheck.allowed) {
        res.status(429).json({
          success: false,
          error: `Rate limit reached. Please wait ${rateCheck.retryAfterSec} seconds before sending another question.`,
        });
        return;
      }

      const calcIdParam =
        req.body?.calculationId !== undefined ? req.body.calculationId : req.body?.calculation_id;
      let latestCalcRow: { id: number; result_json: string } | undefined;
      if (calcIdParam !== undefined && calcIdParam !== null) {
        const calcId = parsePositiveIntId(calcIdParam);
        if (!calcId) {
          res.status(400).json({ success: false, error: 'Invalid calculationId.' });
          return;
        }
        latestCalcRow = db
          .prepare('SELECT id, result_json FROM tax_calculations WHERE id = ? AND user_id = ?')
          .get(calcId, userId) as { id: number; result_json: string } | undefined;
        if (!latestCalcRow) {
          res.status(404).json({ success: false, error: 'Calculation not found.' });
          return;
        }
      } else {
        latestCalcRow = db
          .prepare(
            `SELECT id, result_json FROM tax_calculations
             WHERE user_id = ?
             ORDER BY id DESC LIMIT 1`
          )
          .get(userId) as { id: number; result_json: string } | undefined;
      }

      const latestCalculation = latestCalcRow
        ? (JSON.parse(latestCalcRow.result_json) as TaxCalculationOutput)
        : null;

      const profileRow = db
        .prepare(
          'SELECT age_group, employment_type, is_metro, default_fy FROM user_profiles WHERE user_id = ?'
        )
        .get(userId) as
        | { age_group: string; employment_type: string; is_metro: number; default_fy: string }
        | undefined;

      const historyRows = db
        .prepare(
          'SELECT role, message FROM ai_conversations WHERE user_id = ? ORDER BY id DESC LIMIT 10'
        )
        .all(userId) as Array<{ role: 'user' | 'assistant'; message: string }>;
      historyRows.reverse();

      const reply = await aiAdviceFn({
        question,
        history: historyRows,
        latestCalculation,
        profile: {
          ageGroup: profileRow?.age_group || 'below60',
          employmentType: profileRow?.employment_type || 'salaried',
          isMetro: profileRow ? Boolean(profileRow.is_metro) : true,
          defaultFy: profileRow?.default_fy || 'FY 2025-26',
        },
      });

      const contextId = latestCalcRow?.id ?? null;
      db.prepare(
        'INSERT INTO ai_conversations (user_id, role, message, context_calculation_id) VALUES (?, ?, ?, ?)'
      ).run(userId, 'user', question, contextId);
      const assistantInsert = db
        .prepare(
          'INSERT INTO ai_conversations (user_id, role, message, context_calculation_id) VALUES (?, ?, ?, ?)'
        )
        .run(userId, 'assistant', reply, contextId);

      res.json({
        success: true,
        reply,
        answer: reply,
        messageId: Number(assistantInsert.lastInsertRowid),
        usedCalculationId: contextId,
      });
    } catch (err) {
      console.error('AI chat error', getSafeErrorLogMeta(err));
      const formatted = formatAiClientError(err);
      res.status(formatted.status).json({
        success: false,
        error: formatted.message,
      });
    }
  };

  app.post('/api/ai/chat', requireAuth, asyncHandler(handleAiQuestion));
  app.post('/api/ai/ask', requireAuth, asyncHandler(handleAiQuestion));

  app.post(
    '/api/ai/recommendations',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const userId = req.user!.id;
      const rateCheck = checkAiRateLimit(userId);
      if (!rateCheck.allowed) {
        res.status(429).json({
          success: false,
          error: `Rate limit reached. Please wait ${rateCheck.retryAfterSec} seconds before requesting again.`,
        });
        return;
      }

      const calcIdParam =
        req.body?.calculationId !== undefined ? req.body.calculationId : req.body?.calculation_id;
      let calcRow:
        | { id: number; input_json: string; result_json: string }
        | undefined;

      if (calcIdParam !== undefined && calcIdParam !== null) {
        const calcId = parsePositiveIntId(calcIdParam);
        if (!calcId) {
          res.status(400).json({ success: false, error: 'Invalid calculationId.' });
          return;
        }
        calcRow = db
          .prepare('SELECT id, input_json, result_json FROM tax_calculations WHERE id = ? AND user_id = ?')
          .get(calcId, userId) as
          | { id: number; input_json: string; result_json: string }
          | undefined;
        if (!calcRow) {
          res.status(404).json({ success: false, error: 'Calculation not found.' });
          return;
        }
      } else {
        calcRow = db
          .prepare(
            'SELECT id, input_json, result_json FROM tax_calculations WHERE user_id = ? ORDER BY id DESC LIMIT 1'
          )
          .get(userId) as
          | { id: number; input_json: string; result_json: string }
          | undefined;
      }

      if (!calcRow) {
        res.status(400).json({
          success: false,
          error: 'Save a tax calculation first to generate personalized recommendations.',
        });
        return;
      }

      const calcInput = JSON.parse(calcRow.input_json) as TaxInput;
      const calcResult = JSON.parse(calcRow.result_json) as TaxCalculationOutput;
      const detRecommendations = buildRecommendationAnalysis(calcInput, calcResult);

      const profileRow = db
        .prepare(
          'SELECT age_group, employment_type, is_metro, default_fy FROM user_profiles WHERE user_id = ?'
        )
        .get(userId) as
        | { age_group: string; employment_type: string; is_metro: number; default_fy: string }
        | undefined;

      let aiExplanation: string | null = null;
      let aiError: string | null = null;
      try {
        aiExplanation = await aiRecommendationsFn({
          latestCalculation: calcResult,
          deterministicRecommendations: detRecommendations,
          profile: {
            ageGroup: profileRow?.age_group || 'below60',
            employmentType: profileRow?.employment_type || 'salaried',
            isMetro: profileRow ? Boolean(profileRow.is_metro) : true,
            defaultFy: profileRow?.default_fy || 'FY 2025-26',
          },
        });
      } catch (err) {
        console.error('AI recommendation error', getSafeErrorLogMeta(err));
        const formatted = formatAiClientError(err);
        aiError =
          formatted.status === 500
            ? 'Gemini AI advisory service is currently unavailable. Deterministic recommendations are shown above.'
            : formatted.message;
      }

      res.json({
        success: true,
        calculation_id: calcRow.id,
        tax_year: calcResult.financialYear,
        rule_version: calcResult.ruleVersion,
        recommendations: detRecommendations,
        ai_explanation: aiExplanation,
        ai_available: aiExplanation !== null,
        ai_error: aiError,
      });
    })
  );

  // Financial Reports & PDF Download
  app.get('/api/reports', requireAuth, (req: AuthenticatedRequest, res) => {
    const reports = db
      .prepare(
        `SELECT r.id, r.calculation_id, r.report_title, r.financial_year,
                r.file_name, r.file_format, r.file_size_bytes, r.created_at,
                c.old_tax, c.new_tax, c.recommended_regime, c.potential_savings
         FROM generated_reports r
         JOIN tax_calculations c ON c.id = r.calculation_id
         WHERE r.user_id = ?
         ORDER BY r.id DESC`
      )
      .all(req.user!.id);
    res.json({ reports });
  });

  app.post(
    '/api/reports/generate',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const userId = req.user!.id;
      const calculationId = parsePositiveIntId(
        req.body?.calculationId !== undefined ? req.body.calculationId : req.body?.calculation_id
      );
      if (!calculationId) {
        res.status(400).json({ success: false, error: 'Valid calculationId is required.' });
        return;
      }

      const calcRow = db
        .prepare(
          'SELECT id, financial_year, title, created_at, result_json FROM tax_calculations WHERE id = ? AND user_id = ?'
        )
        .get(calculationId, userId) as
        | { id: number; financial_year: string; title: string; created_at: string; result_json: string }
        | undefined;

      if (!calcRow) {
        res.status(404).json({ error: 'Calculation record not found for report generation.' });
        return;
      }

      const reportTitle = sanitizeText(
        req.body?.reportTitle || `${calcRow.title} — Tax Advisory Report`,
        120
      );

      const pdfBuffer = await generateTaxReportPdfBuffer({
        reportTitle,
        userName: req.user!.fullName,
        userEmail: req.user!.email,
        generatedAt: calcRow.created_at,
        calculation: JSON.parse(calcRow.result_json) as TaxCalculationOutput,
        calculationId: calcRow.id,
      });
      const fileName = `tax_report_calc_${calcRow.id}.pdf`;

      const insert = db
        .prepare(
          `INSERT INTO generated_reports (user_id, calculation_id, report_title, financial_year, file_name, file_format, file_size_bytes)
           VALUES (?, ?, ?, ?, ?, 'application/pdf', ?)`
        )
        .run(userId, calcRow.id, reportTitle, calcRow.financial_year, fileName, pdfBuffer.length);

      const report = db
        .prepare(
          `SELECT r.id, r.calculation_id, r.report_title, r.financial_year,
                  r.file_name, r.file_format, r.file_size_bytes, r.created_at,
                  c.old_tax, c.new_tax, c.recommended_regime, c.potential_savings
           FROM generated_reports r
           JOIN tax_calculations c ON c.id = r.calculation_id
           WHERE r.id = ? AND r.user_id = ?`
        )
        .get(Number(insert.lastInsertRowid), userId);

      res.status(201).json({ report });
    })
  );

  app.get(
    '/api/tax/report/:calculationId',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const userId = req.user!.id;
      const calcId = parsePositiveIntId(req.params.calculationId);
      if (!calcId) {
        res.status(400).json({ success: false, error: 'Invalid calculation ID.' });
        return;
      }

      const calcRow = db
        .prepare('SELECT id, title, created_at, result_json FROM tax_calculations WHERE id = ? AND user_id = ?')
        .get(calcId, userId) as
        | { id: number; title: string; created_at: string; result_json: string }
        | undefined;

      if (!calcRow) {
        res.status(404).json({ success: false, error: 'Calculation not found.' });
        return;
      }

      const calculation = JSON.parse(calcRow.result_json) as TaxCalculationOutput;
      const pdfBuffer = await generateTaxReportPdfBuffer({
        reportTitle: `${calcRow.title} — Tax Advisory Report`,
        userName: req.user!.fullName,
        userEmail: req.user!.email,
        generatedAt: calcRow.created_at,
        calculation,
        calculationId: calcRow.id,
      });

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="tax_calculation_${calcRow.id}.pdf"`);
      res.send(pdfBuffer);
    })
  );

  app.get(
    '/api/reports/:id/pdf',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const userId = req.user!.id;
      const reportId = parsePositiveIntId(req.params.id);
      if (!reportId) {
        res.status(400).json({ success: false, error: 'Invalid report ID.' });
        return;
      }

      const row = db
        .prepare(
          `SELECT r.report_title, r.created_at, r.calculation_id, c.result_json
           FROM generated_reports r
           JOIN tax_calculations c ON c.id = r.calculation_id
           WHERE r.id = ? AND r.user_id = ?`
        )
        .get(reportId, userId) as
        | { report_title: string; created_at: string; calculation_id: number; result_json: string }
        | undefined;

      if (!row) {
        res.status(404).json({ error: 'Report not found.' });
        return;
      }

      const calculation = JSON.parse(row.result_json) as TaxCalculationOutput;
      const pdfBuffer = await generateTaxReportPdfBuffer({
        reportTitle: row.report_title,
        userName: req.user!.fullName,
        userEmail: req.user!.email,
        generatedAt: row.created_at,
        calculation,
        calculationId: row.calculation_id,
      });

      const safeFilename = row.report_title.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 50);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}.pdf"`);
      res.send(pdfBuffer);
    })
  );

  app.delete('/api/reports/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const reportId = parsePositiveIntId(req.params.id);
    if (!reportId) {
      res.status(400).json({ success: false, error: 'Invalid report ID.' });
      return;
    }
    const info = db
      .prepare('DELETE FROM generated_reports WHERE id = ? AND user_id = ?')
      .run(reportId, req.user!.id);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }
    res.json({ deleted: true });
  });

  // Consistent JSON 404 handler for unknown /api routes (must run before Vite/SPA fallback)
  app.use('/api', (_req, res) => {
    res.status(404).json({ success: false, error: 'API endpoint not found.' });
  });

  // Global Express JSON error handler (malformed/oversized JSON & forwarded sync/async failures)
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }

    const bodyErr = err as { type?: string; status?: number; statusCode?: number };
    if (
      err instanceof SyntaxError &&
      'body' in err &&
      (bodyErr.type === 'entity.parse.failed' || bodyErr.status === 400 || bodyErr.statusCode === 400)
    ) {
      res.status(400).json({ success: false, error: 'Invalid JSON request body.' });
      return;
    }

    if (
      bodyErr?.type === 'entity.too.large' ||
      bodyErr?.status === 413 ||
      bodyErr?.statusCode === 413
    ) {
      res.status(413).json({ success: false, error: 'Request payload is too large.' });
      return;
    }

    console.error('Unhandled server error', getSafeErrorLogMeta(err));
    res.status(500).json({ success: false, error: 'Internal server error.' });
  });

  return app;
}

async function startServer() {
  const app = createApp();
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const serverDir = path.dirname(fileURLToPath(import.meta.url));
    const distPath = path.resolve(serverDir, 'dist');
    const indexHtmlPath = path.join(distPath, 'index.html');
    if (!fs.existsSync(indexHtmlPath)) {
      console.warn('Production frontend build not found. Run "npm run build" before starting in production.');
    }
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      if (!fs.existsSync(indexHtmlPath)) {
        res.status(503).send('Application build is not available. Run "npm run build" first.');
        return;
      }
      res.sendFile(indexHtmlPath);
    });
  }

  const sessionCleanupTimer = setInterval(() => {
    try {
      pruneExpiredSessions();
    } catch {
      // Best-effort cleanup; ignore transient errors
    }
  }, 60 * 60 * 1000);
  sessionCleanupTimer.unref();

  const PORT = Number(process.env.PORT || 3000);
  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Tax Saving Assistant server listening on http://0.0.0.0:${PORT}`);
  });

  let isShuttingDown = false;
  const shutdown = (signal: NodeJS.Signals) => {
    if (isShuttingDown) {
      return;
    }
    isShuttingDown = true;
    console.log(`Received ${signal}. Starting graceful shutdown...`);
    clearInterval(sessionCleanupTimer);

    const forceExitTimer = setTimeout(() => {
      console.error('Graceful shutdown timed out; exiting.');
      process.exit(1);
    }, 10_000);
    forceExitTimer.unref();

    const closeDatabase = (): number => {
      try {
        db.close();
        return 0;
      } catch (dbErr) {
        console.error('Failed to close SQLite database cleanly', getSafeErrorLogMeta(dbErr));
        return 1;
      }
    };

    try {
      server.close((closeErr?: Error) => {
        clearTimeout(forceExitTimer);
        let exitCode = 0;
        if (closeErr) {
          console.error('Failed to close HTTP server cleanly', getSafeErrorLogMeta(closeErr));
          exitCode = 1;
        }
        if (closeDatabase() !== 0) {
          exitCode = 1;
        }
        process.exit(exitCode);
      });
    } catch (serverErr) {
      clearTimeout(forceExitTimer);
      console.error('Error initiating HTTP server shutdown', getSafeErrorLogMeta(serverErr));
      closeDatabase();
      process.exit(1);
    }
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

if (process.argv[1] && process.argv[1].endsWith('server.ts')) {
  startServer();
}
