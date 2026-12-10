const CryptoJS = require('crypto-js');

const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY;

exports.encrypt = (text) => {
  return CryptoJS.AES.encrypt(text, ENCRYPTION_KEY).toString();
};

exports.decrypt = (encryptedText) => {
  const bytes = CryptoJS.AES.decrypt(encryptedText, ENCRYPTION_KEY);
  return bytes.toString(CryptoJS.enc.Utf8);
};

exports.safeDecryptBankDetails = (bankDetails) => {
  if (!bankDetails || typeof bankDetails !== 'object') return bankDetails;
  const copy = { ...bankDetails };
  if (copy.accountNumber && String(copy.accountNumber).startsWith('U2FsdGVk')) {
    try {
      const dec = exports.decrypt(copy.accountNumber);
      if (dec) copy.accountNumber = dec;
    } catch (_) {}
  }
  return copy;
};
