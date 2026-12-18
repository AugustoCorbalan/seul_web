/* global Response, ReadableStream */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  lookupCloudinaryOriginal,
  lookupSyntheticOriginal,
} from '../supabase/functions/_shared/media-confirmation.mjs'

const target = {
  account: 'seul-media-fixture',
  publicId: 'seul/original/' + '0'.repeat(32),
}
const settings = {
  account: target.account,
  key: 'fixture-key',
  secret: 'fixture-material',
}
const sample = {
  public_id: target.publicId,
  asset_id: 'a'.repeat(32),
  version: 12,
  resource_type: 'image',
  type: 'authenticated',
  format: 'jpeg',
  bytes: 600,
  width: 25,
  height: 25,
}

test('lookup uses only the reserved Cloudinary Admin API path and does not follow redirects', async () => {
  const result = await lookupCloudinaryOriginal(
    target,
    settings,
    (url, request) => {
      assert.equal(
        url,
        'https://api.cloudinary.com/v1_1/seul-media-fixture/resources/image/authenticated/' +
          encodeURIComponent(target.publicId),
      )
      assert.equal(request.redirect, 'error')
      return Response.json(sample)
    },
  )
  assert.equal(result.state, 'observed')
  assert.equal(result.evidence.format, 'jpg')
  assert.equal(result.evidence.account, target.account)
  let attempted = false
  const wrong = await lookupCloudinaryOriginal(
    { ...target, account: 'another-account' },
    settings,
    () => {
      attempted = true
    },
  )
  assert.equal(wrong.state, 'unavailable')
  assert.equal(attempted, false)
})

test('absence, transient errors and incomplete observations are distinguished', async () => {
  for (const [status, state] of [
    [404, 'not_found'],
    [429, 'unavailable'],
    [503, 'unavailable'],
    [401, 'unavailable'],
  ]) {
    const result = await lookupCloudinaryOriginal(
      target,
      settings,
      () => new Response(null, { status }),
    )
    assert.equal(result.state, state)
  }
  assert.equal(
    (
      await lookupCloudinaryOriginal(target, settings, () => {
        throw new Error('timeout')
      })
    ).state,
    'unavailable',
  )
  assert.equal(
    (
      await lookupCloudinaryOriginal(
        target,
        settings,
        () =>
          new Response(
            new ReadableStream({
              start(controller) {
                controller.error(new TypeError('interrupted response'))
              },
            }),
          ),
      )
    ).state,
    'unavailable',
  )
  for (const bad of [
    { ...sample, version: null },
    { ...sample, type: 'upload' },
    { ...sample, cloud_name: 'other' },
  ]) {
    const result = await lookupCloudinaryOriginal(target, settings, () =>
      Response.json(bad),
    )
    assert.equal(result.state, 'inconsistent')
  }
})

test('synthetic adapter covers each outcome without dispatching any request', () => {
  for (const [scenario, state] of [
    ['valid', 'observed'],
    ['invalid', 'observed'],
    ['incomplete', 'inconsistent'],
    ['inconsistent', 'inconsistent'],
    ['unavailable', 'unavailable'],
    ['not_found', 'not_found'],
  ])
    assert.equal(lookupSyntheticOriginal(target, scenario).state, state)
  assert.equal(
    lookupSyntheticOriginal(target, 'invalid').evidence.bytes,
    10000001,
  )
})
