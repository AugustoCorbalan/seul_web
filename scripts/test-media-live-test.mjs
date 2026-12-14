import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  mediaLiveTest,
  scopedMediaTarget,
  signLiveTest,
} from '../supabase/functions/_shared/media-live-test.mjs'

const environment = {
  SEUL_MEDIA_LIVE_TEST: '1',
  SEUL_AUTH_ISSUER: 'http://127.0.0.1:54321/auth/v1',
  SEUL_MEDIA_LIVE_TEST_PREFIX: '1234567890abcdef',
  SEUL_MEDIA_CLOUD_NAME: 'test-cloud',
  SEUL_MEDIA_CLOUD_API_KEY: 'fake-api-key',
  SEUL_MEDIA_CLOUD_API_SECRET: 'fake-api-secret',
}
const settings = mediaLiveTest((key) => environment[key])

test('the real adapter requires both the explicit flag and the exact local issuer', () => {
  for (const override of [
    { SEUL_MEDIA_LIVE_TEST: '0' },
    { SEUL_AUTH_ISSUER: 'https://test-cloud.supabase.co/auth/v1' },
    { SEUL_MEDIA_LIVE_TEST_PREFIX: '123' },
  ])
    assert.equal(
      mediaLiveTest((key) => ({ ...environment, ...override })[key]),
      null,
    )
})

test('the real adapter refuses another identity or prefix before signing', () => {
  const inside = 'seul/original/1234567890abcdef' + '0'.repeat(16)
  const outside = 'seul/original/' + 'f'.repeat(32)
  const expiresAt = Math.floor(Date.now() / 1000) + 60
  const intent = {
    account: 'seul-media-fixture',
    id: 'fixture',
    publicId: inside,
    timestamp: expiresAt - 60,
    expiresAt,
  }
  assert.equal(
    signLiveTest(intent, expiresAt, settings).parameters.public_id,
    inside,
  )
  assert.throws(() =>
    signLiveTest({ ...intent, publicId: outside }, expiresAt, settings),
  )
  assert.throws(() =>
    scopedMediaTarget(
      { ...intent, account: 'another-account' },
      settings,
      'publicId',
    ),
  )
})
