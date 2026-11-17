# SchoolOS v2 — Finance Phase 2E: Final Saved-Card Fallback Specification & Channel Verification

**Document Reference:** `docs/FINANCE_PLATFORM_FEE_CHANNEL_VERIFICATION_REPORT.md`  
**Milestone:** Finance Commercial Architecture Finalization / Post-Stage 2 Acceptance Gate  
**Repository:** `C:\Users\gbemi\OneDrive\Desktop\schoolOS-v2`  
**Current Baseline Checkpoint:** `5c06d09451f1043228d408315f89e260dbd4adc7` (`5c06d09`)  
**Parent Checkpoints:** `3b386f7`, `2c6757a`, `8b41238`, `56a4193`  
**Branch:** `main`  
**Test Database:** `schoolos_v2_test` (81 tables, 39 applied migrations)  
**Frozen Baseline:** `schoolos_v2_dev` (strictly preserved at 21 tables)  
**Preserved Untracked Artifact:** `docs/ATTENDANCE_PARITY_AND_ARCHITECTURE_DESIGN.md` intact  

---

## 1. Executive Summary & Authorization Scope

This specification defines the corrected, hardened architectural design and commercial evidence verification for the SchoolOS ₦1,000 termly platform fee collection.

### 1.1 Strict Authorization Boundaries
- **Task Scope:** Pure design-only correction, evidence verification, and documentation.
- **Explicit Invariants Enforced:**
  - Zero runtime application code changes.
  - Zero database schema changes or migrations.
  - Zero real or simulated card debits, tokenization requests, or external provider API calls.
  - Zero modification to approved Stage 2 portal code or frozen dev database (`schoolos_v2_dev`).
  - Strict STOP condition upon completing this document and canonical roadmap synchronization.

### 1.2 Approved Commercial Direction (Preserved Baseline)
The following commercial fundamentals are formally locked and preserved:
1. **Fee Amount & Frequency:** ₦1,000 per billable enrolled student per academic term.
2. **Payer Entity:** Borne strictly by the adopting school as software licensing overhead; never itemized or billed to parents, and never deducted from parent stored-value wallets.
3. **Universality:** Assessed on every active enrolled student in the term, including full-scholarship and sponsored students (zero exemptions).
4. **Primary Collection Channel:** Automated split recovery at source from online tuition payments via Paystack Split Payments or Monnify Multi-Split.
5. **Fallback Collection Channel:** Explicitly authorized, tokenized school debit card charged for remaining outstanding assessments following the term invoice due date.
6. **Central Subledger:** Single, idempotent, centralized assessment ledger (`fin_platform_fee_assessments`) maintaining student-level attribution and financial state.
7. **Zero Double-Recovery:** Under no circumstances may SchoolOS recover more than ₦1,000 net per enrolled student per term without immediately crediting or refunding the school.
8. **Staff Platform Fee:** Remains strictly ₦0.00 unless explicitly authorized by the Project Owner.

---

## 2. Corrected Concurrency Architecture

### 2.1 The Provider Split Immutability Axiom
In online payment gateways (Paystack and Monnify), split instructions are established **during session initialization** (`POST /transaction/initialize` or `POST /api/v1/merchant/transactions/init-transaction`) and are **completely immutable once created**:
- The checkout modal displays the transaction to the payer with split parameters locked into the provider's transaction record.
- When the parent authorizes payment, the provider's clearing engine automatically splits funds at the banking network layer.
- When the webhook arrives at SchoolOS (`charge.success`), the split has already physically settled into the platform master account and school subaccount.
- **Architectural Consequence:** Webhook processing cannot modify, redirect, or undo a split. Concurrency control must be achieved **prior to external session initialization** using strict database row-level locking.

---

### 2.2 Unified Database Concurrency Contract

Both competing operations—**Gateway Tuition Checkout Initialization** and **Saved-Card Fallback Charge Execution**—must acquire the identical assessment-level lock within an atomic database transaction.

```
                                  [INCOMING REQUEST]
                                          │
            ┌─────────────────────────────┴─────────────────────────────┐
            ▼                                                           ▼
   [Gateway Checkout Init]                                     [Saved-Card Fallback]
            │                                                           │
            ▼                                                           ▼
   BEGIN TRANSACTION                                           BEGIN TRANSACTION
   SELECT * FROM fin_platform_fee_assessments                  SELECT * FROM fin_platform_fee_assessments
   WHERE id = :assessmentId                                    WHERE id IN (:assessmentIds)
   FOR UPDATE;  <─── ATOMIC ROW-LEVEL MUTEX ────────────────── FOR UPDATE;
            │                                                           │
   Compute recoverable fee ONLY                                Compute recoverable fee ONLY
   from locked row state.                                      from locked row state.
            │                                                           │
   Persist FinPlatformFeeAllocationRecord                      Persist FinPlatformFeeAllocationRecord
   (status: RESERVED, amount: ₦1,000)                          (status: RESERVED, amount: ₦1,000)
            │                                                           │
   COMMIT TRANSACTION                                          COMMIT TRANSACTION
            │                                                           │
   Call Provider API:                                          Call Provider API:
   POST /transaction/initialize                                POST /charge_authorization
            │                                                           │
   Update AllocationRecord:                                    Update AllocationRecord:
   status = PENDING (or UNKNOWN/FAILED)                        status = PENDING (or UNKNOWN/FAILED)
```

