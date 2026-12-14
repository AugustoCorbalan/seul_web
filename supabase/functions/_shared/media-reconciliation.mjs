/* global AbortSignal, URLSearchParams, fetch */
import { Buffer } from 'node:buffer'
import { readProviderJson } from './media-confirmation.mjs'

const kinds = ['image', 'raw', 'video']
const deliveries = ['authenticated', 'upload']
const identity = /^seul\/(original|commercial)\/[a-f0-9]{32}$/
const rawIdentity =
  /^(seul\/(?:original|commercial)\/[a-f0-9]{32})\.[a-zA-Z0-9]{1,12}$/
const assetId = /^[a-f0-9]{32}$/
const key = (entry) =>
  [entry.resource_type, entry.type, entry.public_id].join(':')

function reservedId(entry) {
  if (identity.test(entry.public_id)) return entry.public_id
  return entry.resource_type === 'raw'
    ? rawIdentity.exec(entry.public_id)?.[1]
    : undefined
}

async function readInventory(adapter, withinBudget) {
  const all = new Map()
  const ids = new Set()
  for (const kind of kinds) {
    for (const type of deliveries) {
      let next = null
      const visited = new Set()
      do {
        if (!withinBudget()) throw new Error('inventory_deadline')
        const page = await adapter.list(kind, type, next)
        if (
          !Array.isArray(page?.resources) ||
          (page.next_cursor != null &&
            (typeof page.next_cursor !== 'string' ||
              !page.next_cursor ||
              visited.has(page.next_cursor)))
        ) {
          throw new Error('incomplete_inventory')
        }
        for (const entry of page.resources) {
          if (
            entry?.resource_type !== kind ||
            entry?.type !== type ||
            typeof entry.public_id !== 'string'
          ) {
            throw new Error('incomplete_inventory')
          }
          if (!reservedId(entry)) continue
          if (
            !assetId.test(entry.asset_id) ||
            !Number.isSafeInteger(entry.version) ||
            entry.version <= 0 ||
            all.has(key(entry)) ||
            ids.has(entry.asset_id) ||
            !Number.isFinite(Date.parse(entry.created_at))
          )
            throw new Error('ambiguous_inventory')
          all.set(key(entry), entry)
          ids.add(entry.asset_id)
        }
        next = page.next_cursor ?? null
        visited.add(next)
        if (visited.size > 200) throw new Error('inventory_page_limit')
      } while (next)
    }
  }
  return [...all.values()]
}

const matches = (entry, publicId, asset, version, type) =>
  entry.public_id === publicId &&
  entry.asset_id === asset &&
  entry.version === version &&
  entry.resource_type === 'image' &&
  entry.type === type

