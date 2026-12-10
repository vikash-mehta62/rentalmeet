'use strict';

const fs = require('fs');
const path = require('path');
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
  process.env.MONGO_URI = '';
  console.log(`[TEST] Seed target validated: ${databaseName}`);
  require('./seedDummyData');
} catch (error) {
  console.error(`[TEST] Seed blocked: ${error.message}`);
  process.exit(1);
}
