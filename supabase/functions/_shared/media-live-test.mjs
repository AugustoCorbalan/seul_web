/* global fetch, URL, console */
import { createHash } from 'node:crypto'

export function logLiveTestFetch(url, options) {
  const target = new URL(url)
  if (
    target.hostname === 'api.cloudinary.com' &&
    target.pathname.includes('/resources')
  )
    console.info('seul_live_cloudinary_admin_request')
  return fetch(url, options)
}

export function mediaLiveTest(env) {
  const prefix = env('SEUL_MEDIA_LIVE_TEST_PREFIX')
  if (
    env('SEUL_MEDIA_LIVE_TEST') !== '1' ||
    env('SEUL_AUTH_ISSUER') !== 'http://127.0.0.1:54321/auth/v1' ||
    !/^[a-f0-9]{16}$/.test(prefix ?? '')
  )
    return null
  const account = env('SEUL_MEDIA_CLOUD_NAME')
  const key = env('SEUL_MEDIA_CLOUD_API_KEY')
  const secret = env('SEUL_MEDIA_CLOUD_API_SECRET')
  if (!/^[a-z][a-z0-9-]{1,127}$/.test(account ?? '') || !key || !secret)
    throw new Error('live media fixture credentials missing')
  const scope = new RegExp(
    '^seul/(original|commercial)/' +
      prefix +
      '[a-f0-9]{16}(?:\\.[a-zA-Z0-9]{1,12})?$',
  )
  return { account, key, secret, prefix, scope }
}

export function scopedMediaTarget(target, settings, ...fields) {
  if (
    target.account !== 'seul-media-fixture' ||
    fields.some(
      (field) => target[field] != null && !settings.scope.test(target[field]),
    )
  )
    throw new Error('media fixture outside test scope')
  return { ...target, account: settings.account }
}

export function signLiveTest(intent, expiry, settings) {
  scopedMediaTarget(intent, settings, 'publicId')
  if (
    !Number.isSafeInteger(intent.timestamp) ||
    Math.min(expiry, intent.expiresAt) * 1000 <= Date.now()
  )
    throw new Error('media fixture expired')
  const parameters = {
    async: 'false',
    backup: 'false',
    eager_async: 'false',
    overwrite: 'false',
    public_id: intent.publicId,
    timestamp: intent.timestamp,
    type: 'authenticated',
  }
  const canonical = Object.keys(parameters)
    .sort()
    .map((key) => key + '=' + parameters[key])
    .join('&')
  return {
    mode: 'live-test',
    intentId: intent.id,
    expiresAt: intent.expiresAt,
    endpoint:
      'https://api.cloudinary.com/v1_1/' + settings.account + '/image/upload',
    apiKey: settings.key,
    parameters,
    signature: createHash('sha256')
      .update(canonical + settings.secret)
      .digest('hex'),
  }
}
