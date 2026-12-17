import test from 'node:test';
import assert from 'node:assert/strict';

function normalizeHomeworkSubmissionsResponse(res) {
  return Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : [];
}

test('1. Normalizes raw array response from GET /api/v1/homework/:id/submissions', () => {
  const raw = [
    {
      id: 'f7e489f2-141b-449d-b87f-f4ab9efdd2f9',
      studentId: '4ed56707-a5e3-4fe0-a0f2-327137943c18',
      status: 'SUBMITTED',
      student: { firstName: 'Racheal', lastName: 'Itam', studentNumber: 'SOAT/2026/0002' },
    },
  ];
  const result = normalizeHomeworkSubmissionsResponse(raw);
  assert.equal(result.length, 1);
  assert.equal(result[0].student.firstName, 'Racheal');
});

test('2. Supports wrapped { success, data } envelope and safe empty fallback', () => {
  const wrapped = { success: true, data: [{ id: 'sub-1', status: 'SUBMITTED' }] };
  assert.equal(normalizeHomeworkSubmissionsResponse(wrapped).length, 1);
  assert.deepEqual(normalizeHomeworkSubmissionsResponse(null), []);
  assert.deepEqual(normalizeHomeworkSubmissionsResponse({}), []);
});
