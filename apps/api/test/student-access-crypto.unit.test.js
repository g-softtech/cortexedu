const assert = require("assert");

const {
  StudentAccessCryptoService,
} = require("../dist/modules/portal/services/student-access-crypto.service.js");

const {
  SlipStatus,
} = require("../dist/modules/portal/dto/student-access-governance.dto.js");

async function runAllCryptoTests() {
  console.log("================================================================================");
  console.log("  RUNNING STUDENT ACCESS CRYPTOGRAPHIC & PIN UNIT TESTS (STEP 4.4)");
  console.log("================================================================================\n");

  const cryptoService = new StudentAccessCryptoService();
  let passed = 0;
  let total = 0;

  async function test(name, fn) {
    total++;
    try {
      await fn();
      console.log(`  ✓ Test ${total}: ${name}`);
      passed++;
    } catch (err) {
      console.error(`  ✗ Test ${total}: ${name}`);
      console.error(`    Error: ${err.message}\n`);
      throw err;
    }
  }

  // ===========================================================================
  // SECTION 1: SECURE PIN GENERATION & CHARACTER SET
  // ===========================================================================
  console.log("--- SECTION 1: SECURE PIN GENERATION TESTS ---");

  await test("Generates 6-character PIN by default", () => {
    const pin = cryptoService.generateSecurePin();
    assert.strictEqual(typeof pin, "string");
    assert.strictEqual(pin.length, 6);
  });

  await test("Generates custom length PIN when specified", () => {
    const pin = cryptoService.generateSecurePin(8);
    assert.strictEqual(pin.length, 8);
  });

  await test("Excludes ambiguous characters (0, O, 1, I)", () => {
    const ambiguousChars = ["0", "O", "1", "I"];
    for (let i = 0; i < 100; i++) {
      const pin = cryptoService.generateSecurePin(12);
      for (const char of ambiguousChars) {
        assert.strictEqual(
          pin.includes(char),
          false,
          `PIN ${pin} should not contain ambiguous character '${char}'`
        );
      }
    }
  });

  // ===========================================================================
  // SECTION 2: ARGON2ID HASHING & PEPPER VERIFICATION
  // ===========================================================================
  console.log("\n--- SECTION 2: ARGON2ID HASHING & CONSTANT-TIME VERIFICATION TESTS ---");

  await test("Hashes PIN using Argon2id format", async () => {
    const pin = "7K9M3X";
    const hash = await cryptoService.hashPin(pin);
    assert.match(hash, /^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  });

  await test("Verifies correct PIN successfully", async () => {
    const pin = "9W4H2L";
    const hash = await cryptoService.hashPin(pin);
    const isValid = await cryptoService.verifyPin(pin, hash);
    assert.strictEqual(isValid, true);
  });

  await test("Rejects incorrect candidate PIN", async () => {
    const pin = "9W4H2L";
    const wrongPin = "8W4H2L";
    const hash = await cryptoService.hashPin(pin);
    const isValid = await cryptoService.verifyPin(wrongPin, hash);
    assert.strictEqual(isValid, false);
  });

  await test("Fails verification if pepper is different", async () => {
    const pin = "3N7P5Y";
    const hash = await cryptoService.hashPin(pin, "custom-pepper-a");
    const isValidWithCorrectPepper = await cryptoService.verifyPin(pin, hash, "custom-pepper-a");
    const isValidWithWrongPepper = await cryptoService.verifyPin(pin, hash, "custom-pepper-b");
    assert.strictEqual(isValidWithCorrectPepper, true);
    assert.strictEqual(isValidWithWrongPepper, false);
  });

  // ===========================================================================
  // SECTION 3: ATTEMPT EVALUATION, LOCKOUT & EXPIRY
  // ===========================================================================
  console.log("\n--- SECTION 3: PIN ATTEMPT STATE MACHINE & LOCKOUT TESTS ---");

  const now = new Date("2026-11-28T12:00:00Z");
  const futureExpiry = new Date("2026-11-29T12:00:00Z");
  const pastExpiry = new Date("2026-11-27T12:00:00Z");

  await test("Successful PIN attempt transitions status to USED without incrementing attempts", async () => {
    const pin = "4B8D2F";
    const hash = await cryptoService.hashPin(pin);
    const slip = {
      id: "slip-1",
      status: SlipStatus.ISSUED,
      pinAttempts: 1,
      maxAttempts: 5,
      expiresAt: futureExpiry,
    };

    const res = await cryptoService.verifySlipPinAttempt(slip, pin, hash, now);
    assert.strictEqual(res.isSuccess, true);
    assert.strictEqual(res.isLocked, false);
    assert.strictEqual(res.isExpired, false);
    assert.strictEqual(res.nextStatus, SlipStatus.USED);
    assert.strictEqual(res.newAttemptsCount, 1);
  });

  await test("Failed PIN attempt increments attempts count and remains ISSUED under limit", async () => {
    const pin = "4B8D2F";
    const wrongPin = "111111";
    const hash = await cryptoService.hashPin(pin);
    const slip = {
      id: "slip-1",
      status: SlipStatus.ISSUED,
      pinAttempts: 2,
      maxAttempts: 5,
      expiresAt: futureExpiry,
    };

    const res = await cryptoService.verifySlipPinAttempt(slip, wrongPin, hash, now);
    assert.strictEqual(res.isSuccess, false);
    assert.strictEqual(res.isLocked, false);
    assert.strictEqual(res.nextStatus, SlipStatus.ISSUED);
    assert.strictEqual(res.newAttemptsCount, 3);
    assert.match(res.error, /2 attempt\(s\) remaining/);
  });

  await test("Reaching max attempts locks slip for 30 minutes", async () => {
    const pin = "4B8D2F";
    const wrongPin = "999999";
    const hash = await cryptoService.hashPin(pin);
    const slip = {
      id: "slip-1",
      status: SlipStatus.ISSUED,
      pinAttempts: 4,
      maxAttempts: 5,
      expiresAt: futureExpiry,
    };

    const res = await cryptoService.verifySlipPinAttempt(slip, wrongPin, hash, now);
    assert.strictEqual(res.isSuccess, false);
    assert.strictEqual(res.isLocked, true);
    assert.strictEqual(res.nextStatus, SlipStatus.LOCKED);
    assert.strictEqual(res.newAttemptsCount, 5);
    assert.match(res.error, /Slip is locked for 30 minutes/);
    assert.ok(res.lockoutUntil);
    const diffMs = res.lockoutUntil.getTime() - now.getTime();
    assert.strictEqual(diffMs, 30 * 60 * 1000); // exactly 30 minutes
  });

  await test("Rejects attempt when slip is already expired without running hash computation", async () => {
    const slip = {
      id: "slip-expired",
      status: SlipStatus.ISSUED,
      pinAttempts: 0,
      maxAttempts: 5,
      expiresAt: pastExpiry,
    };

    const res = await cryptoService.verifySlipPinAttempt(slip, "ANYPIN", "dummy-hash", now);
    assert.strictEqual(res.isSuccess, false);
    assert.strictEqual(res.isExpired, true);
    assert.strictEqual(res.nextStatus, SlipStatus.EXPIRED);
    assert.match(res.error, /Activation slip has expired/);
  });

  await test("Rejects attempt when slip is currently in active lockout period", async () => {
    const lockoutUntil = new Date(now.getTime() + 15 * 60 * 1000); // 15 min remaining
    const slip = {
      id: "slip-locked",
      status: SlipStatus.LOCKED,
      pinAttempts: 5,
      maxAttempts: 5,
      expiresAt: futureExpiry,
      lockoutUntil,
    };

    const res = await cryptoService.verifySlipPinAttempt(slip, "ANYPIN", "dummy-hash", now);
    assert.strictEqual(res.isSuccess, false);
    assert.strictEqual(res.isLocked, true);
    assert.strictEqual(res.nextStatus, SlipStatus.LOCKED);
    assert.match(res.error, /temporarily locked/);
  });

  console.log(`\n================================================================================`);
  console.log(`  ALL ${total} CRYPTOGRAPHIC & PIN UNIT TESTS PASSED SUCCESSFULLY (${passed}/${total})`);
  console.log(`================================================================================\n`);
}

runAllCryptoTests().catch((err) => {
  console.error("FATAL ERROR IN CRYPTO TESTS:", err);
  process.exit(1);
});
