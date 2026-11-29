import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash, createPublicKey, verify, scryptSync, X509Certificate} from 'node:crypto';
import {readSource} from '../support/sources.mjs';

test('本地已登记公钥可以验证确切的 WebAuthn assertion', async () => {
  const registry = await readSource('registration');
  const message = await readSource('assertion');
  const data = Buffer.from(message.clientDataJSON, 'base64url');
  const auth = Buffer.from(message.authenticatorData, 'base64url');
  assert.equal(JSON.parse(data).origin, registry.origin);
  assert.deepEqual(auth.subarray(0, 32), createHash('sha256').update(registry.relying_party).digest());
  assert.equal(auth[32] & 5, 5);
  const bytes = Buffer.concat([auth, createHash('sha256').update(data).digest()]);
  assert(verify('sha256', bytes, registry.admins[0].public_key, Buffer.from(message.signature, 'base64url')));
});
test('申请、显示名和发行主体相互独立', async () => {
  const {owner, requests, changes} = await readSource('boards');
  assert.equal(requests[0].engagement, requests[1].engagement);
  assert.notEqual(requests[2].engagement, requests[0].engagement);
  assert.equal(changes[0].owner, undefined);
  assert.notEqual(changes[1].owner, owner);
});