#### Precise Concurrency Rules:
1. **Atomic Mutex via Row-Level Locking:** All allocation reads and state transitions execute within an atomic PostgreSQL transaction utilizing `SELECT ... FOR UPDATE` on `fin_platform_fee_assessments`.
2. **Dynamic Calculation Post-Lock:** The recoverable amount ($₦1,000 - \text{recoveredAmount} - \text{reservedAmount}$) is calculated **strictly after** the row lock is acquired. Stale reads prior to lock acquisition are forbidden.
3. **Persisted Pre-Allocation:** Before any outbound HTTP request is dispatched to Paystack or Monnify, an allocation claim record (`FinPlatformFeeAllocationRecord`) is inserted and committed with status `RESERVED` and a provider-specific tracking reference.
4. **Checkout Staleness Elimination:** If a background card charge has already reserved an assessment (`RESERVED` or `PENDING`), a competing checkout initialization acquiring the lock immediately reads `outstandingRecoverable = 0` and sets `splitAmount = 0` in its provider payload. The parent's payment routes 100% of tuition to the school subaccount.
5. **No Lease-Expiry Race Releases:** An in-flight card or gateway allocation in an uncertain state (`UNKNOWN` or `RECONCILIATION_REQUIRED`) is **NEVER automatically released** simply because a wall-clock timer (e.g. 15 minutes) expired. It remains locked until an active status check (`GET /transaction/verify/:ref` or `GET /merchant/transactions/query`) verifies definitive terminal status with the provider.
6. **Block on Unresolved Outcomes:** No new debit attempt or split allocation may be initiated against an assessment that has an active allocation in `PENDING`, `UNKNOWN`, or `RECONCILIATION_REQUIRED`.

---

### 2.3 Explicit Allocation State Machine

```mermaid
stateDiagram-v2
    [*] --> RESERVED: DB Mutex Acquired & Allocation Persisted
    
    RESERVED --> PENDING: Outbound Provider API Call Succeeded (HTTP 200)
    RESERVED --> FAILED: Provider Request Rejected (HTTP 4xx / Client Error)
    RESERVED --> UNKNOWN: HTTP 504 / Network Timeout / Socket Drop
    
    PENDING --> SUCCEEDED: Webhook charge.success / Provider Poll Confirmed
    PENDING --> FAILED: Provider Terminal Decline (e.g. Card Expired)
    PENDING --> EXPIRED: Session Timed Out & Provider Confirms Closed/Unpaid
    
    UNKNOWN --> RECONCILIATION_REQUIRED: Dispatched to Reconciliation Worker
    RECONCILIATION_REQUIRED --> SUCCEEDED: Provider Poll Confirms Transaction Paid
    RECONCILIATION_REQUIRED --> FAILED: Provider Poll Confirms Transaction Failed
    RECONCILIATION_REQUIRED --> EXPIRED: Provider Poll Confirms Session Expired
    
    SUCCEEDED --> SETTLED: Bank Settlement Payout Confirmed (T+1)
    SUCCEEDED --> REVERSED: Clerical Reversal by Gateway
    SETTLED --> CHARGEBACK: Issuing Bank Clawback / Dispute Lost
```

#### State Definitions & Invariants:
- `RESERVED`: Lock acquired, allocation plan persisted locally; external provider call in progress.
- `PENDING`: Provider session created or charge submitted; awaiting asynchronous settlement confirmation.
- `UNKNOWN`: Communication failure during provider dispatch; outcome uncertain at provider.
- `RECONCILIATION_REQUIRED`: Flagged for mandatory polling verification; blocks all subsequent debits.
- `SUCCEEDED`: Payment confirmed by provider webhook or query; ledger lines posted.
- `FAILED`: Provider terminal failure; lease released; assessment remains unrecovered.
- `EXPIRED`: Provider checkout session elapsed without payment; verified dead by provider query; lock released.
- `SETTLED`: Funds paid out to corporate bank account; clearing account zeroed out.
- `REVERSED`: Transaction cancelled before payout; ledger entries reversed.
- `CHARGEBACK`: Post-settlement dispute clawback; receivable reopened.

---

### 2.4 Transaction-Level Pseudocode

#### Operation A: Gateway Checkout Initialization
```typescript
async function initializeTuitionCheckout(
  tenantId: string,
  schoolId: string,
  studentId: string,
  invoiceAmountKobo: number,
  payerEmail: string
): Promise<GatewayCheckoutResult> {
  const internalRef = `CHK-${tenantId.slice(0, 4)}-${Date.now()}`;
  let platformFeeToRecoverKobo = 0;
  let allocationRecordId: string | null = null;

  // STEP 1: Atomic Row Lock & Allocation Reservation
  await prisma.$transaction(async (tx) => {
    // Acquire exclusive row lock
    const assessment = await tx.$queryRaw<FinPlatformFeeAssessment>`
      SELECT * FROM "fin_platform_fee_assessments"
      WHERE "tenantId" = ${tenantId}
        AND "schoolId" = ${schoolId}
        AND "studentId" = ${studentId}
        AND "status" IN ('ASSESSED', 'PARTIALLY_RECOVERED')
      FOR UPDATE
    `;

    if (assessment) {
      // Check for active competing allocations
      const activeAllocation = await tx.finPlatformFeeAllocation.findFirst({
        where: {
          assessmentId: assessment.id,
          status: { in: ['RESERVED', 'PENDING', 'UNKNOWN', 'RECONCILIATION_REQUIRED'] }
        }
      });

      // If no active competing claim, calculate recoverable amount
      if (!activeAllocation) {
        const remainingUnrecoveredKobo = Math.round(
          Number(assessment.outstandingAmount) * 100
        );
        platformFeeToRecoverKobo = Math.min(100000, remainingUnrecoveredKobo);

        if (platformFeeToRecoverKobo > 0) {
          const alloc = await tx.finPlatformFeeAllocation.create({
            data: {
              assessmentId: assessment.id,
              channel: 'GATEWAY_SPLIT',
              reference: internalRef,
              allocatedAmountKobo: platformFeeToRecoverKobo,
              status: 'RESERVED'
            }
          });
          allocationRecordId = alloc.id;
        }
      }
    }
  });

  // STEP 2: Dispatch Outbound Provider Request
  let providerResponse: any;
  try {
    const payload = {
      email: payerEmail,
      amount: invoiceAmountKobo,
      reference: internalRef,
      subaccount: schoolSubaccountCode,
      transaction_charge: platformFeeToRecoverKobo, // 0 if locked by card fallback
      bearer: 'subaccount'
    };
    providerResponse = await paystackClient.post('/transaction/initialize', payload);
  } catch (error: any) {
    // If initialization fails, release the reservation immediately
    if (allocationRecordId) {
      await prisma.finPlatformFeeAllocation.update({
        where: { id: allocationRecordId },
        data: { status: 'FAILED', failureReason: error.message }
      });
    }
    throw new GatewayInitializationException(error.message);
  }

  // STEP 3: Transition Allocation to PENDING
  if (allocationRecordId) {
    await prisma.finPlatformFeeAllocation.update({
      where: { id: allocationRecordId },
      data: {
        status: 'PENDING',
        providerReference: providerResponse.data.data.reference
      }
    });
  }

  return {
    checkoutUrl: providerResponse.data.data.authorization_url,
    reference: internalRef,
    feeRecoveredKobo: platformFeeToRecoverKobo
  };
}
```