export async function reconcileMediaBatch(
  jobs,
  readExpected,
  adapter,
  now = Date.now(),
  canWrite = () => true,
) {
  const results = new Map(jobs.map(({ id }) => [id, 'retry']))
  if (!jobs.length) return results
  // Inventory precedes the trusted DB snapshot so a newly reserved Public ID
  // discovered in the scan is already visible to the classification pass.
  let inventory, expected
  try {
    inventory = await readInventory(adapter, canWrite)
    expected = await readExpected()
  } catch {
    return results
  }
  const byId = new Map(expected.map((row) => [row.id, row]))
  if (
    jobs.some(
      ({ id, kind }) =>
        !byId.get(id)?.claimed || byId.get(id).worker_kind !== kind,
    )
  )
    return results
  const registered = new Map()
  const registeredAssets = new Map()
  for (const row of expected) {
    registered.set(row.original_public_id, row)
    if (row.commercial_public_id) registered.set(row.commercial_public_id, row)
    if (row.original_asset_id)
      registeredAssets.set(row.original_asset_id, row.original_public_id)
    if (row.commercial_asset_id)
      registeredAssets.set(row.commercial_asset_id, row.commercial_public_id)
  }
  const groups = new Map()
  for (const entry of inventory) {
    const id = reservedId(entry)
    if (!groups.has(id)) groups.set(id, [])
    groups.get(id).push(entry)
  }
  const remove = async (entry) => {
    const recordedName = registeredAssets.get(entry.asset_id)
    if (recordedName && recordedName !== entry.public_id) return false
    if (!canWrite()) return false
    try {
      return (await adapter.remove(entry)) === true
    } catch {
      return false
    }
  }
  const absent = async (id, asset, type) => {
    if (!id) return !asset
    try {
      return (await adapter.absent(id, asset, type)) === true
    } catch {
      return false
    }
  }
  let orphanFailure = false
  if (jobs.some(({ kind }) => kind === 'upload')) {
    for (const entry of inventory) {
      const id = reservedId(entry)
      const row = registered.get(id)
      const age = now - Date.parse(entry.created_at)
      if (!row) {
        if (
          !registeredAssets.has(entry.asset_id) &&
          age > 86_400_000 &&
          !(await remove(entry))
        )
          orphanFailure = true
        continue
      }
      // Terminal rows and retired commercial IDs cannot be reattached or reused.
      // Their late materializations can only be removed with positive evidence.
      if (row.referenced && row.lifecycle_state === 'deleted') continue
      const commercial = id === row.commercial_public_id
      const retiredCopy = commercial && row.commercial_retired_at
      const staleUpload =
        !commercial &&
        !row.referenced &&
        ['awaiting_upload', 'rejected', 'deleted'].includes(
          row.lifecycle_state,
        ) &&
        Date.parse(row.signature_expires_at) <= now &&
        (entry.resource_type !== 'image' || !row.original_asset_id)
      if (row.lifecycle_state !== 'deleted' && !retiredCopy && !staleUpload)
        continue
      if (row.claimed && row.worker_kind !== 'upload') continue
      const exact = commercial
        ? matches(
            entry,
            id,
            row.commercial_asset_id,
            row.commercial_version,
            'upload',
          )
        : matches(
            entry,
            id,
            row.original_asset_id,
            row.original_version,
            'authenticated',
          )
      const source = row.original_asset_id + '_' + row.original_version
      const lateCopy =
        commercial &&
        !row.commercial_asset_id &&
        row.original_asset_id &&
        entry.public_id === id &&
        entry.type === 'upload' &&
        entry.resource_type === 'image' &&
        entry.context?.custom?.seul_source === source
      if ((exact || lateCopy || staleUpload) && !(await remove(entry)))
        orphanFailure = true
    }
  }
  for (const { id, kind } of jobs) {
    const row = byId.get(id)
    const original = groups.get(row.original_public_id) ?? []
    const commercial = groups.get(row.commercial_public_id) ?? []
    const originalMatch = (e) =>
      matches(
        e,
        row.original_public_id,
        row.original_asset_id,
        row.original_version,
        'authenticated',
      )
    const copyMatch = (e) =>
      matches(
        e,
        row.commercial_public_id,
        row.commercial_asset_id,
        row.commercial_version,
        'upload',
      )
    if (kind === 'deletion') {
      if (
        row.referenced ||
        original.some((entry) => !originalMatch(entry)) ||
        commercial.some((entry) => !copyMatch(entry))
      )
        continue
      let cleared = true
      for (const entry of [...original, ...commercial])
        if (!(await remove(entry))) cleared = false
      if (
        cleared &&
        (await absent(
          row.original_public_id,
          row.original_asset_id,
          'authenticated',
        )) &&
        (await absent(
          row.commercial_public_id,
          row.commercial_asset_id,
          'upload',
        ))
      )
        results.set(id, 'verified')
      continue
    }
    if (kind === 'publication') {
      if (row.lifecycle_state !== 'deleted' && !original.some(originalMatch))
        continue
      // An uncertain copy can only be cleaned when its own trusted marker
      // identifies the immutable source of this reserved commercial Public ID.
      const source = row.original_asset_id + '_' + row.original_version
      if (
        commercial.some(
          (entry) =>
            !copyMatch(entry) &&
            (row.commercial_asset_id ||
              entry.public_id !== row.commercial_public_id ||
              entry.type !== 'upload' ||
              entry.resource_type !== 'image' ||
              entry.context?.custom?.seul_source !== source),
        )
      )
        continue
      let cleared = true
      if (row.lifecycle_state === 'published') continue
      for (const entry of commercial)
        if (!(await remove(entry))) cleared = false
      if (
        cleared &&
        (await absent(
          row.commercial_public_id,
          row.commercial_asset_id,
          'upload',
        ))
      )
        results.set(id, 'verified')
      continue
    }
    if (
      orphanFailure ||
      !Number.isFinite(Date.parse(row.signature_expires_at)) ||
      Date.parse(row.signature_expires_at) > now
    )
      continue
    if (
      ['verified', 'publish_pending', 'published'].includes(
        row.lifecycle_state,
      ) &&
      !original.some(originalMatch)
    )
      continue
    if (row.lifecycle_state === 'published' && !commercial.some(copyMatch))
      continue
    let cleared = true
    for (const entry of original) {
      if (
        originalMatch(entry) &&
        !['deleted', 'rejected'].includes(row.lifecycle_state)
      )
        continue
      if (
        row.referenced ||
        (row.original_asset_id &&
          !originalMatch(entry) &&
          entry.resource_type === 'image') ||
        !(await remove(entry))
      )
        cleared = false
    }
    if (cleared) results.set(id, 'verified')
  }
  return results
}

