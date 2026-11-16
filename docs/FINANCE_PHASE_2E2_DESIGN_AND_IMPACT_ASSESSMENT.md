# SchoolOS v2 — Finance Phase 2E.2 Technical Design Contract & Implementation Impact Assessment
## Payment Gateways & SchoolOS Platform Commercial Fee Architecture

**Document Version:** 1.0.0  
**Date:** 16 November 2026  
**Status:** APPROVED FOR IMPLEMENTATION  
**Target Database:** `schoolos_v2_test`  
**Baseline Database:** `schoolos_v2_dev` (STRICTLY FROZEN at 21 tables)  

---

## 1. Accounting Design Reconciliation & Canonical Mapping

Rigorous inspection of `finance.repository.ts`, `wallets.service.ts`, `refunds.service.ts`, `payments.service.ts`, and `reconciliation-reports.service.ts` resolves the outstanding design questions:

### 1.1. Wallet Balance GL Mapping (2010 vs 2050)
- **Investigation:** In `STANDARD_CHART_OF_ACCOUNTS` (Stage 1), `GL 2010` was initially labeled "Stored-Value Wallet Liability". However, in Finance Stage 2D.6, `wallets.service.ts` (line 51-64), `payments.service.ts` (line 1421), `refunds.service.ts` (lines 330, 492), and `reconciliation-reports.service.ts` (line 672, 785) formally implemented **`GL 2050` ("Family Wallet Stored-Value Liability")**. Control 7 in the GL integrity scorecard explicitly audits `GL 2050`.
- **Resolution:** `GL 2050` is the authoritative active account. `STANDARD_CHART_OF_ACCOUNTS` in `finance.repository.ts` is updated to include `GL 2050` canonically as `Family Wallet Stored-Value Liability` (Liability, Credit). `GL 2010` remains legacy/unused.

### 1.2. GL 1210 Investigation
- **Investigation:** `GL 1210` does not exist in the database or codebase. In `refunds.service.ts` (lines 470-472), all invoice payment reversals debit `acctAR.id` (`GL 1200`), restoring the student debtor's receivable balance.
- **Resolution:** Student invoice refunds debit strictly `GL 1200` (Accounts Receivable). `GL 1210` is NOT introduced. For platform fee credit notes owed to schools, the platform books credit `GL 2065` (Platform Credit Liability) and the school books debit `GL 1310` (Prepaid Software Expense / Credit).

### 1.3. School Books vs SchoolOS Platform Books Separation
The chart of accounts strictly isolates school tenant accounting from SchoolOS platform SaaS operator accounting:

#### A. School Tenant Books (per-school `FinAccount` instances)
| Account Code | Account Name | Category | Normal Balance | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| **1010** | School Operating Bank Account | ASSET | DEBIT | Settled school funds deposited in bank. |
| **1015** | Payment Gateway Clearing / In-Transit | ASSET | DEBIT | Gateway collections captured online, awaiting T+1 payout. |
| **1020** | Cash-in-Hand / Cashier Till | ASSET | DEBIT | Physical cash at bursary cashier desk. |
| **1200** | Accounts Receivable (Student Debtors) | ASSET | DEBIT | Fees legally owed by enrolled students. |
| **1310** | Prepaid Software & Platform Expense | ASSET | DEBIT | Multi-term upfront software license prepayments. |
| **2020** | Unapplied Payments Clearing | LIABILITY | CREDIT | Overpayments held pending disposition. |
| **2030** | Deferred Revenue (Unearned Term Fees) | LIABILITY | CREDIT | Advance billing before term service delivery. |
| **2040** | Refund Payable / Pending Disbursal | LIABILITY | CREDIT | Approved refunds queued for payment. |
| **2050** | Family Wallet Stored-Value Liability | LIABILITY | CREDIT | Customer funds held in trust for school fees. |
| **2060** | SchoolOS Platform Fee Payable | LIABILITY | CREDIT | Accrued ₦1,000 platform fee obligation owed to SchoolOS. |
| **4010** | Earned Tuition Fee Revenue | REVENUE | CREDIT | Recognized academic tuition revenue. |
| **4020** | Earned Levies & Facility Revenue | REVENUE | CREDIT | Development levies, sports, lab fees. |
| **4090** | Earned Point-of-Sale / Direct Revenue | REVENUE | CREDIT | POS desk and direct sales revenue. |
| **5010** | Approved Scholarships & Concessions | EXPENSE | DEBIT | School fee waivers and rebates. |
| **5020** | Bad Debt & Write-Off Expense | EXPENSE | DEBIT | Uncollectible debts written off. |
| **5030** | Payment Gateway & Processing Expense | EXPENSE | DEBIT | Gateway charges absorbed by school (if any). |
| **5040** | Platform & Software License Expense | EXPENSE | DEBIT | Operational SaaS cost (₦1,000 per student per term). |

#### B. SchoolOS Platform Books (Platform Operator SaaS Ledger)
| Account Code | Account Name | Category | Normal Balance | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| **1010** | Platform Operating Bank Account | ASSET | DEBIT | SchoolOS company operating bank account. |
| **1015** | Platform Gateway Clearing | ASSET | DEBIT | Platform split share in transit from gateway. |
| **1200** | Accounts Receivable (School Receivables) | ASSET | DEBIT | Accrued platform fees owed by adopting schools. |
| **2030** | Deferred Platform Software Revenue | LIABILITY | CREDIT | Multi-term advance platform fees unearned. |
| **2065** | Platform Credit / Due to School | LIABILITY | CREDIT | Credit notes issued to schools for student withdrawals. |
| **4010** | Platform Software License Revenue | REVENUE | CREDIT | Earned SchoolOS student platform fee revenue. |

