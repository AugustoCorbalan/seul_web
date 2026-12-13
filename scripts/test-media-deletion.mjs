/* global Response, URL */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deleteCloudinaryMedia } from '../supabase/functions/_shared/media-deletion.mjs'

const target = {
  account: 'test-cloud',
  originalPublicId: 'seul/original/' + 'a'.repeat(32),
  originalAssetId: 'b'.repeat(32),
  originalVersion: 3,
  commercialPublicId: 'seul/commercial/' + 'c'.repeat(32),
  commercialAssetId: 'd'.repeat(32),
  commercialVersion: 4,
}
const settings = {
  account: target.account,
  key: 'mock-key',
  secret: 'mock-secret',
}
const original = {
  asset_id: target.originalAssetId,
  public_id: target.originalPublicId,
  resource_type: 'image',
  type: 'authenticated',
  version: 3,
}
const commercial = {
  asset_id: target.commercialAssetId,
  public_id: target.commercialPublicId,
  resource_type: 'image',
  type: 'upload',
  version: 4,
}

function simulate({
  initial = [original, commercial],
  failId,
  status,
  lost = false,
} = {}) {
  const records = new Map(initial.map((item) => [item.asset_id, item]))
  const writes = []
  const fetcher = (input, options) => {
    const url = new URL(input)
    assert.equal(url.hostname, 'api.cloudinary.com')
    if (options.method === 'DELETE') {
      const id = url.searchParams.get('asset_ids[]')
      assert.equal(url.searchParams.get('invalidate'), 'true')
      assert.equal(url.searchParams.get('keep_original'), 'false')
      writes.push(id)
      if (id === failId) return new Response(null, { status })
      records.delete(id)
      if (lost) throw new Error('response lost')
      return new Response(null, { status: 200 })
    }
    const identity = decodeURIComponent(url.pathname.split('/').at(-1))
    const found =
      records.get(identity) ??
      [...records.values()].find((item) => item.public_id === identity)
    return found ? Response.json(found) : new Response(null, { status: 404 })
  }
  return { fetcher, writes }
}

test('lost responses are recoverable and an absent pair is idempotent', async () => {
  const { fetcher, writes } = simulate({ lost: true })
  const expected = { originalAbsent: true, commercialAbsent: true }
  assert.deepEqual(
    await deleteCloudinaryMedia(target, settings, fetcher),
    expected,
  )
  assert.deepEqual(
    await deleteCloudinaryMedia(target, settings, fetcher),
    expected,
  )
  assert.deepEqual(writes.sort(), [
    target.originalAssetId,
    target.commercialAssetId,
  ])
})

test('partial deletion and provider failures never certify the remaining asset', async () => {
  for (const status of [401, 429, 503]) {
    for (const failId of [target.originalAssetId, target.commercialAssetId]) {
      const { fetcher } = simulate({ failId, status })
      assert.deepEqual(await deleteCloudinaryMedia(target, settings, fetcher), {
        originalAbsent: failId !== target.originalAssetId,
        commercialAbsent: failId !== target.commercialAssetId,
      })
    }
  }
})

test('a replacement, rename, or unverified ID is never destroyed by name', async () => {
  for (const [entry, requested] of [
    [{ ...original, version: 9 }, target],
    [{ ...original, public_id: 'renamed' }, target],
    [original, { ...target, originalAssetId: null, originalVersion: null }],
  ]) {
    const { fetcher, writes } = simulate({ initial: [entry] })
    assert.deepEqual(
      await deleteCloudinaryMedia(requested, settings, fetcher),
      {
        originalAbsent: false,
        commercialAbsent: true,
      },
    )
    assert.deepEqual(writes, [])
  }
})
