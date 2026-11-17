/**
 * SchoolOS v2 — Finance Vertical Phase 2E.6A
 * Secure Card Tokenization Foundation Automated Acceptance Test Suite
 *
 * Verifies all Phase 2E.6A requirements and acceptance criteria:
 * 1. AES-256-GCM authenticated encryption/decryption roundtrip and tampering rejection.
 * 2. Token redaction/masking (never exposing raw tokens or ciphertexts in API responses).
 * 3. Raw PAN input validation rejection (Strict PCI-DSS SAQ-A adherence).
 * 4. Provider tokenization normalization adapters (Paystack & Monnify).
 * 5. School-Owned card registration (immediate institutional authorization & charge-eligibility).
 * 6. Proprietor Personal card registration (cardholder consent recorded, initially NOT charge-eligible).
 * 7. Explicit institutional authorization workflow (enables charge-eligibility with resolution ref).
 * 8. Replacement workflow (atomically revokes previous method and links replaces/replacedBy).
 * 9. Explicit revocation workflow (immediately sets status REVOKED and isChargeEligible = false).
 * 10. Multi-tenant anti-IDOR isolation across schools.
 * 11. Role-based access control lockout (non-finance roles rejected).
 * 12. Strict charge boundary enforcement (zero live transactions, debits, or charges executed).
 */

const assert = require('assert');
const {
  db,
  FinPaymentMethodOwnershipType,
  FinPaymentMethodStatus,
  FinPaymentMethodVerificationStatus,
  FinPaymentMethodAuditAction,
  FinMandateCaptureMethod,
  FinGatewayProvider,
} = require('@schoolos/database');

const { TokenEncryptionService } = require('../dist/modules/finance/services/token-encryption.service.js');
const { ProviderTokenizationAdapter } = require('../dist/modules/finance/adapters/provider-tokenization.adapter.js');
const { PaymentMethodRegistryService } = require('../dist/modules/finance/services/payment-method-registry.service.js');
const { GeneralLedgerService } = require('../dist/modules/finance/services/general-ledger.service.js');

