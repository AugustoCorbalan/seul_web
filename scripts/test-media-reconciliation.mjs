import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  reconcileMediaBatch,
  syntheticMediaInventory,
} from '../supabase/functions/_shared/media-reconciliation.mjs'

const now = Date.parse('2026-12-13T12:00:00Z')
const created = '2026-12-11T12:00:00Z'
const original = 'seul/original/' + 'a'.repeat(32)
const copy = 'seul/commercial/' + 'b'.repeat(32)
const source = '1'.repeat(32)
const build = (
  public_id,
  asset_id,
  resource_type = 'image',
  type = 'authenticated',
) => ({
  public_id,
  asset_id,
  resource_type,
  type,
  version: 1,
  created_at: created,
})
const expected = (kind) => ({
  id: 'row',
  claimed: true,
  worker_kind: kind,
  lifecycle_state: 'verified',
  original_public_id: original,
  original_asset_id: source,
  original_version: 1,
  commercial_public_id: copy,
  commercial_asset_id: null,
  commercial_version: null,
  signature_expires_at: created,
  referenced: false,
})
const run = (kind, row, adapter) =>
  reconcileMediaBatch([{ id: 'row', kind }], async () => [row], adapter, now)

test('a paginated sweep retains valid assets and collects only old orphans in the managed namespace', async () => {
  const orphans = [
    build('seul/original/' + 'c'.repeat(32), '2'.repeat(32)),
    build('seul/original/' + 'd'.repeat(32), '3'.repeat(32)),
    build('seul/original/' + 'e'.repeat(32) + '.jpg', '4'.repeat(32), 'raw'),
    build('seul/original/' + 'f'.repeat(32), '5'.repeat(32), 'video'),
  ]
  const adapter = syntheticMediaInventory([
    ...orphans,
    build(original, source),
    build('outside/file', '6'.repeat(32)),
  ])
  const removed = []
  const cleanup = adapter.remove
  adapter.remove = (entry) => {
    removed.push(entry.public_id)
    return cleanup(entry)
  }
  assert.equal(
    (await run('upload', expected('upload'), adapter)).get('row'),
    'verified',
  )
  assert.deepEqual(
    removed.sort(),
    orphans.map((entry) => entry.public_id).sort(),
  )
})

test('an incomplete inventory cannot trigger deletion', async () => {
  const adapter = syntheticMediaInventory([build(original, source)])
  adapter.list = (kind) => (kind === 'raw' ? null : { resources: [] })
  adapter.remove = () => assert.fail('incomplete scan must never delete')
  assert.equal(
    (await run('upload', expected('upload'), adapter)).get('row'),
    'retry',
  )
})

test('renamed registered IDs are preserved, while positively identified historical copies are collected', async () => {
  const late = 'seul/commercial/' + 'e'.repeat(32)
  const renamed = 'seul/original/' + 'd'.repeat(32)
  const known = '3'.repeat(32)
  const historical = {
    ...expected('publication'),
    id: 'old',
    claimed: false,
    lifecycle_state: 'deleted',
    original_public_id: 'seul/original/' + 'e'.repeat(32),
    original_asset_id: known,
    commercial_public_id: late,
  }
  const adapter = syntheticMediaInventory([
    build(original, source),
    build(renamed, known),
    {
      ...build(late, '4'.repeat(32), 'image', 'upload'),
      context: { custom: { seul_source: known + '_1' } },
    },
  ])
  const outcomes = await reconcileMediaBatch(
    [{ id: 'row', kind: 'upload' }],
    async () => [expected('upload'), historical],
    adapter,
    now,
  )
  assert.equal(outcomes.get('row'), 'verified')
  assert.equal(adapter.absent(renamed, known, 'authenticated'), false)
  assert.equal(adapter.absent(late, null, 'upload'), true)
})

test('publication recovery removes a matching unconfirmed copy without promoting it', async () => {
  const commercial = {
    ...build(copy, '2'.repeat(32), 'image', 'upload'),
    context: { custom: { seul_source: source + '_1' } },
  }
  const adapter = syntheticMediaInventory([build(original, source), commercial])
  assert.equal(
    (
      await run(
        'publication',
        { ...expected('publication'), lifecycle_state: 'publish_pending' },
        adapter,
      )
    ).get('row'),
    'verified',
  )
  assert.equal(adapter.absent(original, source, 'authenticated'), false)
  assert.equal(adapter.absent(copy, null, 'upload'), true)
})

test('a lost response for either deletion leaves the row pending', async () => {
  const commercial = '2'.repeat(32)
  const adapter = syntheticMediaInventory([
    build(original, source),
    build(copy, commercial, 'image', 'upload'),
  ])
  const remove = adapter.remove
  adapter.remove = (entry) => (entry.type === 'upload' ? false : remove(entry))
  assert.equal(
    (
      await run(
        'deletion',
        {
          ...expected('deletion'),
          lifecycle_state: 'delete_pending',
          commercial_asset_id: commercial,
          commercial_version: 1,
        },
        adapter,
      )
    ).get('row'),
    'retry',
  )
})

test('deletion recovers an unconfirmed commercial copy only with matching source evidence', async () => {
  const row = { ...expected('deletion'), lifecycle_state: 'delete_pending' }
  const commercial = build(copy, '2'.repeat(32), 'image', 'upload')
  const ambiguous = syntheticMediaInventory([
    build(original, source),
    commercial,
  ])
  assert.equal((await run('deletion', row, ambiguous)).get('row'), 'retry')
  assert.equal(ambiguous.absent(original, source, 'authenticated'), false)
  assert.equal(ambiguous.absent(copy, commercial.asset_id, 'upload'), false)

  const verified = syntheticMediaInventory([
    build(original, source),
    { ...commercial, context: { custom: { seul_source: source + '_1' } } },
  ])
  assert.equal((await run('deletion', row, verified)).get('row'), 'verified')
  assert.equal(verified.absent(original, source, 'authenticated'), true)
  assert.equal(verified.absent(copy, commercial.asset_id, 'upload'), true)
})

test('an expired worker budget prevents external deletion even after obtaining a snapshot', async () => {
  const adapter = syntheticMediaInventory([build(original, source)])
  let budget = true
  adapter.remove = () => assert.fail('expired budget must not delete')
  const outcomes = await reconcileMediaBatch(
    [{ id: 'row', kind: 'deletion' }],
    async () => {
      budget = false
      return [{ ...expected('deletion'), lifecycle_state: 'delete_pending' }]
    },
    adapter,
    now,
    () => budget,
  )
  assert.equal(outcomes.get('row'), 'retry')
})
