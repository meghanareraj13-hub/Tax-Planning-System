# Indian Tax Rules Verification (FY 2024-25 & FY 2025-26)

This document details the statutory Indian Income Tax rules implemented deterministically in both `/src/tax_engine/` (TypeScript) and `/backend/app/tax_engine/` (Python).

## 1. Financial Year 2024-25 (AY 2025-26)

### New Tax Regime (Section 115BAC — Finance Act No. 2, 2024)
- **Standard Deduction**: ₹75,000 for salaried individuals and pensioners.
- **Slabs (All Resident Individuals)**:
  - ₹0 – ₹3,00,000: 0%
  - ₹3,00,001 – ₹7,00,000: 5%
  - ₹7,00,001 – ₹10,00,000: 10%
  - ₹10,00,001 – ₹12,00,000: 15%
  - ₹12,00,001 – ₹15,00,000: 20%
  - Above ₹15,00,000: 30%
- **Section 87A Rebate**: Up to ₹25,000 if normal taxable income is $\le$ ₹7,00,000, with Marginal Relief immediately above ₹7,00,000.
- **Allowed Deductions**: Standard deduction (₹75,000), Employer NPS u/s 80CCD(2) up to 14% of Basic + DA.

### Old Tax Regime (FY 2024-25 & FY 2025-26)
- **Standard Deduction**: ₹50,000 for salaried individuals and pensioners.
- **Slabs**:
  - Below 60 years: 0% up to ₹2.5L, 5% (₹2.5L–₹5L), 20% (₹5L–₹10L), 30% (>₹10L).
  - Senior Citizen (60–79 years): 0% up to ₹3L, 5% (₹3L–₹5L), 20% (₹5L–₹10L), 30% (>₹10L).
  - Super Senior Citizen (80+ years): 0% up to ₹5L, 20% (₹5L–₹10L), 30% (>₹10L).
- **Section 87A Rebate**: Up to ₹12,500 if normal taxable income is $\le$ ₹5,00,000.
- **Exemptions & Deductions**: HRA u/s 10(13A), LTA u/s 10(5), Professional Tax u/s 16(iii) (max ₹2,500), Home Loan Interest u/s 24(b) (max ₹2,00,000 self-occupied / ₹2,00,000 HP loss set-off u/s 71(3A)), 80C (₹1,50,000), 80CCD(1B) (₹50,000), 80CCD(2) (10% private / 14% govt), 80D (₹25k/₹50k self + ₹25k/₹50k parents), 80E, 80G (conservative 10% AGTI estimate), 80TTA (₹10,000) / 80TTB (₹50,000).

## 2. Financial Year 2025-26 (AY 2026-27)

### New Tax Regime (Section 115BAC — Finance Act 2025)
- **Standard Deduction**: ₹75,000 for salaried individuals and pensioners.
- **Revised Slabs**:
  - ₹0 – ₹4,00,000: 0%
  - ₹4,00,001 – ₹8,00,000: 5%
  - ₹8,00,001 – ₹12,00,000: 10%
  - ₹12,00,001 – ₹16,00,000: 15%
  - ₹16,00,001 – ₹20,00,000: 20%
  - ₹20,00,001 – ₹24,00,000: 25%
  - Above ₹24,00,000: 30%
- **Section 87A Rebate**: Up to ₹60,000 for normal taxable income $\le$ ₹12,00,000 (making salaried income up to ₹12,75,000 effectively zero-tax before special-rate capital gains), with Marginal Relief just above ₹12,00,000.

## 3. Surcharge, Cess, and Capital Gains
- **Health & Education Cess**: 4% on (Tax + Surcharge).
- **Surcharge**: 10% (>₹50L–₹1Cr), 15% (>₹1Cr–₹2Cr), 25% (>₹2Cr in New Regime; >₹2Cr–₹5Cr in Old Regime), 37% (>₹5Cr in Old Regime only), with Marginal Relief and 15% cap on 111A/112A capital gains.
- **Capital Gains (Simplified Estimate)**: STCG u/s 111A at 20%, LTCG u/s 112A at 12.5% above ₹1,25,000 exemption (excluded from 87A rebate).
- **Unsupported Categories**: VDA/Crypto (115BBH), Online Gaming (115BBJ), Foreign Income/DTAA, and Agricultural Income are explicitly surfaced as warnings and excluded from automated slab computation.
