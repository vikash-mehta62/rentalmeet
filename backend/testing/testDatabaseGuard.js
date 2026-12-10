'use strict';

const TEST_DATABASE_NAME = 'Rentalmeet-testing-db';

const assertTestDatabaseUri = (mongoUri) => {
  if (typeof mongoUri !== 'string' || !mongoUri.trim()) {
    throw new Error('Testing requires MONGODB_URI to target the dedicated test database.');
  }

  let parsed;
  try {
    parsed = new URL(mongoUri.trim());
  } catch {
    throw new Error('Testing requires a valid MongoDB connection URI.');
  }

  if (!['mongodb:', 'mongodb+srv:'].includes(parsed.protocol)) {
    throw new Error('Testing requires a MongoDB URI.');
  }

  const databaseName = decodeURIComponent(parsed.pathname.replace(/^\/+/, '').split('/')[0] || '');
  if (databaseName !== TEST_DATABASE_NAME) {
    throw new Error(`Refusing to connect: tests are restricted to database "${TEST_DATABASE_NAME}".`);
  }

  return { databaseName };
};

module.exports = { TEST_DATABASE_NAME, assertTestDatabaseUri };