---

## 2. Verified Payment Gateway Specifications & Confirmations

### 2.1. Paystack Verification
- **Split Payment API:** `POST /transaction/initialize`
  - `subaccount`: Subaccount code (`ACCT_xxxxxxxxx`).
  - `transaction_charge`: Fixed integer in kobo withheld for SchoolOS main account (e.g. `100000` for ₦1,000.00).
  - `bearer`: `"account"` (main merchant bears gateway fee) or `"subaccount"` (school bears gateway fee).
  - *Customer Fee Bearing:* Per official Paystack API, `bearer` accepts `"account"` or `"subaccount"`. To ensure parent bears transaction charges, SchoolOS supports:
    1. Subaccount preference setting in Paystack Dashboard (*"Customer bears charges"*).
    2. Dynamic fee calculation gross-up:
       $$\text{Gross Amount} = \frac{\text{Net Invoice Amount} + \text{Flat Fee}}{1 - \text{Percentage Charge}}$$
- **Webhook Authenticity:** HMAC-SHA512 signature in `x-paystack-signature` header verified against raw payload using the school's configured secret key.
- **Settlement API:** `GET /settlement?subaccount=ACCT_xxxxxxxxx` queries T+1 settlement batches with `payout_reference`, `total_amount`, `total_fees`, and `net_amount`.
- **Pricing:**
  - Standard Merchant: 1.5% + ₦100 (waived for < ₦2,500), cap ₦2,000.
  - Education Sector: 0.7% cap ₦1,500 for cards, flat ₦300 for bank transfers.
  - VAT: 7.5% applies strictly to the Paystack service fee, not the underlying tuition principal.
- **Items Awaiting Written Provider Confirmation (Documented & Gated):**
  1. Automatic inheritance of education rates across subaccounts without separate CAC filing.
  2. Split settlement programmatic rules for Dedicated Virtual Accounts (NUBAN).
  *(Safe sandbox abstraction implemented; live activation requires confirmed flags).*

### 2.2. Monnify Verification
- **Payment API:** `POST /api/v1/merchant/transactions/init-transaction` with `splitDetails`.
- **Webhook Authenticity:** SHA-512 signature in `monnify-signature` header: `SHA512(clientSecret|paymentReference|amountPaid|paidOn|transactionReference)`.
- **Pricing:** 1.0% cap ₦1,000 on bank transfers; 1.5% cap ₦2,000 on cards.

---

## 3. Implementation Impact Assessment

### 3.1. Database Schema Additions
1. **`FinGatewayConfig`**: Secure storage of gateway credentials per school (encrypted secrets, test vs live mode, split codes).
2. **`FinGatewayTransaction`**: Online payment transaction lifecycle (`INITIALIZED` $\rightarrow$ `SUCCESS` / `FAILED` / `REVERSED` / `REFUNDED`), tracking gross amount, gateway fee, platform fee, and net school amount.
3. **`FinPlatformCommercialPolicy`**: Configurable, versioned, effective-dated platform pricing (fee amount, billable categories, staff fee = 0, recovery sequence).
4. **`FinPlatformCommercialPolicyAudit`**: Immutable audit log of all pricing modifications by platform administrators.
5. **`FinPlatformFeeAssessment`**: Idempotent student platform fee assessments per `[schoolId, academicTermId, studentId]`.
6. **`FinPlatformFeeStatement`**: Termly statement of platform fee assessments, recoveries, direct invoices, and credit adjustments.

### 3.2. API Endpoints
- `POST /api/v1/finance/gateway/config`: Configure Paystack/Monnify keys & credentials (Admin only).
- `GET /api/v1/finance/gateway/config`: Retrieve gateway public configuration (public keys only, secret keys masked).
- `POST /api/v1/finance/gateway/initialize`: Initialize online payment, returning checkout URL & reference.
- `POST /api/v1/finance/gateway/verify/:reference`: Query and verify transaction status.
- `POST /api/v1/finance/gateway/webhooks/paystack`: Paystack HMAC-verified webhook endpoint.
- `POST /api/v1/finance/gateway/webhooks/monnify`: Monnify SHA512-verified webhook endpoint.
- `POST /api/v1/finance/gateway/settlement/reconcile`: Reconcile gateway settlement batch against GL 1015.
- `GET /api/v1/finance/commercial/policy`: Get active commercial pricing policy.
- `POST /api/v1/finance/commercial/policy`: Update commercial policy (Strictly `SUPER_ADMIN` / `PLATFORM_OPERATOR` only).
- `POST /api/v1/finance/commercial/assess-term`: Execute termly student platform fee assessment.
- `GET /api/v1/finance/commercial/statement`: Generate or retrieve termly SchoolOS platform fee statement.

### 3.3. Security & Isolation Safeguards
- Non-platform administrators (`SCHOOL_ADMIN`, `BURSAR`, `TEACHER`) receive `403 Forbidden` on platform policy modification.
- Webhooks enforce HMAC signatures and idempotency keys to prevent replay attacks.
- Gateway secrets are never exposed in responses or frontend code.
- Multi-campus transfer invariant guarantees 1 assessment per student per term across campuses of the same school.
- Zero parent wallet debit: Platform fees are recovered strictly from tuition collections or invoiced directly to the school.

