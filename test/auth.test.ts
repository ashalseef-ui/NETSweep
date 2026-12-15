import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasValidBearerToken, isLoopbackHost, validateRemoteAccess } from '../server/auth.ts';

test('remote access requires a strong token', () => {
  assert.throws(() => validateRemoteAccess('0.0.0.0', undefined), /SEEFSCAN_API_TOKEN/);
  assert.throws(() => validateRemoteAccess('0.0.0.0', 'too-short'), /at least 32 bytes/);
  assert.doesNotThrow(() => validateRemoteAccess('0.0.0.0', 'a'.repeat(32)));
});

test('loopback bindings do not require a token', () => {
  assert.equal(isLoopbackHost('127.0.0.1'), true);
  assert.equal(isLoopbackHost('::1'), true);
  assert.equal(isLoopbackHost('0.0.0.0'), false);
  assert.doesNotThrow(() => validateRemoteAccess('127.0.0.1', undefined));
});

test('bearer token validation requires an exact match', () => {
  const expected = 'a'.repeat(32);
  assert.equal(hasValidBearerToken(`Bearer ${expected}`, expected), true);
  assert.equal(hasValidBearerToken(`Bearer ${expected}x`, expected), false);
  assert.equal(hasValidBearerToken(expected, expected), false);
  assert.equal(hasValidBearerToken(undefined, expected), false);
});
