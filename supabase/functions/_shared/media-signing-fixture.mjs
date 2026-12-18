import { createHash } from 'node:crypto'

export function mediaFixtureRevision(mode, issuer) {
  if (issuer !== 'http://127.0.0.1:54321/auth/v1') return null
  return mode === 'v1' || mode === 'v2' ? mode : null
}

export function signMediaFixture(intent, credentialExpiry, now = Date.now()) {
  if (
    intent.account !== 'seul-media-fixture' ||
    intent.protocol !== 1 ||
    intent.algorithm !== 'sha256' ||
    !['fixture-v1', 'fixture-v2'].includes(intent.keyRef) ||
    intent.preset !== intent.keyRef.replace('fixture-', 'fixture-preset-') ||
    !/^seul\/original\/[a-f0-9]{32}$/.test(intent.publicId) ||
    !Number.isSafeInteger(intent.timestamp) ||
    !Number.isSafeInteger(intent.expiresAt) ||
    !Number.isSafeInteger(credentialExpiry) ||
    Math.min(intent.expiresAt, credentialExpiry) * 1000 <= now
  )
    throw new Error('synthetic media intent unavailable')

  const parameters = {
    async: 'false',
    backup: 'false',
    eager_async: 'false',
    overwrite: 'false',
    public_id: intent.publicId,
    timestamp: intent.timestamp,
    type: 'authenticated',
    upload_preset: intent.preset,
  }
  const canonical = Object.keys(parameters)
    .sort()
    .map((key) => `${key}=${parameters[key]}`)
    .join('&')
  // Public test vector material. This cannot sign for a Cloudinary account.
  const signature = createHash('sha256')
    .update(canonical + 'seul-local-test-' + intent.keyRef)
    .digest('hex')
  return {
    mode: 'synthetic',
    intentId: intent.id,
    expiresAt: intent.expiresAt,
    endpoint: 'https://media-upload.invalid/image/upload',
    apiKey: intent.keyRef,
    parameters,
    signature,
  }
}
