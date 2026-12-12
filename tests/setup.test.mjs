import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setupAccess } from '../src/features/setup/access.ts';

const pending = { product: 'BROCORE', businessEntitySetupRequired: true, permissions: ['entity:read', 'entity:manage'] };

test('empty tenants must create an entity before opening operational routes', () => {
  for (const path of ['/', '/leads', '/leads/new', '/proposals/123', '/policies', '/users/import']) {
    assert.equal(setupAccess(pending, path), 'create', path);
  }
});

test('setup and account stay accessible, with exact path boundaries', () => {
  for (const path of ['/setup', '/setup/', '/setup/entities/new', '/setup/roles', '/me', '/me/']) {
    assert.equal(setupAccess(pending, path), 'allowed', path);
  }
  for (const path of ['/setup-other', '/member']) assert.equal(setupAccess(pending, path), 'create');
});

test('missing either entity permission yields recovery rather than a redirect loop', () => {
  for (const permissions of [[], ['entity:read'], ['entity:manage']]) {
    const me = { ...pending, permissions };
    assert.equal(setupAccess(me, '/'), 'waiting');
    assert.equal(setupAccess(me, '/setup/entities/new'), 'waiting');
    assert.equal(setupAccess(me, '/setup/entities/new/'), 'waiting');
    assert.equal(setupAccess(me, '/me'), 'allowed');
    assert.equal(setupAccess(me, '/setup/branding'), 'allowed');
  }
});

test('platform and configured tenants keep their existing destinations', () => {
  for (const me of [{ ...pending, product: 'PLATFORM' }, { ...pending, businessEntitySetupRequired: false }]) {
    for (const path of ['/', '/leads/123', '/setup', '/setup/entities/new']) assert.equal(setupAccess(me, path), 'allowed');
  }
});
