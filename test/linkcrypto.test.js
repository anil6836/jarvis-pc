'use strict';
const test = require('node:test');
const assert = require('node:assert');
const L = require('../src/main/linkcrypto');

// Fixed vector, also written in the project plan so the phone side can check itself against it.
const K = Buffer.from([...Array(32).keys()]);
const IV = Buffer.from(Array.from({ length: 16 }, (_, i) => 0xa0 + i));
const PT = '{"v":1,"id":"0011223344556677","t":1764300000,"k":"ping"}';
const WIRE_TO_PC = 'oKGio6SlpqeoqaqrrK2ur1NuLKu3NZDjLhkeKGKoHcI07CdyYzaYEsORvlXMPtsRq9fu+Toq66tlBtNwCUrbe1HHRk8NH8dirKOvoD3aq543KTPC+qeTr1+rdVdr6tpE';
const WIRE_TO_PHONE = 'oKGio6SlpqeoqaqrrK2ur1NuLKu3NZDjLhkeKGKoHcI07CdyYzaYEsORvlXMPtsRq9fu+Toq66tlBtNwCUrbe1HHRk8NH8dirKOvoD3aq56KhcivALeq3dPl0vkVXUZ7';

test('fixed vector (matches an independent Python build)', () => {
  const k = L.derive(K);
  assert.strictEqual(k.topicToPc, 'jc9bb3fa9a2d7281004d4679e93e439f');
  assert.strictEqual(k.topicToPhone, 'jcc9b586ced59126bf749ae009d048a8');
  assert.strictEqual(L.seal(k, L.DIR_TO_PC, PT, IV), WIRE_TO_PC);
  assert.strictEqual(L.seal(k, L.DIR_TO_PHONE, PT, IV), WIRE_TO_PHONE);
  assert.deepStrictEqual(L.open(k, L.DIR_TO_PC, WIRE_TO_PC), JSON.parse(PT));
});

test('direction, tamper and wrong key are refused', () => {
  const k = L.derive(K);
  assert.strictEqual(L.open(k, L.DIR_TO_PHONE, WIRE_TO_PC), null, 'wrong direction');
  const raw = Buffer.from(WIRE_TO_PC, 'base64'); raw[20] ^= 1;
  assert.strictEqual(L.open(k, L.DIR_TO_PC, raw.toString('base64')), null, 'flipped bit');
  const other = L.derive(L.newKey());
  assert.strictEqual(L.open(other, L.DIR_TO_PC, WIRE_TO_PC), null, 'other key');
  assert.strictEqual(L.open(k, L.DIR_TO_PC, 'hello'), null);
  assert.strictEqual(L.open(k, L.DIR_TO_PC, ''), null);
});

test('round trip with Telugu text', () => {
  const k = L.derive(L.newKey());
  const msg = { v: 1, id: L.newId(), t: 1764300000, k: 'hello', name: 'అనిల్ ఫోన్' };
  assert.deepStrictEqual(L.open(k, L.DIR_TO_PHONE, L.seal(k, L.DIR_TO_PHONE, msg)), msg);
});

test('QR text round trip, bad QR refused', () => {
  const q = L.qrText(K, 'DESKTOP-PO2GHEF');
  assert.strictEqual(q, 'jarvispc:1:AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8:DESKTOP-PO2GHEF');
  const p = L.parseQr(q);
  assert.ok(p && p.K.equals(K)); assert.strictEqual(p.name, 'DESKTOP-PO2GHEF');
  assert.strictEqual(L.parseQr('jarvispc:2:abc:x'), null);
  assert.strictEqual(L.parseQr('upi://pay?pa=x'), null);
});

test('fresh(): age, skew, replay', () => {
  const seen = new L.IdCache(3);
  const m = { v: 1, id: '0011223344556677', t: 1000, k: 'ping' };
  assert.strictEqual(L.fresh(m, 1000, 1010, seen), 'ok');
  assert.strictEqual(L.fresh(m, 1000, 1010, seen), 'again');
  assert.strictEqual(L.fresh({ ...m, id: 'aaaaaaaaaaaaaaaa' }, 1400, 1400, seen), 'old');
  assert.strictEqual(L.fresh({ ...m, id: 'bbbbbbbbbbbbbbbb' }, 1000, 1400, seen), 'old');
  assert.strictEqual(L.fresh({ ...m, id: 'XYZ' }, 1000, 1000, seen), 'bad');
  for (const id of ['1111111111111111', '2222222222222222', '3333333333333333']) seen.add(id);
  assert.ok(!seen.has('0011223344556677'), 'cache stays small');
});
