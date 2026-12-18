/* global fetch, AbortSignal */
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'

const accountName = /^[a-z][a-z0-9-]{1,127}$/
const originalName = /^seul\/original\/[a-f0-9]{32}$/

export async function readProviderJson(response) {
  if (!response.body) throw new SyntaxError('provider body missing')
  const reader = response.body.getReader()
  const chunks = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > 64 * 1024)
        throw new RangeError('provider response exceeds limit')
      chunks.push(value)
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

export async function lookupCloudinaryOriginal(
  target,
  settings,
  fetcher = fetch,
) {
  if (
    !accountName.test(target.account) ||
    !originalName.test(target.publicId) ||
    target.account !== settings.account ||
    !settings.key ||
    !settings.secret
  ) {
    return { state: 'unavailable' }
  }

  let response
  try {
    response = await fetcher(
      'https://api.cloudinary.com/v1_1/' +
        target.account +
        '/resources/image/authenticated/' +
        encodeURIComponent(target.publicId),
      {
        headers: {
          Authorization:
            'Basic ' +
            Buffer.from(settings.key + ':' + settings.secret).toString(
              'base64',
            ),
        },
        redirect: 'error',
        signal: AbortSignal.timeout(6000),
      },
    )
  } catch {
    return { state: 'unavailable' }
  }

  if (response.status !== 200) {
    await response.body?.cancel().catch(() => {})
    return { state: response.status === 404 ? 'not_found' : 'unavailable' }
  }

  let data
  try {
    data = await readProviderJson(response)
  } catch (cause) {
    return {
      state:
        cause instanceof SyntaxError || cause instanceof RangeError
          ? 'inconsistent'
          : 'unavailable',
    }
  }
  return readMediaEvidence(target, data)
}

export function readMediaEvidence(target, data) {
  if (
    !data ||
    data.public_id !== target.publicId ||
    (Object.hasOwn(data, 'cloud_name') && data.cloud_name !== target.account) ||
    data.resource_type !== 'image' ||
    data.type !== 'authenticated' ||
    typeof data.asset_id !== 'string' ||
    !/^[a-f0-9]{32}$/.test(data.asset_id) ||
    !Number.isSafeInteger(data.version) ||
    data.version <= 0 ||
    typeof data.format !== 'string' ||
    !/^[a-z0-9]{1,16}$/.test(data.format) ||
    ![data.bytes, data.width, data.height].every(Number.isSafeInteger)
  ) {
    return { state: 'inconsistent' }
  }
  return {
    state: 'observed',
    evidence: {
      account: target.account,
      publicId: data.public_id,
      assetId: data.asset_id,
      version: data.version,
      resourceType: data.resource_type,
      deliveryType: data.type,
      format: data.format === 'jpeg' ? 'jpg' : data.format,
      bytes: data.bytes,
      width: data.width,
      height: data.height,
    },
  }
}

export function lookupSyntheticOriginal(target, scenario) {
  if (
    target.account !== 'seul-media-fixture' ||
    !originalName.test(target.publicId) ||
    ![
      'valid',
      'invalid',
      'not_found',
      'unavailable',
      'incomplete',
      'inconsistent',
    ].includes(scenario)
  )
    return { state: 'unavailable' }
  if (scenario === 'not_found' || scenario === 'unavailable')
    return { state: scenario }
  const record = {
    public_id: target.publicId,
    asset_id: createHash('sha256')
      .update(target.publicId)
      .digest('hex')
      .slice(0, 32),
    version: 1,
    resource_type: 'image',
    type: 'authenticated',
    format: 'jpeg',
    bytes: scenario === 'invalid' ? 10000001 : 4000,
    width: 100,
    height: 100,
  }
  if (scenario === 'incomplete') delete record.asset_id
  if (scenario === 'inconsistent') record.type = 'upload'
  return readMediaEvidence(target, record)
}
