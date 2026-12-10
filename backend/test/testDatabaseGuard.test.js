'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { assertTestDatabaseUri, TEST_DATABASE_NAME } = require('../testing/testDatabaseGuard');

test('accepts only the exact dedicated test database name', () => {
  const result = assertTestDatabaseUri(`mongodb+srv://tester:secret@cluster.example/${TEST_DATABASE_NAME}?retryWrites=true`);
  assert.equal(result.databaseName, TEST_DATABASE_NAME);
});

test('refuses a different database before any connection is attempted', () => {
  assert.throws(
    () => assertTestDatabaseUri('mongodb+srv://tester:secret@cluster.example/rentalmeet'),
    /Refusing to connect/
  );
});

test('refuses missing and malformed MongoDB URIs', () => {
  assert.throws(() => assertTestDatabaseUri(''), /dedicated test database/);
  assert.throws(() => assertTestDatabaseUri('https://example.com/anything'), /MongoDB URI/);
});
