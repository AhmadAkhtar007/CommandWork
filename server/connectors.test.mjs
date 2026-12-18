import test from 'node:test';
import assert from 'node:assert/strict';
import { GOOGLE_PRODUCTS, googleServer, headerArgs } from './connectors.mjs';

test('each Google product gets its own address, Google sign-in and only its permissions; the secret stays out', () => {
  const entry = googleServer('gmail', { clientId: 'x.apps.googleusercontent.com', clientSecret: 'secret' });
  assert.equal(entry.url, 'https://gmailmcp.googleapis.com/mcp/v1self');
  assert.equal(entry.oauth.clientId, 'x.apps.googleusercontent.com');
  assert.equal(entry.oauth.clientSecret, undefined);
  assert.ok(entry.oauth.scopes.every(scope => scope.startsWith('https://www.googleapis.com/auth/gmail.')));
  assert.equal(Object.keys(GOOGLE_PRODUCTS).length, 8);
});

test('headers are accepted one per line, and anything else is refused', () => {
  assert.deepEqual(headerArgs(''), []);
  assert.deepEqual(headerArgs('Authorization: Bearer abc\nX-Team: 7'), ['--header', 'Authorization: Bearer abc', '--header', 'X-Team: 7']);
  assert.throws(() => headerArgs('not a header'), /not a header/);
});
