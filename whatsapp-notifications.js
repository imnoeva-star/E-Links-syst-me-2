function normalizeRecipientTelephone(value) {
  const digits = value.replace(/\D/g, '');
  return digits.startsWith('0') ? `243${digits.slice(1)}` : digits;
}

function isValidRecipientTelephone(value) {
  return /^[1-9]\d{7,14}$/.test(normalizeRecipientTelephone(value));
}

module.exports = {
  isValidRecipientTelephone,
  normalizeRecipientTelephone,
};
