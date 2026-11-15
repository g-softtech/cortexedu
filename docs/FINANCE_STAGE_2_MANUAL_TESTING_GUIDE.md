# SchoolOS v2 — Finance Stage 2 Owner Manual Browser Testing Guide

**Target Environment:** SchoolOS v2 Local Acceptance Environment  
**Web Application URL:** `http://localhost:3002`  
**API Server URL:** `http://localhost:3005`  
**Target Database:** `schoolos_v2_test`  
**Frozen Baseline Database:** `schoolos_v2_dev` (21 tables, completely untouched)  
**Latest Git Checkpoint:** `3be3da625257d85c6b8f6c9036ea513c9c91da08`  
**Hold Point Status:** **AWAITING OWNER MANUAL TESTING (PHASE 2E BLOCKED)**

---

## 1. Test Accounts & Role Personas

All test accounts share the standard password: `Password123!`

| Role Persona | Email Address | Password | Permissions & Intended Test Scope |
|:---|:---|:---|:---|
| **School Bursar (Primary Finance Persona)** | `bursar@springfield.edu` *(or newly seeded `bursar_stg2d6_*@summit.test`)* | `Password123!` | Full finance operational scope: Fee structures, Invoices, Payments, Receipts, Refunds, Credit Notes, Family Wallets, Cashbook Recon, Subledger Audit Scorecard. |
| **School Administrator** | `admin@springfield.edu` | `Password123!` | School setup, academic calendar, staff assignments, institutional oversight. |
| **Classroom Teacher (Negative / Lockout Persona)** | `teacher@springfield.edu` *(or `teacher_*@summit.test`)* | `Password123!` | Negative RBAC test persona: Must be strictly forbidden (`403 Forbidden`) from viewing, accessing, or editing any financial workspace, transaction, or report. |

> [!TIP]
> To log in, open your browser to `http://localhost:3002/login`. When submitting credentials, both session cookies and localStorage are automatically populated with JWT tokens.

---

## 2. Navigation Sitemap for Finance Stage 2

Once authenticated as a **Bursar**, the following financial workspaces are accessible from the application sidebar or direct URL navigation:

- **Fee Structures:** `http://localhost:3002/dashboard/finance/fee-structures`
- **Invoices Workspace:** `http://localhost:3002/dashboard/finance/invoices`
- **Receipts Workspace:** `http://localhost:3002/dashboard/finance/receipts`
- **Refunds Workspace:** `http://localhost:3002/dashboard/finance/refunds`
- **Credit Notes Workspace:** `http://localhost:3002/dashboard/finance/credit-notes`
- **Family Wallets Workspace:** `http://localhost:3002/dashboard/finance/wallets`
- **Reconciliation & Audit Reports:** `http://localhost:3002/dashboard/finance/reports`

---

## 3. Step-by-Step Test Workflows & Verification Procedures

### Workflow 1: Invoice Generation & Revenue Recognition
- **Goal:** Verify invoice creation, itemization, issuing transition, and initial Accounts Receivable (Account 1200) recognition.
- **Steps:**
  1. Navigate to `http://localhost:3002/dashboard/finance/invoices`.
  2. Click **Create Invoice**.
  3. Select an active Student, Term, and Fee Structure (e.g., Tuition Fee ₦100,000 + Uniform Fee ₦20,000 = ₦120,000 total).
  4. Submit to create the invoice in `DRAFT` status. Review line items.
  5. Click **Issue Invoice**.
- **Expected Outcome:**
  - Status transitions to `ISSUED`.
  - Financial balances: `totalAmount = ₦120,000.00`, `paidAmount = ₦0.00`, `balanceRemaining = ₦120,000.00`.
  - Balanced GL Journal entry created:
    - **Dr 1200 (Accounts Receivable): ₦120,000.00**
    - **Cr 4010 (Tuition Fee Revenue): ₦100,000.00**
    - **Cr 4020 (Uniform & Materials Revenue): ₦20,000.00**

---

### Workflow 2: Payment Collection, Receipt Issuance & Overpayment Allocation
- **Goal:** Verify cashier payment recording, FIFO allocation, unallocated overpayment clearing (Account 2020), and branded thermal/A4 receipt rendering.
- **Steps:**
  1. From `http://localhost:3002/dashboard/finance/invoices`, locate the invoice created in Workflow 1 and click **Record Payment** (or use Cashier desk).
  2. Enter payment amount **₦150,000.00** (an overpayment of ₦30,000.00 above the ₦120,000 balance).
  3. Select Channel `BANK_TRANSFER`, enter Reference `GTB/TXN/100234`, and confirm.