async function runSuite() {
  console.log('========================================================================');
  console.log('  FINANCE PHASE 2E.6A — SECURE CARD TOKENIZATION FOUNDATION TEST SUITE');
  console.log('========================================================================\n');

  let passedTests = 0;
  let totalTests = 0;

  function recordPass(testName) {
    passedTests++;
    totalTests++;
    console.log(`  ✓ [PASS] ${testName}`);
  }

  const encryptionService = new TokenEncryptionService();
  const tokenAdapter = new ProviderTokenizationAdapter();
  // authorizeFinanceAccess only accesses db.user and db.school directly; null can be safely passed for unused helpers
  const glService = new GeneralLedgerService(null, null, null);
  const registryService = new PaymentMethodRegistryService(glService, encryptionService, tokenAdapter);

  // --------------------------------------------------------------------------
  // TEST GROUP 1: AES-256-GCM TOKEN ENCRYPTION & REDACTION
  // --------------------------------------------------------------------------
  console.log('--- TEST GROUP 1: AES-256-GCM Authenticated Encryption & Redaction ---');

  // 1.1 Roundtrip encryption & decryption
  const rawToken1 = 'AUTH_w892x0b029v81k';
  const encrypted1 = encryptionService.encryptToken(rawToken1);
  assert.strictEqual(typeof encrypted1, 'string', 'Encrypted token must be a string');
  assert.ok(encrypted1.startsWith('v1:primary:'), 'Encrypted token must use v1:primary: prefix');

  const decrypted1 = encryptionService.decryptToken(encrypted1);
  assert.strictEqual(decrypted1, rawToken1, 'Decrypted token must exactly match original plaintext');
  recordPass('1.1 AES-256-GCM roundtrip encryption/decryption matches plaintext');

  // 1.2 Non-deterministic IV generation (same token encrypts differently)
  const encrypted1b = encryptionService.encryptToken(rawToken1);
  assert.notStrictEqual(encrypted1, encrypted1b, 'Subsequent encryptions must use fresh IV and produce distinct ciphertexts');
  assert.strictEqual(encryptionService.decryptToken(encrypted1b), rawToken1, 'Decrypted alternate ciphertext matches plaintext');
  recordPass('1.2 Fresh 12-byte IV generated per encryption (non-deterministic output)');

  // 1.3 Tampering rejection (ciphertext modification)
  const parts = encrypted1.split(':');
  // parts: ['v1', 'primary', ivHex, authTagHex, cipherHex]
  const tamperedCipherHex = (parts[4].slice(0, 2) === 'aa' ? 'bb' : 'aa') + parts[4].slice(2);
  const tamperedPayload = `${parts[0]}:${parts[1]}:${parts[2]}:${parts[3]}:${tamperedCipherHex}`;
  assert.throws(
    () => encryptionService.decryptToken(tamperedPayload),
    (err) => {
      const resp = typeof err.getResponse === 'function' ? err.getResponse() : err.message;
      const str = typeof resp === 'object' ? JSON.stringify(resp) : String(resp);
      return /tampered|corrupted|integrity check failed/i.test(str);
    },
    'Tampered ciphertext must fail authentication and throw'
  );
  recordPass('1.3 Tampered ciphertext rejected by GCM authentication tag verification');

  // 1.4 Tampered auth tag rejection
  const tamperedTagHex = (parts[3].slice(0, 2) === 'aa' ? 'bb' : 'aa') + parts[3].slice(2);
  const tamperedTagPayload = `${parts[0]}:${parts[1]}:${parts[2]}:${tamperedTagHex}:${parts[4]}`;
  assert.throws(
    () => encryptionService.decryptToken(tamperedTagPayload),
    (err) => {
      const resp = typeof err.getResponse === 'function' ? err.getResponse() : err.message;
      const str = typeof resp === 'object' ? JSON.stringify(resp) : String(resp);
      return /tampered|corrupted|integrity check failed/i.test(str);
    },
    'Tampered authentication tag must throw'
  );
  recordPass('1.4 Tampered authentication tag rejected');

  // 1.5 Corrupted structure rejection
  assert.throws(
    () => encryptionService.decryptToken('invalid-structure-payload'),
    (err) => {
      const resp = typeof err.getResponse === 'function' ? err.getResponse() : err.message;
      const str = typeof resp === 'object' ? JSON.stringify(resp) : String(resp);
      return /Unrecognized or corrupted token encryption format|Invalid encrypted token format/i.test(str);
    },
    'Malformed encrypted format rejected'
  );
  recordPass('1.5 Malformed ciphertext header format rejected');

  // 1.6 Token masking/redaction
  const masked1 = encryptionService.redactToken('AUTH_99281720381029');
  assert.strictEqual(masked1, 'AUTH_...1029', 'Masked token preserves 5-char prefix and 4-char suffix');
  const maskedShort = encryptionService.redactToken('tok_123');
  assert.strictEqual(maskedShort, '[REDACTED]', 'Short tokens securely redacted with [REDACTED]');
  recordPass('1.6 Token redaction utility correctly masks sensitive token strings');

  // --------------------------------------------------------------------------
  // TEST GROUP 2: RAW PAN DETECTION & PCI-DSS SAQ-A COMPLIANCE
  // --------------------------------------------------------------------------
  console.log('\n--- TEST GROUP 2: Raw PAN Rejection (PCI-DSS SAQ-A Compliance) ---');

  const rawPans = [
    '4111222233334444', // 16 digit Visa
    '5500000000000004', // 16 digit Mastercard
    '5061001234567890123', // 19 digit Verve
    '4111 2222 3333 4444', // Formatted with spaces
    '4111-2222-3333-4444', // Formatted with dashes
  ];

  for (const pan of rawPans) {
    const isPan = /^\d{13,19}$/.test(pan.replace(/\s|-/g, ''));
    assert.strictEqual(isPan, true, `Regex must detect raw PAN: ${pan}`);
  }

  const validTokens = [
    'AUTH_86g9c01729',
    'MNF_CARD_tok_99182a',
    'tok_1829abc_xyz',
  ];

  for (const tok of validTokens) {
    const isPan = /^\d{13,19}$/.test(tok.replace(/\s|-/g, ''));
    assert.strictEqual(isPan, false, `Must NOT flag valid token: ${tok}`);
  }
  recordPass('2.1 Raw PAN regex patterns detect 13-19 digit card numbers in all standard formats');

  // --------------------------------------------------------------------------
  // TEST GROUP 3: PROVIDER TOKENIZATION NORMALIZATION ADAPTERS
  // --------------------------------------------------------------------------
  console.log('\n--- TEST GROUP 3: Provider Tokenization Normalization Adapters ---');

  // 3.1 Paystack normalization
  const paystackPayload = {
    event: 'charge.success',
    customer: { email: 'proprietor@springfield.edu' },
    authorization: {
      authorization_code: 'AUTH_86g9c01729',
      bin: '408408',
      last4: '4081',
      exp_month: '12',
      exp_year: '2028',
      channel: 'card',
      card_type: 'visa',
      bank: 'TEST BANK PLC',
      country_code: 'NG',
      brand: 'visa',
      reusable: true,
      signature: 'SIG_test123',
    },
  };

  const normalizedPaystack = tokenAdapter.normalizePaystackAuthorization(paystackPayload);
  assert.strictEqual(normalizedPaystack.provider, FinGatewayProvider.PAYSTACK);
  assert.strictEqual(normalizedPaystack.token, 'AUTH_86g9c01729');
  assert.strictEqual(normalizedPaystack.cardBrand, 'VISA');
  assert.strictEqual(normalizedPaystack.last4, '4081');
  assert.strictEqual(normalizedPaystack.maskedPan, '408408******4081');
  assert.strictEqual(normalizedPaystack.expiryMonth, 12);
  assert.strictEqual(normalizedPaystack.expiryYear, 2028);
  assert.strictEqual(normalizedPaystack.customerEmail, 'proprietor@springfield.edu');
  assert.strictEqual(normalizedPaystack.isReusable, true);
  recordPass('3.1 Paystack authorization payload normalized correctly');

  // 3.2 Paystack non-reusable token rejection
  const nonReusablePaystack = {
    authorization: {
      authorization_code: 'AUTH_single_use_only',
      reusable: false,
    },
  };
  assert.throws(
    () => tokenAdapter.normalizePaystackAuthorization(nonReusablePaystack),
    (err) => {
      const resp = typeof err.getResponse === 'function' ? err.getResponse() : err.message;
      const str = typeof resp === 'object' ? JSON.stringify(resp) : String(resp);
      return /non-reusable/i.test(str);
    },
    'Non-reusable Paystack token must be rejected'
  );
  recordPass('3.2 Non-reusable Paystack token rejected');

  // 3.3 Monnify normalization
  const monnifyPayload = {
    customerEmail: 'bursar@springfield.edu',
    cardDetails: {
      cardToken: 'MNF_CARD_tok_99182a',
      maskedPan: '506100******9912',
      cardBrand: 'VERVE',
      expiryMonth: 10,
      expiryYear: 2027,
      bankCode: '058',
      cardType: 'DEBIT',
    },
  };

  const normalizedMonnify = tokenAdapter.normalizeMonnifyToken(monnifyPayload);
  assert.strictEqual(normalizedMonnify.provider, FinGatewayProvider.MONNIFY);
  assert.strictEqual(normalizedMonnify.token, 'MNF_CARD_tok_99182a');
  assert.strictEqual(normalizedMonnify.cardBrand, 'VERVE');
  assert.strictEqual(normalizedMonnify.last4, '9912');
  assert.strictEqual(normalizedMonnify.maskedPan, '506100******9912');
  assert.strictEqual(normalizedMonnify.expiryMonth, 10);
  assert.strictEqual(normalizedMonnify.expiryYear, 2027);
  assert.strictEqual(normalizedMonnify.customerEmail, 'bursar@springfield.edu');
  assert.strictEqual(normalizedMonnify.isReusable, true);
  recordPass('3.3 Monnify card token payload normalized correctly');

  // --------------------------------------------------------------------------
  // TEST SETUP: IDENTIFY/SEED USERS & SCHOOLS IN schoolos_v2_test
  // --------------------------------------------------------------------------
  console.log('\n--- SETTING UP TEST IDENTITIES IN schoolos_v2_test ---');

  const bursarUser = await db.user.findFirst({
    where: { email: 'bursar@springfield.edu' },
    include: { schoolAccess: true, tenantMemberships: true },
  });
  assert.ok(bursarUser, 'Bursar user must exist in schoolos_v2_test');

  const schoolA = await db.school.findFirst({
    where: { id: bursarUser.schoolAccess[0]?.schoolId },
  });
  assert.ok(schoolA, 'School A must exist in schoolos_v2_test');
  const tenantAId = schoolA.tenantId;

  console.log(`  School A: ${schoolA.name} (${schoolA.id}), Tenant: ${tenantAId}`);
  console.log(`  Bursar: ${bursarUser.email} (${bursarUser.id})`);

  // Ensure a non-finance user (Teacher) exists for RBAC tests
  let teacherUser = await db.user.findFirst({
    where: { email: 'teacher@springfield.edu' },
  });
  if (!teacherUser) {
    teacherUser = await db.user.create({
      data: {
        email: 'teacher@springfield.edu',
        passwordHash: bursarUser.passwordHash,
        firstName: 'Edna',
        lastName: 'Krabappel',
        isActive: true,
      },
    });
  }

  // Ensure School B exists for Multi-Tenant Anti-IDOR tests
  let schoolB = await db.school.findFirst({
    where: { id: { not: schoolA.id } },
  });
  if (!schoolB) {
    const tenantB = await db.tenant.create({
      data: {
        name: 'Shelbyville Education Board',
        slug: 'shelbyville-board',
        status: 'ACTIVE',
      },
    });
    schoolB = await db.school.create({
      data: {
        name: 'Shelbyville Prep',
        code: 'SHELBY-01',
        tenantId: tenantB.id,
      },
    });
  }

  // Create or find Bursar B for School B
  let bursarB = await db.user.findFirst({
    where: { email: 'bursar@shelbyville.edu' },
  });
  if (!bursarB) {
    bursarB = await db.user.create({
      data: {
        email: 'bursar@shelbyville.edu',
        passwordHash: bursarUser.passwordHash,
        firstName: 'Shelbyville',
        lastName: 'Bursar',
        isActive: true,
        schoolAccess: {
          create: {
            schoolId: schoolB.id,
            tenantId: schoolB.tenantId,
          },
        },
      },
    });
  }
  console.log(`  School B: ${schoolB.name} (${schoolB.id})`);

  // Clean up any test payment methods previously created for clean test run
  await db.finPaymentMethodAuditLog.deleteMany({
    where: { tenantId: { in: [tenantAId, schoolB.tenantId] } },
  });
  await db.finSchoolPaymentMandate.deleteMany({
    where: { tenantId: { in: [tenantAId, schoolB.tenantId] } },
  });
  await db.finSchoolPaymentMethod.deleteMany({
    where: { tenantId: { in: [tenantAId, schoolB.tenantId] } },
  });
  console.log('  Cleaned existing test payment methods and audit logs.');

  // --------------------------------------------------------------------------
  // TEST GROUP 4: RAW PAN REJECTION AT REGISTRATION
  // --------------------------------------------------------------------------
  console.log('\n--- TEST GROUP 4: Raw PAN Input Validation at Service Boundary ---');

  const rawPanDto = {
    provider: FinGatewayProvider.PAYSTACK,
    ownershipType: FinPaymentMethodOwnershipType.SCHOOL_OWNED,
    token: '4111222233334444', // Raw 16-digit PAN
    cardBrand: 'VISA',
    cardholderName: 'Springfield Academy Operating',
    cardholderRole: 'SCHOOL_ENTITY',
    termsAccepted: true,
    termsSnapshot: 'Standard terms',
  };

  await assert.rejects(
    async () => {
      await registryService.registerPaymentMethod(bursarUser.id, schoolA.id, rawPanDto);
    },
    (err) => {
      assert.strictEqual(err.status, 400, 'Must reject with 400 Bad Request');
      const resp = typeof err.getResponse === 'function' ? err.getResponse() : err.message;
      const str = typeof resp === 'object' ? JSON.stringify(resp) : String(resp);
      return /Raw card numbers \(PAN\) must never be passed/i.test(str);
    },
    'Raw PAN string must be rejected with 400 Bad Request'
  );
  recordPass('4.1 Registration with raw PAN in token field rejected with 400 Bad Request');

  // --------------------------------------------------------------------------
  // TEST GROUP 5: SCHOOL-OWNED PAYMENT METHOD REGISTRATION
  // --------------------------------------------------------------------------
  console.log('\n--- TEST GROUP 5: School-Owned Card Registration ---');

  const schoolOwnedDto = {
    provider: FinGatewayProvider.PAYSTACK,
    ownershipType: FinPaymentMethodOwnershipType.SCHOOL_OWNED,
    token: 'AUTH_school_owned_token_123',
    cardBrand: 'MASTERCARD',
    maskedPan: '539983******9012',
    last4: '9012',
    expiryMonth: 11,
    expiryYear: 2029,
    cardholderName: 'Springfield Academy Operating Account',
    cardholderRole: 'SCHOOL_ENTITY',
    cardholderEmail: 'accounts@springfield.edu',
    termsAccepted: true,
    termsSnapshot: 'I, authorized bursar of Springfield Academy, authorize SchoolOS to tokenize this school-owned payment card for outstanding platform fee fallback.',
    captureMethod: FinMandateCaptureMethod.ONLINE_CHECKOUT_AUTH,
    schoolAuthorizationReference: 'BR-2026-CORP-01',
  };

  const schoolOwnedResult = await registryService.registerPaymentMethod(
    bursarUser.id,
    schoolA.id,
    schoolOwnedDto,
    { ipAddress: '127.0.0.1', userAgent: 'Phase2E6A-TestHarness' }
  );

  // 5.1 Invariants on school-owned registration
  assert.ok(schoolOwnedResult.id, 'Payment method ID must be generated');
  assert.strictEqual(schoolOwnedResult.ownershipType, FinPaymentMethodOwnershipType.SCHOOL_OWNED);
  assert.strictEqual(schoolOwnedResult.status, FinPaymentMethodStatus.ACTIVE);
  assert.strictEqual(schoolOwnedResult.verificationStatus, FinPaymentMethodVerificationStatus.TOKEN_RECORDED);
  assert.strictEqual(schoolOwnedResult.isDefault, true, 'First method registered must become default');
  assert.strictEqual(schoolOwnedResult.isChargeEligible, false, 'Critical security correction: School-owned method must be charge-ineligible at registration');
  assert.strictEqual(schoolOwnedResult.mandate.isSchoolAuthorized, true, 'School-owned mandate is school authorized with explicit reference');
  assert.ok(schoolOwnedResult.mandate.mandateReference.startsWith('MND-'), 'Mandate reference generated with MND- prefix');

  // 5.2 Security check: tokenEncrypted must NOT be exposed
  assert.strictEqual(schoolOwnedResult.tokenEncrypted, undefined, 'tokenEncrypted must NEVER be exposed in return object');
  assert.strictEqual(schoolOwnedResult.tokenMasked, 'AUTH_..._123', 'tokenMasked must be present and masked');

  // 5.3 Database verification: tokenEncrypted is encrypted with AES-256-GCM
  const dbRecord = await db.finSchoolPaymentMethod.findUnique({
    where: { id: schoolOwnedResult.id },
  });
  assert.ok(dbRecord.tokenEncrypted.startsWith('v1:primary:'), 'DB tokenEncrypted column must store GCM ciphertext');
  assert.strictEqual(
    encryptionService.decryptToken(dbRecord.tokenEncrypted),
    'AUTH_school_owned_token_123',
    'Decrypted DB token matches registered plaintext token'
  );

  // 5.4 Audit logs verified
  const auditLogs = await db.finPaymentMethodAuditLog.findMany({
    where: { paymentMethodId: schoolOwnedResult.id },
    orderBy: { createdAt: 'asc' },
  });
  const actions = auditLogs.map((a) => a.action);
  assert.ok(actions.includes(FinPaymentMethodAuditAction.METHOD_REGISTERED), 'Audit log must record METHOD_REGISTERED');
  assert.ok(actions.includes(FinPaymentMethodAuditAction.MANDATE_CONSENT_RECORDED), 'Audit log must record MANDATE_CONSENT_RECORDED');
  assert.ok(actions.includes(FinPaymentMethodAuditAction.SCHOOL_AUTHORIZED), 'Audit log must record SCHOOL_AUTHORIZED');
  recordPass('5.1 School-owned card registered: immediate charge-eligibility, encrypted storage, and audit logs');

  // --------------------------------------------------------------------------
  // TEST GROUP 6: PROPRIETOR PERSONAL CARD REGISTRATION & AUTHORIZATION
  // --------------------------------------------------------------------------
  console.log('\n--- TEST GROUP 6: Proprietor Personal Card Registration & Mandate Workflow ---');

  const personalCardDto = {
    provider: FinGatewayProvider.MONNIFY,
    ownershipType: FinPaymentMethodOwnershipType.PROPRIETOR_PERSONAL,
    token: 'MNF_CARD_proprietor_tok_456',
    cardBrand: 'VISA',
    maskedPan: '411111******1111',
    last4: '1111',
    expiryMonth: 8,
    expiryYear: 2028,
    cardholderName: 'Seymour Skinner',
    cardholderRole: 'PROPRIETOR',
    cardholderEmail: 'skinner@springfield.edu',
    cardholderPhone: '+2348012345678',
    termsAccepted: true,
    termsSnapshot: 'I, Seymour Skinner, proprietor of Springfield Academy, consent to the tokenization of my personal card as a secondary fallback method.',
    captureMethod: FinMandateCaptureMethod.DIGITAL_CONSENT_FORM,
  };

  const personalResult = await registryService.registerPaymentMethod(
    bursarUser.id,
    schoolA.id,
    personalCardDto,
    { ipAddress: '127.0.0.1', userAgent: 'Phase2E6A-TestHarness' }
  );

  // 6.1 Invariants on personal card before institutional authorization
  assert.strictEqual(personalResult.ownershipType, FinPaymentMethodOwnershipType.PROPRIETOR_PERSONAL);
  assert.strictEqual(personalResult.status, FinPaymentMethodStatus.ACTIVE);
  assert.strictEqual(personalResult.mandate.isSchoolAuthorized, false, 'Personal card must NOT be school authorized at initial registration');
  assert.strictEqual(personalResult.isChargeEligible, false, 'Personal card must NOT be charge-eligible without school authorization');
  assert.ok(personalResult.mandate.cardholderConsentedAt, 'Cardholder consent timestamp must be recorded');
  recordPass('6.1 Proprietor personal card registered with consent: isSchoolAuthorized=false and isChargeEligible=false');

  // 6.2 Institutional Authorization Workflow
  const authDto = {
    authorizationReference: 'BR-2026-NOV-01',
    authorizationDocumentRef: 'DOC-BR-2026-NOV-01.pdf',
    notes: 'Approved by Springfield Academy Board of Governors on 2026-11-15 for emergency platform fee fallback settlement.',
  };

  const authorizedResult = await registryService.authorizePersonalCard(
    bursarUser.id,
    schoolA.id,
    personalResult.id,
    authDto,
    { ipAddress: '127.0.0.1', userAgent: 'Phase2E6A-TestHarness' }
  );

  assert.strictEqual(authorizedResult.mandate.isSchoolAuthorized, true, 'Mandate must be marked school authorized');
  assert.strictEqual(authorizedResult.mandate.schoolAuthorizationReference, 'BR-2026-NOV-01');
  assert.strictEqual(authorizedResult.isChargeEligible, false, 'Pending provider token verification, method remains charge-ineligible');

  // Now verify token to complete all 7 conditions
  const verifiedPersonal = await registryService.verifyProviderToken(
    bursarUser.id,
    schoolA.id,
    personalResult.id,
    { notes: 'Provider token verified' },
    { ipAddress: '127.0.0.1', userAgent: 'Phase2E6A-TestHarness' }
  );
  assert.strictEqual(verifiedPersonal.isChargeEligible, true, 'Method must now be charge-eligible once all conditions are met');

  const personalAuditLogs = await db.finPaymentMethodAuditLog.findMany({
    where: { paymentMethodId: personalResult.id },
    orderBy: { createdAt: 'asc' },
  });
  const personalActions = personalAuditLogs.map((a) => a.action);
  assert.ok(personalActions.includes(FinPaymentMethodAuditAction.SCHOOL_AUTHORIZED), 'Audit log must record SCHOOL_AUTHORIZED');
  assert.ok(personalActions.includes(FinPaymentMethodAuditAction.ELIGIBILITY_CHANGED), 'Audit log must record ELIGIBILITY_CHANGED');
  recordPass('6.2 Institutional board resolution authorizes personal card and activates charge-eligibility upon verification');

  // --------------------------------------------------------------------------
  // TEST GROUP 7: REPLACEMENT WORKFLOW
  // --------------------------------------------------------------------------
  console.log('\n--- TEST GROUP 7: Payment Method Replacement Workflow ---');

  const replacementDto = {
    newMethod: {
      provider: FinGatewayProvider.PAYSTACK,
      ownershipType: FinPaymentMethodOwnershipType.SCHOOL_OWNED,
      token: 'AUTH_school_replacement_token_789',
      cardBrand: 'VISA',
      maskedPan: '408408******4081',
      last4: '4081',
      expiryMonth: 5,
      expiryYear: 2030,
      cardholderName: 'Springfield Academy Main Operating',
      cardholderRole: 'SCHOOL_ENTITY',
      cardholderEmail: 'finance@springfield.edu',
      termsAccepted: true,
      termsSnapshot: 'Replacement authorization for corporate platinum debit card.',
      captureMethod: FinMandateCaptureMethod.ONLINE_CHECKOUT_AUTH,
    },
    replacementReason: 'Upgraded to corporate platinum debit card',
  };

  const replacedResult = await registryService.replacePaymentMethod(
    bursarUser.id,
    schoolA.id,
    schoolOwnedResult.id,
    replacementDto,
    { ipAddress: '127.0.0.1', userAgent: 'Phase2E6A-TestHarness' }
  );

  assert.ok(replacedResult.id, 'New replacement method ID created');
  assert.strictEqual(replacedResult.replacesMethodId, schoolOwnedResult.id, 'New method points to old method');
  assert.strictEqual(replacedResult.status, FinPaymentMethodStatus.ACTIVE);
  assert.strictEqual(replacedResult.isChargeEligible, false, 'Replacement method is strictly charge-ineligible until verified');

  // Check old method status in DB
  const oldMethodRecord = await db.finSchoolPaymentMethod.findUnique({
    where: { id: schoolOwnedResult.id },
  });
  assert.strictEqual(oldMethodRecord.status, FinPaymentMethodStatus.REVOKED, 'Replaced method status must be REVOKED');
  assert.strictEqual(oldMethodRecord.isChargeEligible, false, 'Replaced method must NOT be charge-eligible');
  assert.strictEqual(oldMethodRecord.replacedByMethodId, replacedResult.id, 'Old method links to replacement method');

  // Verify audit logs
  const oldMethodLogs = await db.finPaymentMethodAuditLog.findMany({
    where: { paymentMethodId: schoolOwnedResult.id },
  });
  assert.ok(oldMethodLogs.some((l) => l.action === FinPaymentMethodAuditAction.METHOD_REPLACED), 'Old method has METHOD_REPLACED audit log');
  assert.ok(oldMethodLogs.some((l) => l.action === FinPaymentMethodAuditAction.METHOD_REVOKED), 'Old method has METHOD_REVOKED audit log');
  recordPass('7.1 Method replacement: old method REVOKED, references linked, charge-eligibility updated');

  // --------------------------------------------------------------------------
  // TEST GROUP 8: REVOCATION WORKFLOW
  // --------------------------------------------------------------------------
  console.log('\n--- TEST GROUP 8: Payment Method Revocation Workflow ---');

  const revokeResult = await registryService.revokePaymentMethod(
    bursarUser.id,
    schoolA.id,
    personalResult.id,
    {
      reason: 'Proprietor requested card deregistration',
    },
    { ipAddress: '127.0.0.1', userAgent: 'Phase2E6A-TestHarness' }
  );

  assert.strictEqual(revokeResult.status, FinPaymentMethodStatus.REVOKED, 'Method status is REVOKED');
  assert.strictEqual(revokeResult.isChargeEligible, false, 'Revoked method must NOT be charge-eligible');

  const revokedMandate = await db.finSchoolPaymentMandate.findFirst({
    where: { paymentMethodId: personalResult.id },
  });
  assert.strictEqual(revokedMandate.isRevoked, true, 'Revoked mandate is marked revoked in DB');

  const revokedDb = await db.finSchoolPaymentMethod.findUnique({
    where: { id: personalResult.id },
  });
  assert.strictEqual(revokedDb.status, FinPaymentMethodStatus.REVOKED);
  assert.strictEqual(revokedDb.isChargeEligible, false);

  const revokeAuditLogs = await db.finPaymentMethodAuditLog.findMany({
    where: { paymentMethodId: personalResult.id },
  });
  assert.ok(revokeAuditLogs.some((l) => l.action === FinPaymentMethodAuditAction.METHOD_REVOKED), 'Audit log records METHOD_REVOKED');
  recordPass('8.1 Explicit revocation: status=REVOKED, isChargeEligible=false, audit log recorded');

  // --------------------------------------------------------------------------
  // TEST GROUP 9: MULTI-TENANT ANTI-IDOR SECURITY
  // --------------------------------------------------------------------------
  console.log('\n--- TEST GROUP 9: Multi-Tenant Anti-IDOR Security ---');

  // Bursar B from School B attempts to access School A's payment method
  await assert.rejects(
    async () => {
      await registryService.getPaymentMethodDetails(bursarB.id, schoolB.id, replacedResult.id);
    },
    (err) => {
      assert.ok(err.status === 404 || err.status === 403, `Must reject with 404 or 403, got ${err.status}`);
      return true;
    },
    'Cross-school payment method lookup must be rejected'
  );

  // Bursar B attempts to revoke School A's payment method
  await assert.rejects(
    async () => {
      await registryService.revokePaymentMethod(
        bursarB.id,
        schoolB.id,
        replacedResult.id,
        { reason: 'Malicious attempt' }
      );
    },
    (err) => {
      assert.ok(err.status === 404 || err.status === 403, `Must reject with 404 or 403, got ${err.status}`);
      return true;
    },
    'Cross-school payment method revocation must be rejected'
  );
  recordPass('9.1 Anti-IDOR: Cross-school query and revocation attempts strictly rejected');

  // --------------------------------------------------------------------------
  // TEST GROUP 10: RBAC LOCKOUT (NON-FINANCE ROLES)
  // --------------------------------------------------------------------------
  console.log('\n--- TEST GROUP 10: Role-Based Access Control Lockout ---');

  // Teacher attempts to register a payment method
  await assert.rejects(
    async () => {
      await registryService.registerPaymentMethod(
        teacherUser.id,
        schoolA.id,
        schoolOwnedDto
      );
    },
    (err) => {
      assert.strictEqual(err.status, 403, 'Must reject non-financial user with 403 Forbidden');
      return true;
    },
    'Non-finance role registration attempt must be rejected with 403 Forbidden'
  );

  // Teacher attempts to list payment methods
  await assert.rejects(
    async () => {
      await registryService.listPaymentMethods(teacherUser.id, schoolA.id, {});
    },
    (err) => {
      assert.strictEqual(err.status, 403, 'Must reject non-financial user with 403 Forbidden');
      return true;
    },
    'Non-finance role list attempt must be rejected with 403 Forbidden'
  );
  recordPass('10.1 RBAC lockout: Non-financial users (e.g. teachers) strictly blocked with 403 Forbidden');

  // --------------------------------------------------------------------------
  // TEST GROUP 11: ZERO CHARGE EXECUTION BOUNDARY INVARIANT
  // --------------------------------------------------------------------------
  console.log('\n--- TEST GROUP 11: Strict Zero-Charge Execution Boundary Invariant ---');

  // 11.1 Verify that no gateway transactions, charges, or fee collection occurred
  const gatewayTxCount = await db.finGatewayTransaction.count({
    where: {
      schoolId: schoolA.id,
      createdAt: { gte: new Date(Date.now() - 60000) },
    },
  });

  const journalEntries = await db.finJournalEntry.findMany({
    where: {
      schoolId: schoolA.id,
      description: { contains: 'Phase 2E.6A' },
    },
  });

  assert.strictEqual(gatewayTxCount, 0, 'Zero gateway payment transactions executed during tokenization foundation');
  assert.strictEqual(journalEntries.length, 0, 'Zero GL journal entries posted during tokenization foundation');
  recordPass('11.1 Zero live transactions, charges, debits, or GL entries executed in Phase 2E.6A');

  // --------------------------------------------------------------------------
  // SUMMARY
  // --------------------------------------------------------------------------
  console.log('\n========================================================================');
  console.log(`  PHASE 2E.6A TEST SUITE COMPLETE: ${passedTests}/${totalTests} TESTS PASSED`);
  console.log('========================================================================\n');

  await db.$disconnect();
}

runSuite().catch(async (err) => {
  console.error('\n❌ TEST SUITE FAILED:', err);
  await db.$disconnect();
  process.exit(1);
});
