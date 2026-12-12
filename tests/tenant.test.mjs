import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tenantFromHost, tenantSignInUrl } from '../src/lib/tenant.ts';

test('deployment tenant hosts use exactly one label under the configured domain', () => {
  for (const code of ['acme', 'beta', 'platform', 'tenant-1']) {
    assert.equal(tenantFromHost(`${code}.agnto.fynity.in`, 'agnto.fynity.in'), code);
  }
  for (const host of ['agnto.fynity.in', 'fynity.in', 'acme.other.in',
    'nested.acme.agnto.fynity.in', 'acme.agnto.fynity.in.attacker.in',
    '-acme.agnto.fynity.in', 'acme-.agnto.fynity.in', 'a'.repeat(64) + '.agnto.fynity.in']) {
    assert.equal(tenantFromHost(host, 'agnto.fynity.in'), undefined, host);
  }
  assert.equal(tenantFromHost('ACME.AGNTO.FYNITY.IN', 'agnto.fynity.in'), 'acme');
  assert.equal(tenantFromHost('acme.staging.example.com', 'staging.example.com'), 'acme');
});

test('local subdomains remain supported', () => {
  assert.equal(tenantFromHost('platform.localhost', 'localhost'), 'platform');
  assert.equal(tenantFromHost('localhost', 'localhost'), undefined);
  assert.equal(tenantFromHost('127.0.0.1', 'localhost'), undefined);
});

test('sign-in after activation goes to the tenant host, which the plain domain cannot resolve', () => {
  assert.equal(tenantSignInUrl('acme', new URL('https://agnto.fynity.in/activate?token=x'), 'agnto.fynity.in'), 'https://acme.agnto.fynity.in/login');
  assert.equal(tenantSignInUrl('acme', new URL('http://localhost:5173/activate'), 'localhost'), 'http://acme.localhost:5173/login');
  // Already on the tenant's host: stay in the app.
  assert.equal(tenantSignInUrl('acme', new URL('https://acme.agnto.fynity.in/activate'), 'agnto.fynity.in'), '/login');
});
