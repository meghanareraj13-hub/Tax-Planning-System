import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { db, hashToken, pruneExpiredSessions } from '../src/db/database.ts';
import { createApp } from '../server.ts';

let server: http.Server;
let baseUrl: string;

test.before(async () => {
  const app = createApp();
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const addr = server.address() as { port: number };
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

test.after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

test('Auth, Income CRUD, Calculation persistence, Milestone 2 endpoints, Access Control, and PDF Generation', async () => {
  const uniqueEmailA = `taxuser_a_${Date.now()}@example.in`;
  const uniqueEmailB = `taxuser_b_${Date.now()}@example.in`;

  // 0. Public deductions catalog endpoint
  const catRes = await fetch(`${baseUrl}/api/tax/deductions?tax_year=FY+2025-26`);
  assert.equal(catRes.status, 200);
  const catData = (await catRes.json()) as {
    success: boolean;
    tax_year: string;
    categories: Array<{ section: string }>;
  };
  assert.equal(catData.success, true);
  assert.equal(catData.tax_year, 'FY 2025-26');
  assert.ok(catData.categories.length >= 9);

  // 1. Unauthenticated protected route must return 401
  const unauthRes = await fetch(`${baseUrl}/api/tax/history`);
  assert.equal(unauthRes.status, 401);

  // 2. Register User A
  const regA = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Meera Iyer',
      email: uniqueEmailA,
      password: 'Password@123',
    }),
  });
  assert.equal(regA.status, 201);
  const dataA = (await regA.json()) as { token: string };
  assert.ok(dataA.token);

  // 3. Invalid password login returns 401
  const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: uniqueEmailA, password: 'WrongPassword' }),
  });
  assert.equal(badLogin.status, 401);

  // 3b. Invalid tax inputs return 400 structured errors
  const badTaxCalc = await fetch(`${baseUrl}/api/tax/calculate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${dataA.token}`,
    },
    body: JSON.stringify({
      financialYear: 'FY 2025-26',
      grossSalary: -5000,
    }),
  });
  assert.equal(badTaxCalc.status, 400);

  const unsupportedCatCalc = await fetch(`${baseUrl}/api/tax/calculate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${dataA.token}`,
    },
    body: JSON.stringify({
      financialYear: 'FY 2025-26',
      incomeCategory: 'crypto_vda',
      grossSalary: 1000000,
    }),
  });
  assert.equal(unsupportedCatCalc.status, 400);

  // 4. Create & Update Income record for User A
  const incRes = await fetch(`${baseUrl}/api/income`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${dataA.token}`,
    },
    body: JSON.stringify({
      label: 'FY 2025-26 Tech Salary',
      financialYear: 'FY 2025-26',
      grossSalary: 1600000,
    }),
  });
  assert.equal(incRes.status, 201);
  const incData = (await incRes.json()) as { record: { id: number } };

  const updInc = await fetch(`${baseUrl}/api/income/${incData.record.id}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${dataA.token}`,
    },
    body: JSON.stringify({
      label: 'FY 2025-26 Updated Salary',
      financialYear: 'FY 2025-26',
      grossSalary: 1750000,
    }),
  });
  assert.equal(updInc.status, 200);

  // 4b. Profile Update & Deductions CRUD & Optimize
  const profUpd = await fetch(`${baseUrl}/api/profile`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${dataA.token}`,
    },
    body: JSON.stringify({
      fullName: 'Meera Iyer',
      ageGroup: 'below60',
      employmentType: 'salaried',
      isMetro: true,
      defaultFy: 'FY 2025-26',
    }),
  });
  assert.equal(profUpd.status, 200);

  const dedRes = await fetch(`${baseUrl}/api/deductions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${dataA.token}`,
    },
    body: JSON.stringify({
      label: 'Standard 80C + 80D',
      financialYear: 'FY 2025-26',
      sec80C: 150000,
      sec80DSelf: 25000,
    }),
  });
  assert.equal(dedRes.status, 201);
  const dedData = (await dedRes.json()) as { record: { id: number } };

  const optRes = await fetch(`${baseUrl}/api/tax/optimize`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${dataA.token}`,
    },
    body: JSON.stringify({
      financialYear: 'FY 2025-26',
      grossSalary: 1750000,
      sec80C: 50000,
    }),
  });
  assert.equal(optRes.status, 200);
  const optData = (await optRes.json()) as { optimisationOpportunities: Array<{ section: string }> };
  assert.ok(optData.optimisationOpportunities.length > 0);

  // 5. Calculate & Save Tax Calculation (Milestone 2 JSON contract)
  const calcRes = await fetch(`${baseUrl}/api/tax/calculate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${dataA.token}`,
    },
    body: JSON.stringify({
      title: 'Test Assessment FY25-26',
      financialYear: 'FY 2025-26',
      grossSalary: 1600000,
      sec80C: 150000,
    }),
  });
  assert.equal(calcRes.status, 200);
  const calcData = (await calcRes.json()) as {
    success: boolean;
    tax_year: string;
    recommended_regime: string;
    potential_savings: number;
    calculationId: number;
    summary: { recommendedTaxRegime: string };
  };
  assert.equal(calcData.success, true);
  assert.equal(calcData.tax_year, 'FY 2025-26');
  assert.ok(calcData.calculationId);
  assert.ok(calcData.summary.recommendedTaxRegime);

  // 5b. Compare & Summary & AI Recommendations endpoints
  const cmpRes = await fetch(`${baseUrl}/api/tax/compare?calculationId=${calcData.calculationId}`, {
    headers: { Authorization: `Bearer ${dataA.token}` },
  });
  assert.equal(cmpRes.status, 200);
  const cmpData = (await cmpRes.json()) as { success: boolean; calculation_id: number };
  assert.equal(cmpData.success, true);
  assert.equal(cmpData.calculation_id, calcData.calculationId);

  const sumRes = await fetch(`${baseUrl}/api/tax/summary/${calcData.calculationId}`, {
    headers: { Authorization: `Bearer ${dataA.token}` },
  });
  assert.equal(sumRes.status, 200);
  const sumData = (await sumRes.json()) as { success: boolean; summary: { taxYear: string } };
  assert.equal(sumData.summary.taxYear, 'FY 2025-26');

  const aiRecRes = await fetch(`${baseUrl}/api/ai/recommendations`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${dataA.token}`,
    },
    body: JSON.stringify({ calculationId: calcData.calculationId }),
  });
  assert.equal(aiRecRes.status, 200);
  const aiRecData = (await aiRecRes.json()) as {
    success: boolean;
    recommendations: { unusedDeductionOpportunities: unknown[] };
  };
  assert.equal(aiRecData.success, true);
  assert.ok(aiRecData.recommendations.unusedDeductionOpportunities.length > 0);

  const emptyAskRes = await fetch(`${baseUrl}/api/ai/ask`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${dataA.token}`,
    },
    body: JSON.stringify({ question: '   ' }),
  });
  assert.equal(emptyAskRes.status, 400);

  // 6. Direct calculation PDF & saved report PDF generation
  const directPdfRes = await fetch(`${baseUrl}/api/tax/report/${calcData.calculationId}`, {
    headers: { Authorization: `Bearer ${dataA.token}` },
  });
  assert.equal(directPdfRes.status, 200);
  assert.equal(directPdfRes.headers.get('content-type'), 'application/pdf');
  const directPdfBuf = Buffer.from(await directPdfRes.arrayBuffer());
  assert.equal(directPdfBuf.subarray(0, 4).toString('utf8'), '%PDF');

  const repRes = await fetch(`${baseUrl}/api/reports/generate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${dataA.token}`,
    },
    body: JSON.stringify({ calculationId: calcData.calculationId }),
  });
  assert.equal(repRes.status, 201);
  const repData = (await repRes.json()) as { report: { id: number; file_size_bytes: number } };
  assert.ok(repData.report.file_size_bytes > 0);

  const pdfRes = await fetch(`${baseUrl}/api/reports/${repData.report.id}/pdf`, {
    headers: { Authorization: `Bearer ${dataA.token}` },
  });
  assert.equal(pdfRes.status, 200);
  assert.equal(pdfRes.headers.get('content-type'), 'application/pdf');
  const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
  assert.ok(pdfBuf.subarray(0, 4).toString('utf8') === '%PDF');

  const delRep = await fetch(`${baseUrl}/api/reports/${repData.report.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${dataA.token}` },
  });
  assert.equal(delRep.status, 200);

  const delDed = await fetch(`${baseUrl}/api/deductions/${dedData.record.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${dataA.token}` },
  });
  assert.equal(delDed.status, 200);

  // 7. Register User B and verify User B cannot access/delete User A's records (user-level isolation)
  const regB = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Rohan Nair',
      email: uniqueEmailB,
      password: 'Password@456',
    }),
  });
  assert.equal(regB.status, 201);
  const dataB = (await regB.json()) as { token: string };

  const crossSummary = await fetch(`${baseUrl}/api/tax/summary/${calcData.calculationId}`, {
    headers: { Authorization: `Bearer ${dataB.token}` },
  });
  assert.equal(crossSummary.status, 404);

  const crossPdf = await fetch(`${baseUrl}/api/tax/report/${calcData.calculationId}`, {
    headers: { Authorization: `Bearer ${dataB.token}` },
  });
  assert.equal(crossPdf.status, 404);

  const crossDelete = await fetch(`${baseUrl}/api/tax/history/${calcData.calculationId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${dataB.token}` },
  });
  assert.equal(crossDelete.status, 404);

  // 8. Logout invalidates token
  const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${dataA.token}` },
  });
  assert.equal(logoutRes.status, 200);

  const afterLogout = await fetch(`${baseUrl}/api/profile`, {
    headers: { Authorization: `Bearer ${dataA.token}` },
  });
  assert.equal(afterLogout.status, 401);
});

