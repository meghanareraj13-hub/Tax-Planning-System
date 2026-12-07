import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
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

test('Auth, Income CRUD, Calculation persistence, Access Control, and PDF Generation', async () => {
  const uniqueEmailA = `taxuser_a_${Date.now()}@example.in`;
  const uniqueEmailB = `taxuser_b_${Date.now()}@example.in`;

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

  // 5. Calculate & Save Tax Calculation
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
  const calcData = (await calcRes.json()) as { calculationId: number };
  assert.ok(calcData.calculationId);

  // 6. Generate & Download real PDF report
  const repRes = await fetch(`${baseUrl}/api/reports/generate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${dataA.token}`,
    },
    body: JSON.stringify({ calculationId: calcData.calculationId }),
  });
  assert.equal(repRes.status, 201);
  const repData = (await repRes.json()) as { report: { id: number } };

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

  // 7. Register User B and verify User B cannot delete User A's calculation (user-level isolation)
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
