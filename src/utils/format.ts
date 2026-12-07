export function formatInr(amount: number | undefined | null): string {
  const safe = typeof amount === 'number' && Number.isFinite(amount) ? Math.round(amount) : 0;
  const sign = safe < 0 ? '-' : '';
  return `${sign}₹${Math.abs(safe).toLocaleString('en-IN')}`;
}

export function formatDateShort(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso.endsWith('Z') ? iso : `${iso}Z`);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export const EMPTY_TAX_INPUT = {
  financialYear: 'FY 2025-26' as const,
  ageGroup: 'below60' as const,
  employmentType: 'salaried' as const,
  isMetro: true,
  isGovtEmployee: false,
  grossSalary: 0,
  basicPlusDa: 0,
  hraReceived: 0,
  rentPaid: 0,
  ltaClaimed: 0,
  professionalTax: 0,
  selfOccupiedLoanInterest: 0,
  rentalIncome: 0,
  municipalTaxesPaid: 0,
  letOutLoanInterest: 0,
  businessNetProfit: 0,
  stcg111A: 0,
  ltcg112A: 0,
  otherStcg: 0,
  savingsInterest: 0,
  fdOtherInterest: 0,
  dividendIncome: 0,
  unsupportedIncomeAmount: 0,
  unsupportedIncomeCategory: '',
  sec80C: 0,
  sec80CCD1B: 0,
  sec80CCD2: 0,
  sec80DSelf: 0,
  sec80DParents: 0,
  parentsSenior: false,
  sec80E: 0,
  sec80G: 0,
  sec80TT: 0,
};