test('Stage 2A: Malformed/oversized JSON, unknown /api 404, invalid IDs, and expired sessions', async () => {
  // 1. Malformed JSON returns structured 400 JSON (not HTML)
  for (const endpoint of ['/api/tax/preview', '/api/auth/login']) {
    const res = await fetch(`${baseUrl}${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"broken": ',
    });
    assert.equal(res.status, 400);
    assert.ok((res.headers.get('content-type') || '').includes('application/json'));
    const body = (await res.json()) as { success: boolean; error: string };
    assert.equal(body.success, false);
    assert.equal(body.error, 'Invalid JSON request body.');
  }

  // 2. Oversized JSON payload (>1MB) returns structured 413 JSON
  const oversizedRes = await fetch(`${baseUrl}/api/tax/preview`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'x'.repeat(1_200_000) }),
  });
  assert.equal(oversizedRes.status, 413);
  assert.ok((oversizedRes.headers.get('content-type') || '').includes('application/json'));
  const oversizedBody = (await oversizedRes.json()) as { success: boolean; error: string };
  assert.equal(oversizedBody.success, false);
  assert.equal(oversizedBody.error, 'Request payload is too large.');

  // 3. Unknown /api routes return consistent 404 JSON
  for (const [method, endpoint] of [
    ['GET', '/api/nonexistent'],
    ['POST', '/api/does/not/exist'],
    ['GET', '/api'],
  ] as const) {
    const res = await fetch(`${baseUrl}${endpoint}`, { method });
    assert.equal(res.status, 404);
    assert.ok((res.headers.get('content-type') || '').includes('application/json'));
    const body = (await res.json()) as { success: boolean; error: string };
    assert.equal(body.success, false);
    assert.equal(body.error, 'API endpoint not found.');
  }

  // Register a dedicated user for ID validation and expired-session checks
  const email = `stage2a_ids_${Date.now()}@example.in`;
  const regRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Stage2A Tester',
      email,
      password: 'Password@123',
    }),
  });
  assert.equal(regRes.status, 201);
  const { token, user } = (await regRes.json()) as { token: string; user: { id: number } };
  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };

  // 4. Invalid / non-numeric route, query, and body IDs return 400 JSON
  const invalidIdChecks: Array<{
    method: 'GET' | 'POST' | 'PUT' | 'DELETE';
    path: string;
    body?: Record<string, unknown>;
  }> = [
    { method: 'PUT', path: '/api/income/abc', body: { financialYear: 'FY 2025-26', grossSalary: 1000 } },
    { method: 'DELETE', path: '/api/income/0' },
    { method: 'DELETE', path: '/api/deductions/-1' },
    { method: 'GET', path: '/api/tax/compare?calculationId=abc' },
    { method: 'GET', path: '/api/tax/compare?calculationId=' },
    { method: 'GET', path: '/api/tax/summary/abc' },
    { method: 'DELETE', path: '/api/tax/history/1.5' },
    { method: 'GET', path: '/api/tax/report/abc' },
    { method: 'POST', path: '/api/reports/generate', body: { calculationId: 'abc' } },
    { method: 'POST', path: '/api/reports/generate', body: {} },
    { method: 'GET', path: '/api/reports/abc/pdf' },
    { method: 'DELETE', path: '/api/reports/0' },
    { method: 'POST', path: '/api/ai/ask', body: { question: 'Which regime?', calculationId: 'abc' } },
    { method: 'POST', path: '/api/ai/recommendations', body: { calculationId: -5 } },
  ];

  for (const check of invalidIdChecks) {
    const res = await fetch(`${baseUrl}${check.path}`, {
      method: check.method,
      headers: check.body ? authHeaders : { Authorization: `Bearer ${token}` },
      body: check.body ? JSON.stringify(check.body) : undefined,
    });
    assert.equal(res.status, 400, `Expected 400 for ${check.method} ${check.path}`);
    assert.ok((res.headers.get('content-type') || '').includes('application/json'));
    const body = (await res.json()) as { success: boolean; error: string };
    assert.equal(body.success, false);
    assert.ok(body.error.length > 0);
  }

  // 5. Expired session token returns 401 and removes expired session from DB
  db.prepare(`UPDATE sessions SET expires_at = '2000-01-01T00:00:00.000Z' WHERE user_id = ?`).run(
    user.id
  );
  const expiredRes = await fetch(`${baseUrl}/api/profile`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(expiredRes.status, 401);
  const expiredBody = (await expiredRes.json()) as { error: string };
  assert.match(expiredBody.error, /expired/i);
  const remainingSession = db
    .prepare('SELECT id FROM sessions WHERE token_hash = ?')
    .get(hashToken(token));
  assert.equal(remainingSession, undefined);
});

test('Stage 2A: Global error handler forwards async/sync failures as safe 500 JSON', async () => {
  const email = `stage2a_err_${Date.now()}@example.in`;
  const regRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Global Error Tester',
      email,
      password: 'Password@123',
    }),
  });
  assert.equal(regRes.status, 201);
  const { token, user } = (await regRes.json()) as { token: string; user: { id: number } };

  // Insert corrupted JSON into a test-only calculation row to trigger sync & async handler errors
  const insertCorrupt = db
    .prepare(
      `INSERT INTO tax_calculations (
        user_id, financial_year, rule_version, title, input_json, result_json,
        gross_income, total_deductions, old_taxable_income, new_taxable_income,
        old_tax, new_tax, recommended_regime, potential_savings
      ) VALUES (?, 'FY 2025-26', '2025.1-FA-2025', 'Corrupt Test Row', '{bad', '{bad', 0, 0, 0, 0, 0, 0, 'new', 0)`
    )
    .run(user.id);
  const corruptId = Number(insertCorrupt.lastInsertRowid);

  const asyncAndSyncChecks: Array<{
    method: 'GET' | 'POST';
    path: string;
    body?: Record<string, unknown>;
  }> = [
    { method: 'POST', path: '/api/reports/generate', body: { calculationId: corruptId } },
    { method: 'POST', path: '/api/ai/recommendations', body: { calculationId: corruptId } },
    { method: 'GET', path: `/api/tax/report/${corruptId}` },
    { method: 'GET', path: `/api/tax/compare?calculationId=${corruptId}` },
  ];

  const capturedLogs: string[] = [];
  const origConsoleError = console.error;
  console.error = (...args: unknown[]) => {
    capturedLogs.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
  };
  try {
    for (const check of asyncAndSyncChecks) {
      const res = await fetch(`${baseUrl}${check.path}`, {
        method: check.method,
        headers: check.body
          ? { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
          : { Authorization: `Bearer ${token}` },
        body: check.body ? JSON.stringify(check.body) : undefined,
      });
      assert.equal(res.status, 500, `Expected 500 for ${check.method} ${check.path}`);
      assert.ok((res.headers.get('content-type') || '').includes('application/json'));
      const rawText = await res.text();
      assert.ok(!rawText.includes('SyntaxError'), 'Must not leak error class/stack trace');
      const body = JSON.parse(rawText) as { success: boolean; error: string };
      assert.equal(body.success, false);
      assert.equal(body.error, 'Internal server error.');
    }
  } finally {
    console.error = origConsoleError;
  }
  assert.equal(capturedLogs.length, asyncAndSyncChecks.length);
  for (const logLine of capturedLogs) {
    assert.ok(logLine.includes('Unhandled server error'));
    assert.ok(logLine.includes('SyntaxError'));
    assert.ok(!logLine.includes('{bad'));
    assert.ok(!logLine.includes('position'));
  }
});

test('Stage 2A: AI error sanitization, 503 missing key, and 429 rate-limit responses', async () => {
  const email = `stage2a_ai_${Date.now()}@example.in`;
  const regRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'AI Error Tester',
      email,
      password: 'Password@123',
    }),
  });
  assert.equal(regRes.status, 201);
  const { token } = (await regRes.json()) as { token: string };

  const calcRes = await fetch(`${baseUrl}/api/tax/calculate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      title: 'AI Error Calc',
      financialYear: 'FY 2025-26',
      grossSalary: 1400000,
    }),
  });
  assert.equal(calcRes.status, 200);
  const { calculationId } = (await calcRes.json()) as { calculationId: number };

  // 1. Isolated server with mocked upstream AI errors verifying sanitization & 429/503 pass-through
  const mockedApp = createApp({
    aiService: {
      generateTaxAdvice: async ({ question }) => {
        if (question.includes('trigger-429')) {
          throw Object.assign(new Error('Upstream quota exceeded raw detail'), { status: 429 });
        }
        if (question.includes('trigger-503')) {
          throw Object.assign(
            new Error('{"error":{"code":503,"message":"RAW_UPSTREAM_OVERLOAD_JSON"}}'),
            { status: 503 }
          );
        }
        throw new Error('INTERNAL_UPSTREAM_HOST=https://internal.example/key=sensitive');
      },
      generatePersonalizedRecommendations: async () => {
        throw new Error('INTERNAL_UPSTREAM_HOST=https://internal.example/key=sensitive');
      },
    },
  });
  const mockServer = mockedApp.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => mockServer.once('listening', resolve));
  const mockAddr = mockServer.address() as { port: number };
  const mockUrl = `http://127.0.0.1:${mockAddr.port}`;

  const capturedAiLogs: string[] = [];
  const origAiConsoleError = console.error;
  console.error = (...args: unknown[]) => {
    capturedAiLogs.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
  };

  try {
    const upstream500 = await fetch(`${mockUrl}/api/ai/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ question: 'How much tax?', calculationId }),
    });
    assert.equal(upstream500.status, 500);
    const upstream500Text = await upstream500.text();
    assert.ok(!upstream500Text.includes('INTERNAL_UPSTREAM_HOST'));
    assert.ok(!upstream500Text.includes('sensitive'));
    const upstream500Body = JSON.parse(upstream500Text) as { success: boolean; error: string };
    assert.equal(upstream500Body.success, false);
    assert.equal(
      upstream500Body.error,
      'Unable to reach Gemini AI advisory service. Please try again later.'
    );

    const recFallback = await fetch(`${mockUrl}/api/ai/recommendations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ calculationId }),
    });
    assert.equal(recFallback.status, 200);
    const recText = await recFallback.text();
    assert.ok(!recText.includes('INTERNAL_UPSTREAM_HOST'));
    assert.ok(!recText.includes('sensitive'));
    const recBody = JSON.parse(recText) as {
      success: boolean;
      ai_available: boolean;
      ai_error: string;
    };
    assert.equal(recBody.success, true);
    assert.equal(recBody.ai_available, false);
    assert.match(recBody.ai_error, /currently unavailable/i);

    const upstream429 = await fetch(`${mockUrl}/api/ai/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ question: 'trigger-429 please', calculationId }),
    });
    assert.equal(upstream429.status, 429);
    const body429 = (await upstream429.json()) as { success: boolean; error: string };
    assert.equal(body429.success, false);
    assert.match(body429.error, /rate-limited/i);

    const upstream503 = await fetch(`${mockUrl}/api/ai/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ question: 'trigger-503 please', calculationId }),
    });
    assert.equal(upstream503.status, 503);
    const upstream503Text = await upstream503.text();
    assert.ok(!upstream503Text.includes('RAW_UPSTREAM_OVERLOAD_JSON'));
    const body503 = JSON.parse(upstream503Text) as { success: boolean; error: string };
    assert.equal(body503.success, false);
    assert.match(body503.error, /temporarily unavailable/i);
  } finally {
    console.error = origAiConsoleError;
    await new Promise<void>((resolve) => mockServer.close(() => resolve()));
  }

  assert.equal(capturedAiLogs.length, 4);
  for (const logLine of capturedAiLogs) {
    assert.ok(!logLine.includes('INTERNAL_UPSTREAM_HOST'));
    assert.ok(!logLine.includes('sensitive'));
    assert.ok(!logLine.includes('Upstream quota exceeded raw detail'));
    assert.ok(!logLine.includes('RAW_UPSTREAM_OVERLOAD_JSON'));
    assert.ok(logLine.includes('errorName'));
  }

  // 2. Real app missing GEMINI_API_KEY -> 503 on /api/ai/ask, deterministic fallback on /api/ai/recommendations,
  //    and 429 after 15 requests per minute
  const prevKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = '';
  try {
    const missingKeyRes = await fetch(`${baseUrl}/api/ai/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ question: 'Explain 87A', calculationId }),
    });
    assert.equal(missingKeyRes.status, 503);
    const missingKeyBody = (await missingKeyRes.json()) as { success: boolean; error: string };
    assert.equal(missingKeyBody.success, false);
    assert.match(missingKeyBody.error, /Gemini API key is not configured/i);

    // Requests #1-4 above used 4 slots, #5 here uses slot 5; fill slots 6..15 and assert #16 returns 429
    for (let i = 6; i <= 15; i += 1) {
      const okRes = await fetch(`${baseUrl}/api/ai/recommendations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ calculationId }),
      });
      assert.equal(okRes.status, 200, `Expected 200 on request #${i}`);
    }

    const rateLimitedRes = await fetch(`${baseUrl}/api/ai/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ question: 'Request 16 should hit rate limit', calculationId }),
    });
    assert.equal(rateLimitedRes.status, 429);
    const rateLimitedBody = (await rateLimitedRes.json()) as { success: boolean; error: string };
    assert.equal(rateLimitedBody.success, false);
    assert.match(rateLimitedBody.error, /Rate limit reached/i);
  } finally {
    if (prevKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = prevKey;
    }
  }
});

test('Milestone 5.3: Security headers, auth rate limiting, 504 AI timeout handling, and session pruning', async () => {
  // 1. Security headers (without X-Frame-Options so preview iframes remain supported)
  const healthRes = await fetch(`${baseUrl}/api/health`);
  assert.equal(healthRes.status, 200);
  assert.equal(healthRes.headers.get('x-powered-by'), null);
  assert.equal(healthRes.headers.get('x-frame-options'), null);
  assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(healthRes.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.equal(healthRes.headers.get('permissions-policy'), 'camera=(), microphone=(), geolocation=()');

  // 2. Auth rate limiting on login & register + trust proxy IP separation + 504 AI timeout mapping
  const limitedApp = createApp({
    authRateLimit: { windowMs: 60_000, maxAttempts: 2 },
    aiService: {
      generateTaxAdvice: async () => {
        throw Object.assign(new Error('Gemini request timed out.'), { statusCode: 504 });
      },
    },
  });
  const limitedServer = limitedApp.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => limitedServer.once('listening', resolve));
  const limitedAddr = limitedServer.address() as { port: number };
  const limitedUrl = `http://127.0.0.1:${limitedAddr.port}`;

  try {
    // Login attempts from Client IP 1: 1st & 2nd pass limiter -> 401, 3rd -> 429
    for (let i = 1; i <= 2; i += 1) {
      const res = await fetch(`${limitedUrl}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-For': '203.0.113.10',
        },
        body: JSON.stringify({ email: 'nobody@example.in', password: 'WrongPassword' }),
      });
      assert.equal(res.status, 401);
    }

    const blockedLogin = await fetch(`${limitedUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '203.0.113.10',
      },
      body: JSON.stringify({ email: 'nobody@example.in', password: 'WrongPassword' }),
    });
    assert.equal(blockedLogin.status, 429);
    assert.ok(Number(blockedLogin.headers.get('retry-after')) >= 1);
    const blockedLoginBody = (await blockedLogin.json()) as { success: boolean; error: string };
    assert.equal(blockedLoginBody.success, false);
    assert.match(blockedLoginBody.error, /Too many authentication attempts/i);

    // Different forwarded IP is tracked independently
    const otherIpLogin = await fetch(`${limitedUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '203.0.113.11',
      },
      body: JSON.stringify({ email: 'nobody@example.in', password: 'WrongPassword' }),
    });
    assert.equal(otherIpLogin.status, 401);

    // Register rate limiter
    const validEmail = `m53_reg_${Date.now()}@example.in`;
    const regOk = await fetch(`${limitedUrl}/api/auth/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '203.0.113.20',
      },
      body: JSON.stringify({ fullName: 'M53 User', email: validEmail, password: 'Password@123' }),
    });
    assert.equal(regOk.status, 201);
    const { token, user } = (await regOk.json()) as { token: string; user: { id: number } };

    const regDup = await fetch(`${limitedUrl}/api/auth/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '203.0.113.20',
      },
      body: JSON.stringify({ fullName: 'M53 User', email: validEmail, password: 'Password@123' }),
    });
    assert.equal(regDup.status, 409);

    const regBlocked = await fetch(`${limitedUrl}/api/auth/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '203.0.113.20',
      },
      body: JSON.stringify({ fullName: 'M53 User', email: validEmail, password: 'Password@123' }),
    });
    assert.equal(regBlocked.status, 429);

    // 504 AI timeout response
    const origConsoleError = console.error;
    console.error = () => {};
    try {
      const timeoutRes = await fetch(`${limitedUrl}/api/ai/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ question: 'Summarize regime options' }),
      });
      assert.equal(timeoutRes.status, 504);
      const timeoutBody = (await timeoutRes.json()) as { success: boolean; error: string };
      assert.equal(timeoutBody.success, false);
      assert.match(timeoutBody.error, /timed out/i);
    } finally {
      console.error = origConsoleError;
    }

    // 3. pruneExpiredSessions cleans expired tokens without removing active sessions
    const expiredHash = hashToken(`expired-${Date.now()}`);
    db.prepare('INSERT INTO sessions (user_id, token_hash, expires_at) VALUES (?, ?, ?)').run(
      user.id,
      expiredHash,
      '2000-01-01T00:00:00.000Z'
    );
    const prunedCount = pruneExpiredSessions();
    assert.ok(prunedCount >= 1);
    assert.equal(db.prepare('SELECT id FROM sessions WHERE token_hash = ?').get(expiredHash), undefined);
    assert.ok(db.prepare('SELECT id FROM sessions WHERE token_hash = ?').get(hashToken(token)));
  } finally {
    await new Promise<void>((resolve) => limitedServer.close(() => resolve()));
  }
});
