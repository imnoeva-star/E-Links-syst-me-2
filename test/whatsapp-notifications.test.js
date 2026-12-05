const assert = require('node:assert/strict');
const { test } = require('node:test');
const {
  isValidRecipientTelephone,
  normalizeRecipientTelephone,
} = require('../whatsapp-notifications');

test('local Congolese numbers are normalized for WhatsApp delivery', () => {
  assert.equal(normalizeRecipientTelephone('0812 345 678'), '243812345678');
  assert.equal(isValidRecipientTelephone('0812 345 678'), true);
  assert.equal(isValidRecipientTelephone('+243 812 345 678'), true);
  assert.equal(isValidRecipientTelephone('123'), false);
});