- **Expected Outcome:**
  - Target invoice status updates to `PAID` with `balanceRemaining = ₦0.00`.
  - Payment record is created with five-term conservation:
    - `amount`: ₦150,000.00
    - `allocatedAmount`: ₦120,000.00
    - `unallocatedAmount`: ₦30,000.00 (Unapplied Clearing)
    - `refundedAmount`: ₦0.00
    - `walletFundedAmount`: ₦0.00
  - Balanced GL Journal entry created:
    - **Dr 1010 (School Operating Bank): ₦150,000.00**
    - **Cr 1200 (Accounts Receivable): ₦120,000.00**
    - **Cr 2020 (Unapplied Payments Clearing): ₦30,000.00**
  - Navigate to `http://localhost:3002/dashboard/finance/receipts`.
  - Click on the new receipt: verify crest, institution details, student ward info, payment breakdown, cashier verification stamp, and barcode.
  - Test print view: toggles cleanly between Thermal 80mm slip and standard A4 formal receipt.

---

### Workflow 3: Family Wallet Opening & Stored-Value Top-Up
- **Goal:** Verify that a family stored-value account can be opened for a guardian, topped up via Cash or Bank Transfer, and reflects in Account 2050.
- **Steps:**
  1. Navigate to `http://localhost:3002/dashboard/finance/wallets`.
  2. Locate an existing Family Wallet card or click **Open Family Wallet** for a guardian.
  3. Notice the card header displaying the Guardian's name, linked wards, wallet number (`WAL-YYYY-XXXX`), and gold balance badge (`#D2AD36`).
  4. Click **Top-Up Wallet**.
  5. Enter amount **₦50,000.00**, select Channel `BANK_TRANSFER`, and provide Reference `GTB/DEP/FAMILY/001`.
  6. Review the live GL preview displayed in the modal:
     - `Dr 1010 School Operating Bank Account: ₦50,000.00`
     - `Cr 2050 Family Wallet Stored-Value Liability: ₦50,000.00`
  7. Click **Confirm Top-Up**.
- **Expected Outcome:**
  - Modal closes with toast notification.
  - Wallet balance increments by exactly ₦50,000.00.
  - Click **View Ledger** on the wallet card to open the drawer: verify immutable `WTX-YYYY-XXXX` entry with type `CREDIT_TOPUP` and new balance.

---

### Workflow 4: Wallet-Funded Invoice Settlement (Multi-Ward Spending)
- **Goal:** Verify settling open invoices for wards directly from the family wallet without external cash.
- **Steps:**
  1. On `http://localhost:3002/dashboard/finance/wallets`, click **Spend / Settle Invoice** on a wallet with positive balance.
  2. In the modal, use the **Select Student Ward** dropdown to verify all wards linked to this guardian appear.
  3. Select an open invoice for the selected ward.
  4. Enter spend amount (e.g., ₦50,000.00).
  5. Review the live double-entry GL preview:
     - `Dr 2050 Family Wallet Stored-Value Liability: ₦50,000.00`
     - `Cr 1200 Accounts Receivable: ₦50,000.00`
  6. Click **Confirm Settlement**.
- **Expected Outcome:**
  - Wallet balance decrements by exactly ₦50,000.00.
  - Target invoice's `paidAmount` increases by ₦50,000.00 and `balanceRemaining` decreases accordingly.
  - An official payment record is generated with channel `WALLET` and linked `walletFundedAmount`.
  - An official receipt is issued for the settlement.

---

### Workflow 5: Cashout Withdrawal from Wallet
- **Goal:** Verify returning excess stored-value funds to parents via bank transfer or cashier cash.
- **Steps:**
  1. On `http://localhost:3002/dashboard/finance/wallets`, click **Withdrawal / Cashout**.
  2. Enter withdrawal amount (e.g., ₦20,000.00) and reference `WD-PARENT-REF`.
  3. Review GL preview:
     - `Dr 2050 Family Wallet Stored-Value Liability: ₦20,000.00`
     - `Cr 1010 School Operating Bank (or 1020 Till): ₦20,000.00`
  4. Submit withdrawal.
- **Expected Outcome:**
  - Wallet balance decreases by ₦20,000.00.
  - Stored-value liability is cleanly cleared from GL Account 2050.
  - Negative balance attempts (withdrawing more than available) are immediately rejected with clear validation error.

---

### Workflow 6: External Refund Lifecycle (Scenarios A & B)
- **Goal:** Verify external refund processing and credit note interaction.
- **Scenario A (External Refund WITH Credit Note - Cancelled Service):**
  1. Navigate to `http://localhost:3002/dashboard/finance/refunds`.
  2. Request a refund for an invoice where a fee was charged in error or service cancelled.
  3. Approve and Disburse the refund via `BANK_TRANSFER`.
  4. GL Disbursed Journal: **Dr 1200 AR, Cr 1010 Bank**. Invoice balance reopens.
  5. Navigate to `http://localhost:3002/dashboard/finance/credit-notes`. Create and Approve a Credit Note matching the refund amount.
  6. GL Credit Note Journal: **Dr 4010 Revenue, Cr 1200 AR**.
  7. **Verify Final State:** Invoice balance is ₦0.00, Revenue is reduced, and parent has received cash back.
