import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { LocalStorageProvider } from '../dist/modules/website/providers/local-storage.provider.js';

function createTempStorage() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'schoolos-local-media-'));
  const provider = new LocalStorageProvider({
    baseDir: tmpDir,
    signingSecret: 'test-signing-secret-32-characters-long',
  });
  return { tmpDir, provider };
}

test('LocalStorageProvider signs, writes, and serves valid PNG upload safely', async () => {
  const { tmpDir, provider } = createTempStorage();
  try {
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]);
    const storageKey = 'tenant-1/school-1/hero.png';
    const presigned = await provider.generatePresignedUploadUrl({
      storageKey,
      mimeType: 'image/png',
      fileSizeBytes: pngBytes.length,
      ttlSeconds: 300,
    });

    const parsed = new URL(presigned.uploadUrl, 'http://localhost:3005');
    await provider.verifyAndWriteSignedUpload({
      storageKey: parsed.searchParams.get('key'),
      mimeType: parsed.searchParams.get('mime'),
      fileSizeBytes: Number(parsed.searchParams.get('size')),
      expiresAt: Number(parsed.searchParams.get('expires')),
      token: parsed.searchParams.get('token'),
      buffer: pngBytes,
    });

    const served = await provider.readPublicObject(storageKey);
    assert.equal(served.mimeType, 'image/png');
    assert.deepEqual(served.buffer, pngBytes);
    assert.match(provider.getPublicUrl(storageKey), /\/api\/v1\/website\/media\/local-file\?key=/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('LocalStorageProvider rejects tampered signature, expired upload, and path traversal', async () => {
  const { tmpDir, provider } = createTempStorage();
  try {
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const storageKey = 'tenant-1/school-1/hero.png';
    const presigned = await provider.generatePresignedUploadUrl({
      storageKey,
      mimeType: 'image/png',
      fileSizeBytes: pngBytes.length,
      ttlSeconds: 300,
    });
    const parsed = new URL(presigned.uploadUrl, 'http://localhost:3005');

    await assert.rejects(
      () =>
        provider.verifyAndWriteSignedUpload({
          storageKey: parsed.searchParams.get('key'),
          mimeType: parsed.searchParams.get('mime'),
          fileSizeBytes: Number(parsed.searchParams.get('size')),
          expiresAt: Number(parsed.searchParams.get('expires')),
          token: '0'.repeat(64),
          buffer: pngBytes,
        }),
      /Invalid presigned upload signature/i
    );

    await assert.rejects(
      () =>
        provider.verifyAndWriteSignedUpload({
          storageKey,
          mimeType: 'image/png',
          fileSizeBytes: pngBytes.length,
          expiresAt: Math.floor(Date.now() / 1000) - 60,
          token: parsed.searchParams.get('token'),
          buffer: pngBytes,
        }),
      /expired/i
    );

    await assert.rejects(
      () => provider.readPublicObject('../../etc/passwd'),
      /directory traversal|Security violation/i
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