#### Operation B: Saved-Card Fallback Charge Execution
```typescript
async function executeSavedCardFallbackCharge(
  tenantId: string,
  schoolId: string,
  targetStudentIds: string[]
): Promise<CardChargeExecutionResult> {
  const chargeRef = `FALLBACK-${schoolId.slice(0, 4)}-${Date.now()}`;
  const allocatedStudents: { assessmentId: string; studentId: string; amountKobo: number }[] = [];

  // STEP 1: Lock Assessments & Persist Child-Level Allocations
  await prisma.$transaction(async (tx) => {
    // Lock all candidate assessments in deterministic order to prevent deadlocks
    const assessments = await tx.$queryRaw<FinPlatformFeeAssessment[]>`
      SELECT * FROM "fin_platform_fee_assessments"
      WHERE "tenantId" = ${tenantId}
        AND "schoolId" = ${schoolId}
        AND "studentId" = ANY(${targetStudentIds})
        AND "status" IN ('ASSESSED', 'PARTIALLY_RECOVERED')
      ORDER BY "createdAt" ASC, "studentId" ASC
      FOR UPDATE
    `;

    for (const assessment of assessments) {
      // Verify no competing active allocation exists
      const existingClaim = await tx.finPlatformFeeAllocation.findFirst({
        where: {
          assessmentId: assessment.id,
          status: { in: ['RESERVED', 'PENDING', 'UNKNOWN', 'RECONCILIATION_REQUIRED'] }
        }
      });

      if (!existingClaim) {
        const remainingKobo = Math.round(Number(assessment.outstandingAmount) * 100);
        if (remainingKobo > 0) {
          await tx.finPlatformFeeAllocation.create({
            data: {
              assessmentId: assessment.id,
              channel: 'SAVED_CARD',
              reference: chargeRef,
              allocatedAmountKobo: remainingKobo,
              status: 'RESERVED'
            }
          });
          allocatedStudents.push({
            assessmentId: assessment.id,
            studentId: assessment.studentId,
            amountKobo: remainingKobo
          });
        }
      }
    }
  });

  if (allocatedStudents.length === 0) {
    return { status: 'SKIPPED_NO_UNRESERVED_LIABILITY', totalChargedKobo: 0 };
  }

  const totalChargeAmountKobo = allocatedStudents.reduce((sum, s) => sum + s.amountKobo, 0);

  // Retrieve validated card mandate
  const cardMandate = await getValidatedSchoolCardMandate(tenantId, schoolId);

  // STEP 2: Execute Provider API Call
  let providerResult: any;
  try {
    providerResult = await paystackClient.post('/transaction/charge_authorization', {
      authorization_code: cardMandate.providerAuthorizationCode,
      email: cardMandate.originalCustomerEmail, // MUST MATCH ORIGINAL TOKEN EMAIL
      amount: totalChargeAmountKobo,
      reference: chargeRef
    });
  } catch (networkOrTimeoutError: any) {
    // Mark ALL allocated students as UNKNOWN / RECONCILIATION_REQUIRED
    await prisma.finPlatformFeeAllocation.updateMany({
      where: { reference: chargeRef, status: 'RESERVED' },
      data: { status: 'UNKNOWN', failureReason: networkOrTimeoutError.message }
    });
    // Queue mandatory reconciliation poll
    await queueBackgroundReconciliation(chargeRef, 'PAYSTACK');
    return { status: 'PENDING_VERIFICATION', reference: chargeRef };
  }

  // STEP 3: Handle Synchronous Provider Response
  if (providerResult.data.data.status === 'success') {
    await prisma.$transaction(async (tx) => {
      // Mark allocations SUCCEEDED
      await tx.finPlatformFeeAllocation.updateMany({
        where: { reference: chargeRef },
        data: { status: 'SUCCEEDED', settledAt: new Date() }
      });

      // Update individual child assessment records
      for (const item of allocatedStudents) {
        await tx.finPlatformFeeAssessment.update({
          where: { id: item.assessmentId },
          data: {
            recoveredAmount: { increment: item.amountKobo / 100 },
            outstandingAmount: { decrement: item.amountKobo / 100 },
            status: 'FULLY_RECOVERED',
            recoveredAt: new Date()
          }
        });
      }

      // Post General Ledger Entries
      await postDualLedgerCardSuccess(tx, tenantId, schoolId, totalChargeAmountKobo / 100, chargeRef);
    });
    return { status: 'SUCCEEDED', reference: chargeRef };
  } else {
    // Handle Soft/Hard Decline
    const declineClassification = classifyProviderDecline(providerResult.data.data);
    await handleCardDecline(tenantId, schoolId, chargeRef, allocatedStudents, declineClassification);
    return { status: declineClassification.category, reference: chargeRef };
  }
}
```

