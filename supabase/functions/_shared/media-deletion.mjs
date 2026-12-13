/* global fetch, AbortSignal, URLSearchParams */
import { Buffer } from 'node:buffer'
import { readProviderJson } from './media-confirmation.mjs'

export async function deleteCloudinaryMedia(target, settings, fetcher = fetch) {
  const unavailable = { originalAbsent: false, commercialAbsent: false }
  if (
    !/^[a-z][a-z0-9-]{1,127}$/.test(target.account) ||
    settings.account !== target.account ||
    !settings.key ||
    !settings.secret
  )
    return unavailable

  const base = 'https://api.cloudinary.com/v1_1/' + target.account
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
      if (method === 'GET' && response.status === 200) {
        return { status: 200, data: await readProviderJson(response) }
      }
      await response.body?.cancel().catch(() => {})
      return { status: response.status }
    } catch {
      return { status: 0 }
    }
  }

  async function remove(publicId, assetId, version, role, type) {
    if (publicId == null)
      return role === 'commercial' && assetId == null && version == null
    if (
      !new RegExp('^seul/' + role + '/[a-f0-9]{32}$').test(publicId) ||
      (assetId != null &&
        (!/^[a-f0-9]{32}$/.test(assetId) ||
          !Number.isSafeInteger(version) ||
          version <= 0))
    )
      return false
    const publicPath =
      '/resources/image/' + type + '/' + encodeURIComponent(publicId)
    const assetPath = '/resources/' + assetId
    const readPublic = () => request(publicPath)
    const readAsset = () =>
      assetId == null ? { status: 404 } : request(assetPath)
    const matches = (record) =>
      record.status === 200 &&
      record.data?.asset_id === assetId &&
      record.data?.public_id === publicId &&
      record.data?.version === version &&
      record.data?.resource_type === 'image' &&
      record.data?.type === type &&
      (record.data.cloud_name === undefined ||
        record.data.cloud_name === target.account)

    const [byPublic, byAsset] = await Promise.all([readPublic(), readAsset()])
    if (byPublic.status === 404 && byAsset.status === 404) return true
    if (assetId == null || !matches(byPublic) || !matches(byAsset)) return false
    const query = new URLSearchParams({
      'asset_ids[]': assetId,
      invalidate: 'true',
      keep_original: 'false',
    })
    // Always re-read both identities. A lost delete response is ambiguous.
    await request('/resources?' + query, 'DELETE')
    const [publicAfter, assetAfter] = await Promise.all([
      readPublic(),
      readAsset(),
    ])
    return publicAfter.status === 404 && assetAfter.status === 404
  }

  const [originalAbsent, commercialAbsent] = await Promise.all([
    remove(
      target.originalPublicId,
      target.originalAssetId,
      target.originalVersion,
      'original',
      'authenticated',
    ),
    remove(
      target.commercialPublicId,
      target.commercialAssetId,
      target.commercialVersion,
      'commercial',
      'upload',
    ),
  ])
  return { originalAbsent, commercialAbsent }
}

export function deleteSyntheticMedia(target) {
  const absent = target.account === 'seul-media-fixture'
  return { originalAbsent: absent, commercialAbsent: absent }
}
