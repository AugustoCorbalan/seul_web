/* global fetch, FormData, AbortSignal */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { deflateSync } from 'node:zlib'
import { setTimeout as delay } from 'node:timers/promises'
import { mediaLiveTest } from '../supabase/functions/_shared/media-live-test.mjs'
import { cloudinaryMediaInventory } from '../supabase/functions/_shared/media-reconciliation.mjs'

function syntheticPng() {
  const width = 1600
  const height = 100
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width)
  header.writeUInt32BE(height, 4)
  header[8] = 8
  header[9] = 2
  function chunk(type, data) {
    const body = Buffer.concat([Buffer.from(type), data])
    let crc = 0xffffffff
    for (const byte of body) {
      crc ^= byte
      for (let n = 0; n < 8; n++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
    }
    const size = Buffer.alloc(4)
    size.writeUInt32BE(data.length)
    const sum = Buffer.alloc(4)
    sum.writeUInt32BE((crc ^ 0xffffffff) >>> 0)
    return Buffer.concat([size, body, sum])
  }
  const scan = Buffer.alloc((width * 3 + 1) * height)
  for (let y = 0; y < height; y++)
    scan.fill(70 + y, y * (width * 3 + 1) + 1, (y + 1) * (width * 3 + 1))
  return (
    'data:image/png;base64,' +
    Buffer.concat([
      Buffer.from('89504e470d0a1a0a', 'hex'),
      chunk('IHDR', header),
      chunk('IDAT', deflateSync(scan)),
      chunk('IEND', Buffer.alloc(0)),
    ]).toString('base64')
  )
}