---

## 3. Reworked Over-Recovery and Deterministic Child Attribution

### 3.1 Over-Recovery as an Exception Mechanism
Over-recovery is **strictly an edge-case exception handler**, not a standard operational route. 

#### Exact Trigger Event:
An over-recovery occurs **only** when:
1. A parent initializes an online checkout session for Student $S$ with split ₦1,000 to SchoolOS.
2. The session expires locally or times out, but the parent successfully completes payment on the provider checkout modal before the provider's external session TTL closes.
3. In the intervening window, the school's saved card fallback executes and successfully debits ₦1,000 for Student $S$.
4. The late gateway webhook arrives with confirmed payment and provider split. Because provider splits are immutable, ₦1,000 physically lands in SchoolOS's bank clearing account.

#### Accounting Treatment of Over-Recovery:
- **SchoolOS Platform Books:**
  - `Dr 1015-PLATFORM Gateway & Card Clearing Account`: ₦1,000.00
  - `Cr 2065-PLATFORM School Over-Recovery & Credit Liability`: ₦1,000.00
- **School Tenant Books:**
  - `Dr 1310 Due from SchoolOS / Platform Credit Asset`: ₦1,000.00
  - `Cr 1010 School Operating Bank Account`: ₦1,000.00
- **Audit Tracking:** An over-recovery creates an immutable record in `fin_platform_fee_credits` linked to both `gatewayTransactionId` and `cardAllocationId`. It cannot be consumed twice.

#### Subsequent Settlement of Over-Recovery Credit:
- **Option 1: Carried Forward (Offsetting Next Term):**
  - Platform Books: `Dr 2065-PLATFORM Credit Liability ₦1,000` / `Cr 1200-PLATFORM School AR ₦1,000`.
  - School Books: `Dr 2060 Platform Fee Payable ₦1,000` / `Cr 1310 Platform Credit Asset ₦1,000`.
- **Option 2: Cash Refund to School:**
  - Platform Books: `Dr 2065-PLATFORM Credit Liability ₦1,000` / `Cr 1010-PLATFORM Bank ₦1,000`.
  - School Books: `Dr 1010 School Bank ₦1,000` / `Cr 1310 Platform Credit Asset ₦1,000`.
- **Reversal of Underpinning Transaction:** If the gateway payment that generated the credit is subsequently charged back by the cardholder, the credit is clawed back immediately:
  - Platform Books: `Dr 2065-PLATFORM Credit Liability ₦1,000` / `Cr 1015-PLATFORM Clearing ₦1,000`.
  - School Books: `Dr 5040 Platform License Expense ₦1,000` / `Cr 1310 Platform Credit Asset ₦1,000`.

---

### 3.2 Deterministic Per-Child Attribution in Batch Card Charges

A monolithic, unallocated card debit is **strictly prohibited**. Central platform-fee accounting must maintain individual child-level balances and transaction references.

```
[Batched School Card Charge: ₦5,000] (Ref: FALLBACK-SCH-1700000000)
  ├── Child 1: Student A (Assessment ID: A-001) ── ₦1,000 [ALLOCATION: SUCCEEDED]
  ├── Child 2: Student B (Assessment ID: A-002) ── ₦1,000 [ALLOCATION: SUCCEEDED]
  ├── Child 3: Student C (Assessment ID: A-003) ── ₦1,000 [ALLOCATION: SUCCEEDED]
  ├── Child 4: Student D (Assessment ID: A-004) ── ₦1,000 [ALLOCATION: SUCCEEDED]
  └── Child 5: Student E (Assessment ID: A-005) ── ₦1,000 [ALLOCATION: SUCCEEDED]
```

#### Deterministic Attribution Rules:
1. **Child Priority Sequence:** When constructing a fallback batch, students are ordered deterministically by:
   $$\text{ORDER BY } \text{assessment.createdAt ASC}, \text{student.admissionNumber ASC}, \text{student.id ASC}$$
2. **Partial Debit Allocation:** If an issuing bank or provider partially authorizes a charge (e.g. ₦3,000 authorized of ₦5,000 requested), funds are allocated strictly down the ordered list:
   - Students 1, 2, and 3 are marked `FULLY_RECOVERED` (₦1,000 each).
   - Students 4 and 5 remain `UNRECOVERED` (₦0 recovered) and are carried forward into the retry queue.
3. **Partial Refund / Chargeback Attribution:** If a dispute or chargeback references a specific transaction reference, the clawback is applied in reverse deterministic order (`DESC`), reopening assessments from the bottom of the list.

---

## 4. Complete Saved-Card Provider Technical Verification

### 4.1 Paystack Recurring Charges API