// A fixture lives only inside a worker invocation. Persisted outcomes live in
// Postgres. The HTTP route never constructs the credentialed adapter.
export function syntheticMediaInventory(records) {
  const rows = new Map(records.map((entry) => [key(entry), entry]))
  return {
    list(kind, type, cursor) {
      const page = [...rows.values()].filter(
        (entry) => entry.resource_type === kind && entry.type === type,
      )
      const i = cursor === null ? 0 : Number(cursor)
      return {
        resources: page.slice(i, i + 2),
        next_cursor: i + 2 < page.length ? String(i + 2) : null,
      }
    },
    remove(entry) {
      return rows.delete(key(entry)) || !rows.has(key(entry))
    },
    absent(id, asset, type) {
      return ![...rows.values()].some(
        (entry) =>
          entry.asset_id === asset ||
          (entry.public_id === id &&
            entry.type === type &&
            entry.resource_type === 'image'),
      )
    },
  }
}

export function cloudinaryMediaInventory(settings, fetcher = fetch) {
  if (
    !/^[a-z][a-z0-9-]{1,127}$/.test(settings.account) ||
    !settings.key ||
    !settings.secret
  )
    throw new Error('invalid_inventory_settings')
  const base = 'https://api.cloudinary.com/v1_1/' + settings.account
  const authorization =
    'Basic ' +
    Buffer.from(settings.key + ':' + settings.secret).toString('base64')
  async function request(path, method = 'GET') {
    try {
      const response = await fetcher(base + path, {
        method,
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
        headers: { Authorization: authorization },
      })
      if (method === 'GET' && response.status === 200)
        return { status: 200, data: await readProviderJson(response) }
      await response.body?.cancel().catch(() => {})
      return { status: response.status }
    } catch {
      return { status: 0 }
    }
  }
  return {
    async absent(id, asset, type) {
      if (
        !identity.test(id) ||
        (settings.scope && !settings.scope.test(id)) ||
        !deliveries.includes(type) ||
        (asset && !assetId.test(asset))
      )
        return false
      const named = await request(
        '/resources/image/' + type + '/' + encodeURIComponent(id),
      )
      return (
        named.status === 404 &&
        (!asset || (await request('/resources/' + asset)).status === 404)
      )
    },
    async list(kind, type, cursor) {
      if (!kinds.includes(kind) || !deliveries.includes(type))
        throw new Error('invalid_inventory_scope')
      const bucket = settings.scope && cursor?.startsWith('1:') ? 1 : 0
      const query = new URLSearchParams({
        prefix: settings.scope
          ? 'seul/' + ['original', 'commercial'][bucket] + '/' + settings.prefix
          : 'seul/',
        max_results: '100',
        context: 'true',
      })
      const next = settings.scope ? cursor?.slice(2) : cursor
      if (next) query.set('next_cursor', next)
      const response = await request(
        '/resources/' + kind + '/' + type + '?' + query,
      )
      if (response.status !== 200) throw new Error('inventory_unavailable')
      if (!settings.scope) return response.data
      if (!Array.isArray(response.data?.resources))
        throw new Error('inventory_unavailable')
      return {
        ...response.data,
        resources: response.data.resources.filter((entry) =>
          settings.scope.test(entry.public_id),
        ),
        next_cursor: response.data.next_cursor
          ? bucket + ':' + response.data.next_cursor
          : bucket === 0
            ? '1:'
            : null,
      }
    },
    async remove(entry) {
      if (
        !reservedId(entry) ||
        (settings.scope && !settings.scope.test(entry.public_id)) ||
        !assetId.test(entry.asset_id) ||
        !kinds.includes(entry.resource_type) ||
        !deliveries.includes(entry.type)
      )
        return false
      const path = '/resources/' + entry.asset_id
      const name =
        '/resources/' +
        entry.resource_type +
        '/' +
        entry.type +
        '/' +
        encodeURIComponent(entry.public_id)
      const present = await request(path)
      if (present.status === 404) return (await request(name)).status === 404
      const record = present.data
      if (
        present.status !== 200 ||
        record?.asset_id !== entry.asset_id ||
        key(record) !== key(entry) ||
        record.version !== entry.version
      )
        return false
      await request(
        '/resources?' +
          new URLSearchParams({
            'asset_ids[]': entry.asset_id,
            invalidate: 'true',
            keep_original: 'false',
          }),
        'DELETE',
      )
      const [byId, byName] = await Promise.all([request(path), request(name)])
      return byId.status === 404 && byName.status === 404
    },
  }
}
