/* global fetch, AbortSignal, FormData */
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import {
  lookupCloudinaryOriginal,
  readProviderJson,
} from './media-confirmation.mjs'

const recipe = 'c_limit,h_1600,w_1600/q_auto'
const hexId = /^[a-f0-9]{32}$/
const formats = ['jpg', 'png', 'webp']
const sourceMarker = (target) =>
  target.originalAssetId + '_' + target.originalVersion

function commercialEvidence(target, data) {
  const format = data?.format === 'jpeg' ? 'jpg' : data?.format
  if (
    data?.public_id !== target.publicId ||
    (data.cloud_name !== undefined && data.cloud_name !== target.account) ||
    data.type !== 'upload' ||
    data.resource_type !== 'image' ||
    !hexId.test(data.asset_id) ||
    data.asset_id === target.originalAssetId ||
    data.context?.custom?.seul_source !== sourceMarker(target) ||
    !formats.includes(format) ||
    ![data.version, data.bytes, data.width, data.height].every(
      (value) => Number.isSafeInteger(value) && value > 0,
    ) ||
    data.bytes > 10000000 ||
    data.width > Math.min(1600, target.width) ||
    data.height > Math.min(1600, target.height)
  )
    return { state: 'inconsistent' }
  return {
    state: 'observed',
    evidence: {
      account: target.account,
      publicId: data.public_id,
      assetId: data.asset_id,
      version: data.version,
      resourceType: data.resource_type,
      deliveryType: data.type,
      format,
      bytes: data.bytes,
      width: data.width,
      height: data.height,
      source: sourceMarker(target),
    },
  }
}

export async function publishCloudinaryCopy(target, settings, fetcher = fetch) {
  if (
    target.account !== settings.account ||
    !/^[a-z][a-z0-9-]{1,127}$/.test(target.account) ||
    !/^seul\/commercial\/[a-f0-9]{32}$/.test(target.publicId) ||
    !/^seul\/original\/[a-f0-9]{32}$/.test(target.originalPublicId) ||
    !hexId.test(target.originalAssetId) ||
    !formats.includes(target.originalFormat) ||
    ![target.originalVersion, target.width, target.height].every(
      (value) => Number.isSafeInteger(value) && value > 0,
    ) ||
    !settings.key ||
    !settings.secret
  )
    return { state: 'inconsistent' }

  const base = 'https://api.cloudinary.com/v1_1/' + target.account
  const request = (path, options) =>
    fetcher(base + path, {
      ...options,
      redirect: 'error',
      signal: AbortSignal.timeout(6000),
    })
  async function lookup() {
    try {
      const result = await request(
        '/resources/image/upload/' +
          encodeURIComponent(target.publicId) +
          '?context=true',
        {
          headers: {
            Authorization:
              'Basic ' +
              Buffer.from(settings.key + ':' + settings.secret).toString(
                'base64',
              ),
          },
        },
      )
      if (result.status === 200)
        return commercialEvidence(target, await readProviderJson(result))
      await result.body?.cancel().catch(() => {})
      return { state: result.status === 404 ? 'not_found' : 'unavailable' }
    } catch (cause) {
      return {
        state:
          cause instanceof SyntaxError || cause instanceof RangeError
            ? 'inconsistent'
            : 'unavailable',
      }
    }
  }
  async function mutate(path, parameters, file) {
    const signed = {
      ...parameters,
      timestamp: String(Math.floor(Date.now() / 1000)),
    }
    const canonical = Object.keys(signed)
      .sort()
      .map((key) => key + '=' + signed[key])
      .join('&')
    const signature = createHash('sha1')
      .update(canonical + settings.secret)
      .digest('hex')
    const body = new FormData()
    for (const [key, value] of Object.entries(signed)) body.set(key, value)
    body.set('api_key', settings.key)
    body.set('signature', signature)
    if (file) body.set('file', file)
    try {
      const result = await request(path, { method: 'POST', body })
      await result.body?.cancel().catch(() => {})
      if (result.ok) return 'ok'
      return [400, 413, 415, 422].includes(result.status)
        ? 'rejected'
        : 'uncertain'
    } catch {
      return 'uncertain'
    }
  }

  async function checkOriginal() {
    const original = await lookupCloudinaryOriginal(
      { account: target.account, publicId: target.originalPublicId },
      settings,
      fetcher,
    )
    if (original.state !== 'observed')
      return original.state === 'unavailable' ? 'unavailable' : 'inconsistent'
    const { assetId, version, format, width, height } = original.evidence
    return assetId === target.originalAssetId &&
      version === target.originalVersion &&
      format === target.originalFormat &&
      width === target.width &&
      height === target.height
      ? 'matches'
      : 'inconsistent'
  }

  const initial = await checkOriginal()
  if (initial !== 'matches') return { state: initial }
  const existing = await lookup()
  if (existing.state === 'observed') {
    const source = await checkOriginal()
    return source === 'matches' ? existing : { state: source }
  }
  if (existing.state !== 'not_found') return existing
  const generated = await mutate('/image/explicit', {
    public_id: target.originalPublicId,
    type: 'authenticated',
    eager: recipe,
    eager_async: 'false',
  })
  if (generated !== 'ok') return { state: generated }
  const beforeUpload = await checkOriginal()
  if (beforeUpload !== 'matches') return { state: beforeUpload }
  // The version is signed, but is a CDN cache key rather than a content pin.
  const path =
    recipe +
    '/v' +
    target.originalVersion +
    '/' +
    target.originalPublicId +
    '.' +
    target.originalFormat
  const verification = createHash('sha1')
    .update(path + settings.secret)
    .digest('base64url')
    .slice(0, 8)
  const derivative =
    'https://res.cloudinary.com/' +
    target.account +
    '/image/authenticated/s--' +
    verification +
    '--/' +
    path
  const uploaded = await mutate(
    '/image/upload',
    {
      public_id: target.publicId,
      type: 'upload',
      overwrite: 'false',
      async: 'false',
      context: 'seul_source=' + sourceMarker(target),
    },
    derivative,
  )
  const verified = await lookup()
  if (verified.state === 'observed') {
    const source = await checkOriginal()
    return source === 'matches'
      ? verified
      : { state: source === 'unavailable' ? 'uncertain' : source }
  }
  if (verified.state === 'inconsistent') return verified
  return {
    state:
      uploaded === 'rejected' && verified.state === 'not_found'
        ? 'rejected'
        : 'uncertain',
  }
}

export function publishSyntheticCopy(target) {
  if (target.account !== 'seul-media-fixture') return { state: 'unavailable' }
  return commercialEvidence(target, {
    public_id: target.publicId,
    asset_id: createHash('sha256')
      .update(target.publicId)
      .digest('hex')
      .slice(0, 32),
    version: 1,
    resource_type: 'image',
    type: 'upload',
    format: 'jpg',
    bytes: 2000,
    width: Math.min(1600, target.width),
    height: Math.min(1600, target.height),
    context: { custom: { seul_source: sourceMarker(target) } },
  })
}
