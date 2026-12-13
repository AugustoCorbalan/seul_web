import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createHash } from 'node:crypto'
import {
  mediaFixtureRevision,
  signMediaFixture,
} from '../supabase/functions/_shared/media-signing-fixture.mjs'

const issuer = 'http://127.0.0.1:54321/auth/v1'
const fixture = {
  id: 'test-intent',
  account: 'seul-media-fixture',
  protocol: 1,
  algorithm: 'sha256',
  keyRef: 'fixture-v1',
  preset: 'fixture-preset-v1',
  publicId: 'seul/original/' + 'a'.repeat(32),
  timestamp: 100,
  expiresAt: 200,
}

test('issuer and fixture mode both gate the endpoint', () => {
  assert.equal(mediaFixtureRevision(undefined, issuer), null)
  assert.equal(
    mediaFixtureRevision('v1', 'https://production.example/auth/v1'),
    null,
  )
  assert.equal(mediaFixtureRevision('v2', issuer), 'v2')
})

test('replay signs the exact persisted parameters with an unusable destination', () => {
  const result = signMediaFixture(fixture, 300, 150000)
  assert.equal(result.endpoint, 'https://media-upload.invalid/image/upload')
  assert.equal(result.mode, 'synthetic')
  const expected = createHash('sha256')
    .update(
      'async=false&backup=false&eager_async=false&overwrite=false&public_id=' +
        fixture.publicId +
        '&timestamp=100&type=authenticated&upload_preset=fixture-preset-v1seul-local-test-fixture-v1',
    )
    .digest('hex')
  assert.ok(result.signature === expected, 'matches the canonical test vector')
  assert.ok(
    JSON.stringify(signMediaFixture(fixture, 300, 160000)) ===
      JSON.stringify(result),
    'replay returns the same packet',
  )
})

test('expired token or intent and mismatched fixtures cannot be signed', () => {
  assert.throws(() => signMediaFixture(fixture, 150, 150000))
  assert.throws(() => signMediaFixture(fixture, 300, 200000))
  assert.throws(() =>
    signMediaFixture({ ...fixture, account: 'real-account' }, 300, 150000),
  )
  assert.throws(() =>
    signMediaFixture({ ...fixture, preset: 'fixture-preset-v2' }, 300, 150000),
  )
})
