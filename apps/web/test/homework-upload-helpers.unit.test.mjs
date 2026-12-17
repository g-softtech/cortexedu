import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateHomeworkFile,
  isProtectedHomeworkDownloadUrl,
  MAX_HOMEWORK_FILE_BYTES,
} from '../src/components/homework/homework-upload-helpers.ts';

test('validateHomeworkFile accepts approved extensions within 15 MB', () => {
  for (const name of [
    'worksheet.pdf',
    'diagram.png',
    'photo.jpg',
    'essay.docx',
    'sheet.xlsx',
    'notes.txt',
  ]) {
    const res = validateHomeworkFile({ name, size: 1024 });
    assert.equal(res.valid, true, `Expected ${name} to be valid`);
  }
});

test('validateHomeworkFile rejects files exceeding 15 MB', () => {
  const res = validateHomeworkFile({
    name: 'large.pdf',
    size: MAX_HOMEWORK_FILE_BYTES + 1,
  });
  assert.equal(res.valid, false);
  assert.match(res.error || '', /15 MB/i);
});

test('validateHomeworkFile rejects disallowed file extensions and empty files', () => {
  const exeRes = validateHomeworkFile({ name: 'malware.exe', size: 512 });
  assert.equal(exeRes.valid, false);
  assert.match(exeRes.error || '', /not allowed/i);

  const emptyRes = validateHomeworkFile({ name: 'empty.pdf', size: 0 });
  assert.equal(emptyRes.valid, false);
  assert.match(emptyRes.error || '', /empty/i);
});

test('isProtectedHomeworkDownloadUrl identifies authenticated attachment download routes', () => {
  assert.equal(
    isProtectedHomeworkDownloadUrl('/api/v1/homework/attachments/att-123/download'),
    true
  );
  assert.equal(
    isProtectedHomeworkDownloadUrl('https://example.com/resource.pdf'),
    false
  );
});
