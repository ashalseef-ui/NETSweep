import assert from 'node:assert/strict';
import { test } from 'node:test';
import { enumerateLocalSliceCidr, enumerateScanTargets } from '../server/netenv.ts';

test('active scans preserve /31 point-to-point scope', () => {
  assert.equal(enumerateLocalSliceCidr('192.0.2.10', '255.255.255.254'), '192.0.2.10/31');
  assert.deepEqual(enumerateScanTargets('192.0.2.10', '255.255.255.254'), ['192.0.2.10', '192.0.2.11']);
  assert.deepEqual(enumerateScanTargets('192.0.2.11', '255.255.255.254'), ['192.0.2.10', '192.0.2.11']);
});