- **Scenario B (External Refund WITHOUT Credit Note - Customer Overpayment or Return):**
  1. Disburse an external refund against a paid invoice without issuing a credit note.
  2. **Verify Final State:** Invoice balance reopens (`balanceRemaining > 0`, status `ISSUED`). The customer still legally owes the tuition fee to the school.

---

### Workflow 7: Cashbook Bank Statement Reconciliation & Batch Processing
- **Goal:** Match posted cashier payments against bank statements and test batch processing.
- **Steps:**
  1. Navigate to `http://localhost:3002/dashboard/finance/reports`. Select the **Cashbook Reconciliation** tab.
  2. Filter by Date Range and Payment Channel (`BANK_TRANSFER` or `POS`).
  3. Click **Reconcile** on an eligible unreconciled payment line.
  4. Enter a Bank Statement Reference (e.g., `GTB-STMT-2026-11-0091`) and Reconciliation Notes.
  5. Confirm reconciliation.
  6. Test Batch Reconciliation: Select multiple eligible payment rows, enter the statement batch reference, and click **Reconcile Selected Batch**.
  7. Test All-or-Nothing validation: Select a batch containing an already-reconciled or unconfirmed payment, and verify that the atomic validation rejects the entire batch without partial state corruption.
- **Expected Outcome:**
  - Reconciled rows display a green `RECONCILED` badge with statement reference and audit timestamp.
  - Payment amounts, invoice balances, and GL entries remain strictly unchanged.

---

### Workflow 8: Subledger-to-GL Audit Scorecard Verification
- **Goal:** Confirm that all 7 mathematical controls reconcile with $0.00 variance.
- **Steps:**
  1. On `http://localhost:3002/dashboard/finance/reports`, select the **Subledger-to-GL Audit** tab.
  2. Select your School and active Academic Year.
  3. Click **Run Audit Verification**.
- **Expected Outcome:**
  - Main status banner reads: `ALL CONTROLS VERIFIED (100% PARITY)`.
  - All 7 control cards display green `MATCHED` badges:
    1. **CTRL_01 (AR Subledger):** Open invoice balances equal GL 1200 debit balance ($0.00 variance).
    2. **CTRL_02 (Unapplied Clearing):** Unallocated payment credit balances equal GL 2020 credit balance ($0.00 variance).
    3. **CTRL_03 (Payment Conservation):** 0 invariant violations across all payments.
    4. **CTRL_04 (Trial Balance):** Total debits equal total credits ($0.00 variance).
    5. **CTRL_05 (Invoice Itemization):** 0 line item discrepancy violations.
    6. **CTRL_06 (Allocation Traceability):** 0 payment allocation sub-record violations.
    7. **CTRL_07 (Family Wallet Stored Value):** Active wallet balances equal GL 2050 credit balance ($0.00 variance).

---

### Workflow 9: Role-Based Access Control Lockout (Teacher Persona)
- **Goal:** Verify that non-financial staff are locked out of all financial management workspaces.
- **Steps:**
  1. Log out of the Bursar account.
  2. Log in as a Teacher (`teacher@springfield.edu` or `teacher_*@summit.test`).
  3. Attempt to navigate directly to:
     - `http://localhost:3002/dashboard/finance/wallets`
     - `http://localhost:3002/dashboard/finance/invoices`
     - `http://localhost:3002/dashboard/finance/reports`
- **Expected Outcome:**
  - Access is immediately blocked.
  - User is greeted with the amber restricted banner: `Finance Workspace Restricted — You do not have permission to view or manage financial records.`
  - Direct API requests return `403 Forbidden`.

---

## 4. Defect & Discrepancy Reporting Format

If any unexpected behavior, visual glitch, or mathematical variance is observed during manual testing, please copy and fill the template below:

```markdown
### Financial Acceptance Finding / Defect Report

- **Workflow / Screen:** [e.g., Workflow 3: Family Wallet Top-Up]
- **URL Tested:** [e.g., http://localhost:3002/dashboard/finance/wallets]
- **Role / User Authenticated:** [e.g., Bursar]
- **Input Data Submitted:** [e.g., Amount: ₦50,000, Channel: BANK_TRANSFER, Reference: GTB/102]
- **Expected Result:** [e.g., Wallet balance increments by ₦50,000 and GL Account 2050 reflects ₦50,000 credit]
- **Observed Result:** [e.g., Error message or balance mismatch observed]
- **Browser Console / Network Error:** [e.g., HTTP 400 Bad Request, message: ...]
- **Severity Level:** [Critical / Accounting Blocker / Visual Polish]
```

---

> [!NOTE]
> **Owner Hold Point:** Once you have completed your browser evaluation, please provide your feedback or sign-off to proceed to Stage 2 formal closure or Phase 2E.