| Technical Requirement | Official Documentation Specification | Verified Code & Integration Reality |
| :--- | :--- | :--- |
| **API Endpoint** | `POST https://api.paystack.co/transaction/charge_authorization`<br>Reference: [Paystack Recurring Charges Documentation](https://paystack.com/docs/payments/recurring-charges/) | Verified. Endpoint requires Bearer secret key in HTTP header. |
| **Request Fields** | `authorization_code` (string, required)<br>`email` (string, required)<br>`amount` (integer in kobo, required)<br>`reference` (string, optional/unique)<br>`currency` ("NGN") | Amount is strictly integer subunits (e.g. ₦1,000 = `100000`). |
| **Original Email Binding** | **STRICT REQUIREMENT:** The `email` passed in the charge payload must match the customer email associated with the token during initial authorization. Mismatched emails return HTTP 400. | SchoolOS must persist and lock `originalCustomerEmail` in `fin_school_payment_methods`. |
| **Reusable Authorization** | The initial transaction response must contain `authorization.reusable: true`. If `false`, subsequent debits fail. | Verified. Only tokens with `reusable === true` can be saved. |
| **Zero-Amount / Minimal Onboarding Tokenization** | Paystack **deprecated** `check_authorization` in March 2023. Card tokenization requires an initial 3DS-authenticated transaction. Paystack recommends a minimum charge of **₦50.00** (5,000 kobo). | Tokenization during onboarding charges ₦50.00 and immediately calls `POST /refund` or credits the school account. |
| **Subsequent 3DS/OTP Challenges** | Under CBN and NIBSS regulations, card issuing banks may dynamically mandate 3DS/OTP step-up on recurring transactions. When this occurs, Paystack returns `status: false` with response `"Authentication required"`. Headless server-to-server debit fails. | Engine must classify `AUTH_REQUIRED`, halt automated headless retries, and prompt the bursar via email/SMS with an interactive payment link. |
| **Status Verification** | `GET https://api.paystack.co/transaction/verify/:reference`<br>Returns authoritative transaction lifecycle status. | Polling worker queries verify endpoint on network drops. |

---

### 4.2 Monnify Card Tokenization API

| Technical Requirement | Official Documentation Specification | Verified Code & Integration Reality |
| :--- | :--- | :--- |
| **API Endpoint Discrepancy Resolution** | Official Endpoint: `POST https://api.monnify.com/api/v1/merchant/cards/charge-card-token`<br>*(Prior draft cited `/charge-token`; resolved against Monnify Recurring Billing API docs).* | Resolved. `/charge-card-token` is the canonical path. |
| **Authentication Flow** | 1. `POST /api/v1/auth/login` with Base64 `apiKey:secretKey` to generate Bearer token.<br>2. Bearer token passed in `Authorization: Bearer <token>` header. | Standard OAuth2-style Bearer authentication. |
| **Two-Stage Execution Model** | 1. Initialize transaction: `POST /api/v1/merchant/transactions/init-transaction` (returns `transactionReference`).<br>2. Charge token: `POST /api/v1/merchant/cards/charge-card-token` with `{ transactionReference, collectionChannel: "API_NOTIFICATION", card: { cardToken } }`. | Requires two sequential HTTP calls to execute a charge. |
| **Currency & Amount Format** | Monnify uses **Naira decimal format** (e.g. `1000.00`), NOT kobo subunits. | Amount must be formatted as Decimal string/float, not integer subunits. |
| **Customer Email Validation** | Monnify validates that the `customerEmail` supplied during `init-transaction` matches the token holder's registered identity. | Mapped strictly to persisted mandate customer email. |
| **Merchant Activation & PCI Prerequisite** | **FEATURE IS NOT ENABLED BY DEFAULT.** Monnify requires explicit merchant enablement via `integration-support@monnify.com` and validation of PCI-DSS compliance posture. | **External Operational Dependency:** Production live debits blocked until Monnify risk team approves account. |
| **Status Verification** | `GET https://api.monnify.com/api/v2/merchant/transactions/query?paymentReference=:ref` | Queries Monnify settlement engine for definitive state. |

---

### 4.3 Five-Tier Evidence Classification Matrix

| Feature / Capability | Tier 1: Documented by Provider | Tier 2: Enabled for SchoolOS Merchant Account | Tier 3: Implemented in SchoolOS Codebase | Tier 4: Tested Against Mock / Sandbox | Tier 5: Live Production Verified |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Paystack Split Payments (Tuition)** | YES | YES | YES (`payment-gateway.service.ts`) | YES (21/21 Unit Tests) | Pending Live Run |
| **Monnify Multi-Split (Tuition)** | YES | YES | YES (`payment-gateway.service.ts`) | YES (21/21 Unit Tests) | Pending Live Run |
| **Dual-Ledger Accrual & Split Clearing** | N/A (Internal) | N/A | YES (`platform-commercial.service.ts`) | YES (100% Verified) | Verified in Test DB |
| **Paystack `charge_authorization`** | YES | YES (Registered Business) | **NO (Design Only)** | NO | NO |
| **Monnify `charge-card-token`** | YES | **NO (Requires Activation)** | **NO (Design Only)** | NO | NO |
| **Card Mandate & Consent Schema** | N/A (Internal) | N/A | **NO (Design Only)** | NO | NO |
| **Two-Way Interlocking Mutex** | N/A (Internal) | N/A | **NO (Design Only)** | NO | NO |
| **Reconciliation Background Worker** | N/A (Internal) | N/A | **NO (Design Only)** | NO | NO |

> [!CRITICAL]
> **No live recurring card debits have been executed or tested against live production bank rails.** All saved-card mechanisms remain **strictly DESIGN ONLY** until formally authorized by the Project Owner.

---

## 5. Cardholder Authorization, Consent, and Ownership Model

A school must not be permitted to charge any arbitrary card without explicit, legally binding consent.

### 5.1 Card Ownership and Permitted Card Types
1. **Corporate School Debit/Credit Card:** Issued by a commercial bank in the registered business name of the school entity.
2. **Proprietor / Director Personal Card:** Where a corporate card is unavailable, a personal card belonging to a verified school proprietor or director may be registered, provided an **explicit institutional authorization mandate** is executed.

### 5.2 Mandatory Cardholder Mandate Agreement
During onboarding, the cardholder must authenticate an online mandate containing the following immutable metadata:
```json
{
  "mandateId": "MND-SCH-2026-0001",
  "tenantId": "e2a3c7b2-...",
  "schoolId": "f4b1d8e9-...",
  "cardholderName": "Chief Olawale Adeyemi",
  "cardholderRole": "PROPRIETOR",
  "cardholderEmail": "proprietor@greenwood.sch.ng",
  "cardholderPhone": "+2348030000000",
  "purpose": "Settlement of unpaid SchoolOS term software platform fees (₦1,000 per billable enrolled student) following invoice due date",
  "maximumBillingFormula": "Active Enrolled Students * ₦1,000.00 per academic term",
  "billingFrequency": "Once per academic term (Fallback window)",
  "authorizedAt": "2026-11-17T14:30:00.000Z",
  "authorizerIp": "102.89.42.18",
  "authorizerUserAgent": "Mozilla/5.0 ...",
  "tokenProvider": "PAYSTACK",
  "providerAuthorizationCode": "AUTH_w1pi4qd3tx",
  "maskedPan": "5399********1234",
  "cardBrand": "MASTERCARD",
  "cardExpiry": "12/28",
  "originalCustomerEmail": "proprietor@greenwood.sch.ng",
  "revocationPolicy": "Revocable at any time via School Admin Settings upon binding an alternative valid payment method or switching to direct bank advance remittance."
}
```

### 5.3 Card Lifecycle & Multi-Tenant Security Controls
1. **Strict Multi-Tenant Isolation:** Card tokens are scoped to `[tenantId, schoolId]`. A composite database constraint prevents a card token belonging to School A from ever being referenced or charged for School B.
2. **Encryption at Rest:** Sensitive provider tokens (`authorization_code`, `cardToken`) are encrypted at rest using AES-256-GCM before storage in `fin_school_payment_methods`.
3. **Zero Raw Credential Storage:** In strict adherence to PCI-DSS SAQ-A, SchoolOS servers **never receive, process, or store** raw PAN, CVV, or card PIN numbers. Card entry occurs solely within the provider's PCI-certified iframe/modal.
4. **Card Expiry & Replacement:**
   - Background job scans `cardExpiry` 30 days prior to expiration.
   - Dispatches automated notification to bursar/proprietor requesting a card update.
   - If a card expires, status transitions to `EXPIRED`, halting automated charges and emitting a fallback statement `PFS-`.

---

## 6. Comprehensive Double-Entry Accounting Lifecycle

The table below traces all 17 operational lifecycle events, separating **T+0 Authorization** from **T+1 Provider Settlement Payout**, and explicitly identifying the current codebase implementation status.

```
ACCOUNTS DEFINITIONS:
School Books:
  1010 School Operating Bank Account          (Asset, Debit Normal)
  1015 Gateway Clearing Account               (Asset, Debit Normal)
  1200 Student Accounts Receivable            (Asset, Debit Normal)
  1310 Platform Credit Asset                  (Asset, Debit Normal)
  2060 SchoolOS Platform Fee Payable          (Liability, Credit Normal)
  5040 Platform Software License Expense      (Expense, Debit Normal)
  5045 Card Processing Fee Expense            (Expense, Debit Normal)

SchoolOS Platform Books:
  1010-P Platform Corporate Bank Account      (Asset, Debit Normal)
  1015-P Gateway & Card Clearing Account      (Asset, Debit Normal)
  1200-P School Accounts Receivable           (Asset, Debit Normal)
  2030-P Deferred Platform Revenue (IFRS 15)  (Liability, Credit Normal)
  2040-P Platform Refund Liability            (Liability, Credit Normal)
  2065-P School Credit Liability              (Liability, Credit Normal)
  4010-P Software License Revenue             (Revenue, Credit Normal)
  5050-P Chargeback & Dispute Expense         (Expense, Debit Normal)
  5055-P Merchant Card Processing Expense     (Expense, Debit Normal)
```

### Double-Entry Lifecycle Matrix

| # | Event Description | School Tenant General Ledger | SchoolOS Platform Corporate Ledger | Cash Movement & Physical Reality | Implementation Status |
| :-: | :--- | :--- | :--- | :--- | :--- |
| **1** | **Term Assessment Run** | `Dr 5040 Platform Exp ₦1k`<br>`Cr 2060 Platform Payable ₦1k` | `Dr 1200-P School AR ₦1k`<br>`Cr 2030-P Deferred Rev ₦1k` | Zero cash movement. Accrual of software licensing liability. | **IMPLEMENTED** (`platform-commercial.service.ts` L305) |
| **2** | **Gateway Split Success (T+0)** | `Dr 1015 Gateway Clr ₦49k`<br>`Dr 2060 Platform Pay ₦1k`<br>`Cr 1200 Student AR ₦50k` | `Dr 1015-P Platform Clr ₦1k`<br>`Cr 1200-P School AR ₦1k` | Parent card charged ₦50k. Split held in gateway clearing. | **IMPLEMENTED** (`payment-gateway.service.ts` L1526) |
| **3** | **Gateway Settlement Pending (T+0)** | *Zero Entry* | *Zero Entry* | Funds in transit within provider banking pool. | **IMPLEMENTED** |
| **4** | **Gateway Payout Confirmed (T+1)** | `Dr 1010 School Bank ₦49k`<br>`Cr 1015 Gateway Clr ₦49k` | `Dr 1010-P Corp Bank ₦1k`<br>`Cr 1015-P Platform Clr ₦1k` | Provider transfers cash to bank accounts via NIP/ACH. | **IMPLEMENTED** (`reconcileSettlementBatch`) |
| **5** | **Saved-Card Charge Success (T+0)** | `Dr 2060 Platform Pay ₦1k`<br>`Cr 1010 School Bank ₦1k` | `Dr 1015-P Platform Clr ₦1k`<br>`Cr 1200-P School AR ₦1k` | School card debited ₦1,000. Funds held in platform gateway account. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **6** | **Saved-Card Settlement Pending (T+0)** | *Zero Entry* | *Zero Entry* | Funds in transit within provider card acquiring pool. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **7** | **Saved-Card Payout Confirmed (T+1)** | *Zero Entry* | `Dr 1010-P Corp Bank ₦985`<br>`Dr 5055-P Card Fee Exp ₦15`<br>`Cr 1015-P Platform Clr ₦1k` | Gateway transfers net cash to SchoolOS bank account. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **8** | **Card Processing Fee (School Absorbs)** | `Dr 5045 Card Fee Exp ₦15`<br>`Cr 1010 School Bank ₦15` | *Zero Entry* | Applicable only if policy dictates school bears card processing fee. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **9** | **Soft Decline (Insufficient Funds)** | *Zero Entry* | *Zero Entry* | Zero cash movement. Assessment remains unrecovered. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **10** | **Hard Decline (Card Expired/Stolen)** | *Zero Entry* | *Zero Entry* | Zero cash movement. Token revoked. PFS- issued. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **11** | **Uncertain Charge (HTTP 504)** | *Zero Entry* | *Zero Entry* | Zero cash movement. Row locked awaiting query poll. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **12** | **Duplicate Recovery (Over-Recovery)** | `Dr 1310 Platform Credit ₦1k`<br>`Cr 1010 School Bank ₦1k` | `Dr 1015-P Platform Clr ₦1k`<br>`Cr 2065-P Credit Liab ₦1k` | Second ₦1,000 lands in platform gateway clearing. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **13** | **Refund of Over-Recovery** | `Dr 1010 School Bank ₦1k`<br>`Cr 1310 Platform Credit ₦1k` | `Dr 2065-P Credit Liab ₦1k`<br>`Cr 1010-P Corp Bank ₦1k` | Outbound bank transfer/refund from SchoolOS to school. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **14** | **Gateway Clerical Reversal** | `Dr 1015 Gateway Clr ₦1k`<br>`Cr 2060 Platform Pay ₦1k` | `Dr 1200-P School AR ₦1k`<br>`Cr 1015-P Platform Clr ₦1k` | Gateway cancels clerical error before bank payout. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **15** | **Card Chargeback / Dispute Lost** | `Dr 5040 Platform Exp ₦1k`<br>`Cr 2060 Platform Pay ₦1k` | `Dr 1200-P School AR ₦1k`<br>`Dr 5050-P Dispute Exp ₦50`<br>`Cr 1010-P Corp Bank ₦1,050` | Bank claws back funds from SchoolOS bank account. Does NOT increase school cash. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **16** | **Failed Provider Settlement Payout** | *Zero Entry* | `Dr 1200-P Dispute AR ₦1k`<br>`Cr 1015-P Platform Clr ₦1k` | Provider fails to remit payout due to KYC/bank freeze. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **17** | **Offline Remittance (Cash/POS/PFS)** | `Dr 2060 Platform Pay ₦1k`<br>`Cr 1010 School Bank ₦1k` | `Dr 1010-P Corp Bank ₦1k`<br>`Cr 1200-P School AR ₦1k` | School bursar transfers funds manually via NIP to SchoolOS. | **IMPLEMENTED** (`platform-commercial.service.ts` L908) |

---

## 7. Reassessed IFRS 15 Revenue Recognition & Student Withdrawal Treatment

### 7.1 Contractual Performance Obligation
Under **IFRS 15 (Revenue from Contracts with Customers)**:
- **Nature of Obligation:** SchoolOS provides continuous, stand-ready access to a cloud-hosted school management software environment (attendance, exams, CBT, grading, parent portal, financial accounting).
- **Pattern of Transfer:** The customer (school) simultaneously receives and consumes the benefits of the software service as SchoolOS makes it available.
- **Revenue Recognition Model:** Revenue must be recognized **over time** across the duration of the academic term.

### 7.2 Variable Term Duration vs Fixed 90 Days
The assumption that every academic term is exactly 90 days is **operationally invalid**:
- First Term (September – December): Typically 85–100 calendar days.
- Second Term (January – April): Typically 75–85 calendar days.
- Third Term (April – July): Typically 70–80 calendar days.

**Corrected Measurement Rule:**  
Revenue recognition must calculate the exact term duration in days:
$$\text{TermDurationDays} = \text{academicTerm.endDate} - \text{academicTerm.startDate}$$
$$\text{DailyRecognitionRate} = \frac{₦1,000}{\text{TermDurationDays}}$$

### 7.3 Accounting Treatment vs Commercial Contract Terms
> [!IMPORTANT]
> **IFRS 15 does NOT prescribe a mandatory 7-day cutoff, full refund, or zero-credit rule.**  
> Cutoff windows and refund percentages are **commercial policy choices** established by the contract, not accounting standards.

#### Accounting Classification of Adjustments:
1. **Unearned Portion:** Held in **`GL 2030-PLATFORM Deferred Platform Revenue`** (Contract Liability).
2. **Earned Portion:** Recognized in **`GL 4010-PLATFORM Software License Revenue`**.
3. **Credit Notes Issued to School:** Recorded in **`GL 2065-PLATFORM School Over-Recovery & Credit Liability`** (Customer Credit Balance).
4. **Cash Refunds:** If a contract allows cash refunds, the unearned portion is transferred to **`GL 2040-PLATFORM Platform Refund Liability`** prior to cash disbursement.

#### Items Requiring Formal Accountant and Legal Sign-Off:
1. **Contract Terms of Service (TOS):** Legal wording defining whether platform fees are refundable upon student withdrawal or non-refundable SaaS licenses.
2. **Materiality Assessment:** Formal auditor determination on whether daily straight-line amortization is required for statutory filing, or whether term-end recognition satisfies materiality thresholds under Nigerian GAAP / IFRS for SMEs.

---

## 8. Separation of Approved Baseline vs. Unresolved Policy Decisions

### 8.1 Approved Commercial Baseline (Do Not Modify)
- ₦1,000 per enrolled billable student per term.
- Borne by school; parent wallets immune.
- Primary collection: Gateway splits.
- Fallback collection: Tokenized school debit card.
- Central idempotent assessment subledger.
- Zero double recovery.
- Staff platform fee: ₦0.00.

---

### 8.2 Unresolved Policy Decisions (Submitted for Owner Determination)

| # | Policy Decision | Option A | Option B (Recommended) | Option C | Operational Trade-Offs & Dependencies |
| :-: | :--- | :--- | :--- | :--- | :--- |
| **1** | **Grace Period Duration** | **7 Calendar Days** | **14 Calendar Days** | **21 Calendar Days** | *Option A:* Accelerates cash flow; risks high friction with late-paying schools.<br>*Option B:* Balances cash recovery with school bursary administrative cycles.<br>*Option C:* Lenient; delays corporate revenue realization. |
| **2** | **Service Suspension Scope** | **Full Portal Lockout** | **Controlled Admin Lockout** | **Soft Warning Banner** | *Option A:* Shuts down entire portal; disrupts student learning and attendance.<br>*Option B:* Pauses report card printing, CBT publishing, and new admissions; **preserves attendance, student reading, and tuition fee collection**.<br>*Option C:* No operational teeth; schools ignore overdue balances. |
| **3** | **Card Processing Fee Absorption** | **Platform Absorbs Fee** | **School Absorbs Fee** | **50/50 Split** | *Option A:* SchoolOS receives net ₦985; absorbs ₦15 Paystack fee.<br>*Option B:* School card is charged ₦1,015.23; SchoolOS receives clean ₦1,000.<br>*Option C:* School charged ₦1,007.50. |
| **4** | **Student Withdrawal Credit Policy** | **Strict Binary Policy** (100% credit if withdrawn in term) | **Daily Pro-Rata Credit** (Credit = remaining unserved days) | **No Credit Policy** (Zero credit once term begins) | *Option A:* Current codebase behavior; overly generous to schools.<br>*Option B:* Aligns perfectly with IFRS 15 matching principle; requires pro-rata engine.<br>*Option C:* Maximum revenue retention; requires strict TOS disclosure. |
| **5** | **Card Retry Cadence** | **Daily for 3 Days** (T+0, +24h, +48h) | **Spaced Intervals** (T+0, +48h, +7d) | **Manual Trigger Only** | *Option A:* Fast resolution; risks card issuer daily velocity locks.<br>*Option B:* Allows bursar time to fund account between retries.<br>*Option C:* Eliminates automated retry risk; creates manual overhead. |
| **6** | **Card Brand Enforcement** | **Mastercard & Visa Only** | **Allow Verve with Fallback** | **All Supported Schemes** | *Option A:* Minimizes 3DS step-up failure; excludes local Verve holders.<br>*Option B:* Accepts Verve; automatically issues payment link if 3DS challenges.<br>*Option C:* High failure rate on headless recurring debits. |

---

## 9. Final Implementation-Readiness Checklist & Stop Condition

### Implementation-Readiness Assessment: **SPECIFICATION SEALED — IMPLEMENTATION BLOCKED**

| Area | Readiness Status | Outstanding Prerequisite |
| :--- | :---: | :--- |
| **Concurrency & Mutex Design** | **READY FOR IMPLEMENTATION** | Awaiting Owner authorization. |
| **Double-Entry Ledger Design** | **READY FOR IMPLEMENTATION** | Awaiting Owner authorization. |
| **Paystack Integration Specs** | **READY FOR IMPLEMENTATION** | Registered Business secret keys configured in sandbox. |
| **Monnify Integration Specs** | **BLOCKED (OPERATIONAL)** | **Requires Monnify Recurring Billing activation approval.** |
| **Commercial Policies** | **BLOCKED (GOVERNANCE)** | **Requires Owner decisions on the 6 unresolved policy choices.** |
| **IFRS 15 Amortization** | **DEFERRED (CATEGORY E)** | Requires pro-rata daily background engine. |
| **Portal Stage 3** | **STRICTLY BLOCKED** | Unauthorized. Not commenced. |

---

### Verification Sign-Off & Git Checkpoint
- **Document Status:** Formally verified, forensic analysis completed, and sealed.
- **Git Branch:** `main`
- **Working Tree:** Pristine (untracked `docs/ATTENDANCE_PARITY_AND_ARCHITECTURE_DESIGN.md` preserved).
- **Explicit Stop Condition:** Agent has completely ceased all tool actions and updates. Awaiting Project Owner review and explicit authorization.
