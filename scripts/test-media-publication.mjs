/* global Response */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { publishCloudinaryCopy } from '../supabase/functions/_shared/media-publication.mjs'

const target = {
  account: 'test-cloud',
  publicId: 'seul/commercial/' + 'c'.repeat(32),
  originalPublicId: 'seul/original/' + 'a'.repeat(32),
  originalAssetId: 'b'.repeat(32),
  originalVersion: 7,
  originalFormat: 'jpg',
  width: 100,
  height: 100,
}
const settings = {
  account: target.account,
  key: 'mock-key',
  secret: 'mock-secret',
}
const original = {
  public_id: target.originalPublicId,
  asset_id: target.originalAssetId,
  version: 7,
  resource_type: 'image',
  type: 'authenticated',
  format: 'jpg',
  bytes: 4000,
  width: 100,
  height: 100,
}
const commercial = {
  ...original,
  public_id: target.publicId,
  asset_id: 'd'.repeat(32),
  type: 'upload',
  bytes: 2000,
  context: { custom: { seul_source: target.originalAssetId + '_7' } },
}

function transport({
  existing,
  uploadStatus = 200,
  lost = false,
  after,
  originalData = original,
  replaceOnRead = 0,
} = {}) {
  const writes = []
  let lookupCount = 0
  let originalReads = 0
  return {
    writes,
    fetcher(url, options) {
      if (url.includes('/resources/image/authenticated/')) {
        originalReads += 1
        return Response.json(
          originalReads === replaceOnRead
            ? { ...originalData, version: 8 }
            : originalData,
        )
      }
      if (url.includes('/resources/image/upload/')) {
        const data = lookupCount++ === 0 ? existing : after
        return data ? Response.json(data) : new Response(null, { status: 404 })
      }
      assert.equal(options.method, 'POST')
      const body = Object.fromEntries(options.body)
      writes.push({ url, body })
      if (url.endsWith('/image/upload') && lost)
        throw new Error('response lost')
      return new Response(null, {
        status: url.endsWith('/image/upload') ? uploadStatus : 200,
      })
    },
  }
}

test('protected derivative is copied with fixed backend parameters and verified independently', async () => {
  const { writes, fetcher } = transport({ after: commercial })
  const result = await publishCloudinaryCopy(target, settings, fetcher)
  assert.equal(result.state, 'observed')
  assert.equal(result.evidence.width, 100)
  assert.equal(writes.length, 2)
  assert.ok(writes[0].url.endsWith('/image/explicit'))
  assert.equal(writes[0].body.type, 'authenticated')
  assert.equal(writes[0].body.eager, 'c_limit,h_1600,w_1600/q_auto')
  assert.equal(writes[0].body.eager_async, 'false')
  assert.ok(writes[1].url.endsWith('/image/upload'))
  assert.equal(writes[1].body.public_id, target.publicId)
  assert.equal(writes[1].body.overwrite, 'false')
  assert.match(
    writes[1].body.file,
    /^https:\/\/res\.cloudinary\.com\/test-cloud\/image\/authenticated\/s--/,
  )
  assert.match(writes[1].body.file, /\/v7\/seul\/original\//)
  assert.match(writes[1].body.file, /\/s--cIkUZWBM--\//)
  assert.ok(!Object.hasOwn(result.evidence, 'file'))
})

test('a replaced source is rejected both before and after ingesting the derivative', async () => {
  for (const [replaceOnRead, count] of [
    [2, 1],
    [3, 2],
  ]) {
    const { writes, fetcher } = transport({ replaceOnRead, after: commercial })
    assert.equal(
      (await publishCloudinaryCopy(target, settings, fetcher)).state,
      'inconsistent',
    )
    assert.equal(writes.length, count)
  }
})

test('lost response is recoverable and a matching existing copy is never overwritten', async () => {
  const first = transport({ lost: true, after: commercial })
  assert.equal(
    (await publishCloudinaryCopy(target, settings, first.fetcher)).state,
    'observed',
  )
  const retry = transport({ existing: commercial })
  assert.equal(
    (await publishCloudinaryCopy(target, settings, retry.fetcher)).state,
    'observed',
  )
  assert.equal(retry.writes.length, 0)
})

test('uncertain, rejected and inconsistent outcomes remain distinct', async () => {
  for (const [scenario, expected] of [
    [{ lost: true }, 'uncertain'],
    [{ uploadStatus: 429 }, 'uncertain'],
    [{ uploadStatus: 422 }, 'rejected'],
    [{ after: { ...commercial, width: 101 } }, 'inconsistent'],
    [{ after: { ...commercial, context: undefined } }, 'inconsistent'],
    [
      { existing: { ...commercial, asset_id: target.originalAssetId } },
      'inconsistent',
    ],
    [{ originalData: { ...original, version: 8 } }, 'inconsistent'],
  ]) {
    const { fetcher } = transport(scenario)
    assert.equal(
      (await publishCloudinaryCopy(target, settings, fetcher)).state,
      expected,
    )
  }
})
