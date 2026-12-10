'use strict';

const fs = require('fs');
const path = require('path');
const Module = require('module');
const dotenv = require('dotenv');
const { assertTestDatabaseUri } = require('../testing/testDatabaseGuard');

const envPath = path.join(__dirname, '../.env.test');
if (!fs.existsSync(envPath)) {
  console.error('Missing backend/.env.test. Copy backend/.env.test.example and add a rotated, test-only MongoDB URI.');
  process.exit(1);
}

const loaded = dotenv.config({ path: envPath, override: true });
if (loaded.error) {
  console.error('Could not load backend/.env.test.');
  process.exit(1);
}

try {
  const { databaseName } = assertTestDatabaseUri(process.env.MONGODB_URI);
  process.env.NODE_ENV = 'test';
  process.env.PORT = '5001';
  process.env.FRONTEND_URL = 'http://localhost:3003';
  process.env.MONGO_URI = '';
  process.env.PLATFORM_AUTO_SETTLEMENT_ENABLED = 'false';
  process.env.JWT_EXPIRE = '7d';
  process.env.JWT_SECRET ||= require('crypto').randomBytes(32).toString('hex');
  process.env.ENCRYPTION_KEY ||= require('crypto').randomBytes(16).toString('hex');

  [
    'RAZORPAY_KEY_ID', 'RAZORPAY_WEBHOOK_SECRET',
    'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_S3_BUCKET',
    'SMTP_HOST', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM'
  ].forEach((key) => { process.env[key] = ''; });

  // Use only this local fake for HMAC checks. The Razorpay client itself is
  // replaced with mockRazorpay below, so no real gateway credentials are used.
  process.env.RAZORPAY_KEY_SECRET = 'rentalmeet-local-testing-only-hmac-secret';

  const originalLoad = Module._load;
  const mockRazorpay = require('../testing/mockRazorpay');
  Module._load = function (request, parent, isMain) {
    if (request === 'razorpay') return mockRazorpay;
    return originalLoad.call(this, request, parent, isMain);
  };

  console.log(`[TEST] Database target validated: ${databaseName}`);
  console.log('[TEST] API bound to 127.0.0.1:5001; cron, email, SMS, Firebase, S3 and Razorpay are isolated.');
  require('../server');
} catch (error) {
  console.error(`[TEST] Startup blocked: ${error.message}`);
  process.exit(1);
}
