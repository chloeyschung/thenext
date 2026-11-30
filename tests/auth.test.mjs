import assert from 'node:assert/strict';
import { test } from 'node:test';

test('authentication logging never emits provider causes or payload secrets', async (t) => {
  const { buildAuthConfig } = await import('../src/lib/auth/config.ts');
  const logged = []; t.mock.method(console, 'error', (...parts) => logged.push(parts));
  const config = buildAuthConfig({}, {});
  assert.equal(typeof config.logger?.error, 'function');
  config.logger.error({ type: 'CallbackRouteError', cause: { secret: 'sensitive-value' } });
  assert.equal(JSON.stringify(logged).includes('sensitive-value'), false);
  assert.equal(logged.length, 1);
});

test('safe callback diagnostics retain allowlisted OAuth cause and stack category without secrets, URLs, payloads or adapter args', async (t) => {
  const { buildAuthConfig } = await import('../src/lib/auth/config.ts');
  const logged = []; t.mock.method(console, 'error', (...parts) => logged.push(parts));
  const logger = buildAuthConfig({}, {}).logger;
  const secret = 'FAKE-sensitive-token-and-cookie';
  logger.error({ type: 'CallbackRouteError', message: secret, cause: { provider: 'kakao', args: [secret], response: { access_token: secret }, err: { name: 'ResponseBodyError', code: 'OAUTH_RESPONSE_BODY_ERROR', error: 'invalid_client', message: `server responded with an error: invalid_client https://example.test/?token=${secret}`, stack: `ResponseBodyError: ${secret}\n at callback (file:///app/node_modules/@auth/core/lib/actions/callback/oauth/callback.js:94:15?token=${secret})\n at other (https://example.test/${secret}:1:2)`, cause: { access_token: secret } } } });
  const result = JSON.stringify(logged);
  assert.match(result, /CallbackRouteError/); assert.match(result, /ResponseBodyError/); assert.match(result, /OAUTH_RESPONSE_BODY_ERROR/); assert.match(result, /invalid_client/); assert.match(result, /auth-oauth-callback:94:15/);
  assert.doesNotMatch(result, /FAKE-sensitive|https:|file:|access_token|args|example.test|provider/);
  logger.error({ type: secret, cause: { err: { name: secret, code: secret, error: secret, message: secret, stack: secret } } });
  assert.doesNotMatch(JSON.stringify(logged), /FAKE-sensitive/);
});

test('provider account persistence stores identity only, never OAuth access or refresh tokens', async () => {
  const { identityOnlyAdapter } = await import('../src/lib/auth/adapter.ts');
  let persisted;
  const adapter = identityOnlyAdapter({ linkAccount: async data => { persisted = data; } });
  await adapter.linkAccount({ userId: 'owner', provider: 'kakao', providerAccountId: '123', type: 'oauth', access_token: 'do-not-store', refresh_token: 'do-not-store' });
  assert.deepEqual(persisted, { userId: 'owner', provider: 'kakao', providerAccountId: '123', type: 'oauth' });
});

test('private places and provider identities have distinct account, session and owner foreign keys', async () => {
  const { getTableConfig } = await import('drizzle-orm/pg-core');
  const schema = await import('../src/lib/db/schema.ts');
  for (const name of ['users', 'accounts', 'sessions', 'savedLocations']) assert.ok(schema[name], name);
  const accounts = getTableConfig(schema.accounts);
  assert.deepEqual(accounts.primaryKeys[0].columns.map(c => c.name), ['provider', 'provider_account_id']);
  const locations = getTableConfig(schema.savedLocations);
  assert.ok(locations.columns.find(c => c.name === 'user_id' && c.notNull));
  assert.equal(locations.foreignKeys[0].reference().foreignTable, schema.users);
});

test('Kakao is disabled until all credentials exist and uses state, database sessions and no email linking', async () => {
  const { buildAuthConfig, kakaoAvailable } = await import('../src/lib/auth/config.ts');
  const env = { POSTGRES_URL: 'offline-database', AUTH_SECRET: 'offline-test-secret-at-least-32-characters', KAKAO_REST_API_KEY: 'offline-client', AUTH_KAKAO_SECRET: 'offline-provider' };
  assert.equal(kakaoAvailable({ ...env, AUTH_KAKAO_SECRET: '' }), false);
  assert.equal(buildAuthConfig({}, {}).providers.length, 0);
  const config = buildAuthConfig(env, {});
  assert.equal(config.session.strategy, 'database');
  assert.equal(config.basePath, '/api/auth');
  const provider = config.providers[0];
  assert.equal(provider.id, 'kakao');
  assert.deepEqual(provider.options.checks, ['state']);
  assert.equal(provider.options.allowDangerousEmailAccountLinking, false);
  assert.equal(provider.options.clientId, 'offline-client');
  const session = await config.callbacks.session({ session: { user: { name: '검증' }, expires: 'future' }, user: { id: 'owner' } });
  assert.equal(session.user.id, 'owner');
  assert.equal(session.user.email, undefined);
});