export async function runLiveMediaTest({
  invoke,
  expect,
  sql,
  q,
  weak,
  strong,
}) {
  const settings = mediaLiveTest((key) => process.env[key])
  assert.ok(settings)
  const cdn = 'https://res.cloudinary.com/' + settings.account
  const base = 'https://api.cloudinary.com/v1_1/' + settings.account
  let adminCalls = 0
  const limitedFetch = (url, options) => {
    if (url.startsWith(base + '/resources') || url === base + '/usage')
      adminCalls++
    return fetch(url, {
      ...options,
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
    })
  }
  const inventory = cloudinaryMediaInventory(settings, limitedFetch)
  async function usage() {
    const response = await limitedFetch(base + '/usage', {
      headers: {
        Authorization:
          'Basic ' +
          Buffer.from(settings.key + ':' + settings.secret).toString('base64'),
      },
    })
    assert.equal(response.status, 200, 'Cloudinary usage')
    const data = await response.json()
    assert.equal(data.plan.toLowerCase(), 'free')
    return {
      credits: data.credits?.usage,
      transformations: data.transformations?.usage,
    }
  }
  async function entries() {
    const resources = []
    for (const kind of ['image', 'video', 'raw'])
      for (const type of ['authenticated', 'upload']) {
        let cursor = null
        do {
          const result = await inventory.list(kind, type, cursor)
          resources.push(...result.resources)
          cursor = result.next_cursor ?? null
        } while (cursor)
      }
    return resources
  }
  const png = syntheticPng()
  async function upload(intent, kind = 'image') {
    assert.ok(settings.scope.test(intent.parameters.public_id))
    const data = new FormData()
    for (const [key, val] of Object.entries(intent.parameters))
      data.set(key, String(val))
    data.set('signature', intent.signature)
    data.set('api_key', intent.apiKey)
    data.set('file', png)
    const response = await limitedFetch(base + '/' + kind + '/upload', {
      method: 'POST',
      body: data,
    })
    await response.body?.cancel()
    return response.status
  }
  const before = await usage()
  assert.equal(
    (await entries()).length,
    0,
    'isolated namespace must start empty',
  )
  try {
    const auth = 'authorize_media_upload'
    await expect(auth, weak, 403, { requestId: randomUUID() })
    const first = await expect(auth, strong, 200, { requestId: randomUUID() })
    assert.equal(first.mode, 'live-test')
    assert.equal(await upload(first), 200, 'signed image upload')
    const intentId = first.intentId
    await expect('confirm_media_upload', strong, 200, { intentId })
    const privateDelivery = await limitedFetch(
      cdn + '/image/authenticated/' + first.parameters.public_id + '.png',
      {},
    )
    assert.ok([401, 404].includes(privateDelivery.status))
    await privateDelivery.body?.cancel()
    await expect('publish_media', strong, 200, { intentId })
    const publicId = sql(
      `select commercial_public_id from seul.media_assets where id=${q(intentId)}`,
    )
    assert.ok(settings.scope.test(publicId))
    const sizes = []
    for (const width of [400, 800, 1600]) {
      const recipe =
        process.env['SEUL_MEDIA_RECIPE_' + width] ??
        't_seul_w' + width + '/q_auto/f_auto'
      assert.match(recipe, /^[a-zA-Z0-9_,/]+$/)
      const response = await limitedFetch(
        cdn + '/image/upload/' + recipe + '/' + publicId + '.png',
        { headers: { Accept: 'image/png' } },
      )
      const bytes = Buffer.from(await response.arrayBuffer())
      const pngOutput =
        bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
      sizes.push({
        width,
        status: response.status,
        actual: pngOutput ? bytes.readUInt32BE(16) : null,
      })
    }
    console.log(JSON.stringify({ recipes: sizes }))
    await expect(
      'delete_media',
      strong,
      202,
      { intentId },
      {
        headers: { 'x-seul-test-fault': 'commercial-delete-503' },
      },
    )
    assert.equal(
      sql(
        `select (original_absent_at is not null and commercial_absent_at is null) from seul.media_assets where id=${q(intentId)}`,
      ),
      't',
    )
    const lost = await expect(auth, strong, 200, { requestId: randomUUID() })
    assert.equal(await upload(lost), 200)
    await expect('confirm_media_upload', strong, 200, {
      intentId: lost.intentId,
    })
    const lostResult = await invoke(
      'publish_media',
      strong,
      { intentId: lost.intentId },
      {
        headers: { 'x-seul-test-fault': 'lost-publication-result' },
      },
    )
    assert.equal(lostResult.status, 503)
    assert.equal(lostResult.body?.error?.code, 'media_test_response_lost')
    const lostPublicId = sql(
      `select commercial_public_id from seul.media_assets where id=${q(lost.intentId)}`,
    )
    assert.ok(
      (await entries()).some(
        (entry) => entry.public_id === lostPublicId && entry.type === 'upload',
      ),
      'provider committed the copy before the injected lost result',
    )
    assert.equal(
      sql(
        `select lifecycle_state from seul.media_assets where id=${q(lost.intentId)}`,
      ),
      'publish_pending',
    )
    const abandoned = await expect(auth, strong, 200, {
      requestId: randomUUID(),
    })
    assert.equal(await upload(abandoned), 200, 'abandoned image upload')
    const raw = await upload(abandoned, 'raw')
    console.log(JSON.stringify({ signedRawStatus: raw }))
    await expect('confirm_media_upload', strong, 404, {
      intentId: (await expect(auth, strong, 200, { requestId: randomUUID() }))
        .intentId,
    })
    // Set historical fixture timestamps on this disposable local database only.
    // The scheduler still runs the original 2 h and 24 h rules.
    sql(`begin;
      alter table seul.media_assets disable trigger guard_media_asset_identity;
      update seul.media_assets set signature_issued_at=signature_issued_at-interval '25 hours',
        signature_expires_at=signature_expires_at-interval '25 hours',
        intent_expires_at=intent_expires_at-interval '25 hours',
        original_verified_at=original_verified_at-interval '25 hours',
        reconcile_next_at=reconcile_next_at-interval '25 hours',
        delete_next_at=case when delete_next_at is not null then now() end,
        publish_reconcile_next_at=case when publish_reconcile_next_at is not null then now() end,
        publish_execution_token=null,publish_lease_until=null
      where provider_account='seul-media-fixture'
        and original_public_id like 'seul/original/${settings.prefix}%';
      update seul.media_assets set reconcile_phase='complete',reconcile_next_at=null,
        reconcile_first_completed_at=signature_issued_at+interval '2 hours',
        reconcile_final_completed_at=signature_issued_at+interval '24 hours'
      where id=${q(abandoned.intentId)};
      alter table seul.media_assets enable trigger guard_media_asset_identity;
      commit;`)
    const cronDeadline = Date.now() + 75000
    let sawScheduledAck = false
    while (Date.now() < cronDeadline) {
      sawScheduledAck =
        Number(
          sql(
            "select count(*) from seul.admin_audit_events where action like 'reconcile_media_%'",
          ),
        ) > 0
      if (sawScheduledAck) break
      await delay(3000)
    }
    assert.ok(
      sawScheduledAck,
      'scheduled Cron must reach the real inventory and persist a result',
    )
    const deadline = Date.now() + 130000
    while (Date.now() < deadline) {
      sql('select seul.tick_media_signing_fixture();')
      if (
        sql(
          "select count(*) from seul.media_assets where provider_account='seul-media-fixture' and (reconcile_phase<>'complete' or publish_reconcile_next_at is not null or delete_next_at is not null)",
        ) === '0'
      )
        break
      sql(
        'update seul.media_assets set publish_reconcile_next_at=now() where commercial_retired_at is not null and publish_reconcile_next_at>now() and worker_token is null;',
      )
      await delay(4000)
    }
    assert.equal(
      sql(
        "select count(*) from seul.media_assets where provider_account='seul-media-fixture' and reconcile_phase<>'complete'",
      ),
      '0',
      'load reconciliation',
    )
    assert.equal(
      sql(
        `select lifecycle_state from seul.media_assets where id=${q(intentId)}`,
      ),
      'deleted',
    )
    assert.equal(
      sql(
        `select lifecycle_state from seul.media_assets where id=${q(lost.intentId)}`,
      ),
      'verified',
    )
    await expect('delete_media', strong, 200, { intentId: lost.intentId })
    sql('select seul.tick_media_signing_fixture();')
    assert.equal(
      sql(
        "select count(*) from cron.job where jobname='seul-media-signing-fixture'",
      ),
      '0',
    )
    assert.equal(
      (await entries()).length,
      0,
      'real reconciliation removes abandoned resources',
    )
    assert.ok(
      sizes.every(
        ({ status, actual, width }) => status === 200 && actual === width,
      ),
      'approved recipes yield exact widths',
    )
  } finally {
    let cleaned = false
    for (let attempt = 0; attempt < 3 && !cleaned; attempt++) {
      try {
        for (const entry of await entries()) await inventory.remove(entry)
        cleaned = (await entries()).length === 0
      } catch {
        // An unavailable inventory cannot certify absence.
      }
      if (!cleaned) await delay(3000 * (attempt + 1))
    }
    assert.ok(cleaned, 'scoped cleanup must leave zero external resources')
    const logs = spawnSync(
      'docker',
      ['logs', 'supabase_edge_runtime_seul-store-local'],
      {
        encoding: 'utf8',
        timeout: 5000,
      },
    )
    const edgeAdminRequests =
      logs.status === 0
        ? (
            (logs.stdout + logs.stderr).match(
              /seul_live_cloudinary_admin_request/g,
            ) ?? []
          ).length
        : null
    console.log(
      JSON.stringify({
        testAdminRequests: adminCalls,
        edgeAdminRequests,
        usageBefore: before,
        usageAfter: await usage(),
      }),
    )
  }
}
