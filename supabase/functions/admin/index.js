/* global Deno, URL, fetch, Response, AbortSignal */
import postgres from 'npm:postgres@3.4.7'
import { createHash } from 'node:crypto'
import {
  verifyAdminCredential,
  reconcileMfaRecovery,
} from '../_shared/admin-credentials.mjs'
import { sendAdminInvitation } from '../_shared/admin-invitation.mjs'
import { readAdminRequestBody } from '../_shared/admin-request.mjs'
import {
  lookupCloudinaryOriginal,
  lookupSyntheticOriginal,
} from '../_shared/media-confirmation.mjs'
import {
  publishCloudinaryCopy,
  publishSyntheticCopy,
} from '../_shared/media-publication.mjs'
import {
  deleteCloudinaryMedia,
  deleteSyntheticMedia,
} from '../_shared/media-deletion.mjs'
import {
  logLiveTestFetch,
  mediaLiveTest,
  scopedMediaTarget,
  signLiveTest,
} from '../_shared/media-live-test.mjs'
import {
  mediaFixtureRevision,
  signMediaFixture,
} from '../_shared/media-signing-fixture.mjs'

const getEnv = (key) => Deno.env.get(key)
const authUrl = `${getEnv('SUPABASE_URL')?.replace(/\/$/, '')}/auth/v1`
const issuer = getEnv('SEUL_AUTH_ISSUER')
const liveTest = mediaLiveTest(getEnv)
const allowedOrigins = new Set(
  (getEnv('SEUL_ADMIN_ORIGINS') ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
)
const mailpit = getEnv('SEUL_LOCAL_MAILPIT_URL')
const redirect = getEnv('SEUL_INVITATION_REDIRECT')
const serviceKey = getEnv('SUPABASE_SERVICE_ROLE_KEY')
const publishableKey = getEnv('SUPABASE_ANON_KEY')
const databaseUrl = getEnv('SEUL_ADMIN_DB_URL')
const sql =
  databaseUrl && new URL(databaseUrl).username === 'seul_admin_edge'
    ? postgres(databaseUrl, {
        max: 1,
        prepare: false,
        connect_timeout: 5,
        idle_timeout: 10,
        connection: { statement_timeout: 10000, lock_timeout: 5000 },
      })
    : null
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const role = new Set(['owner', 'admin', 'operator'])
const fields = {
  self: [],
  members: ['page', 'pageSize'],
  audit: ['page', 'pageSize'],
  invite: ['requestId', 'email', 'role'],
  resend: ['targetId'],
  cancel_invitation: ['targetId', 'requestId'],
  accept_invitation: ['targetId', 'requestId', 'proof'],
  change_role: ['targetId', 'requestId', 'role'],
  deactivate: ['targetId', 'requestId'],
  reactivate: ['targetId', 'requestId'],
  start_recovery: ['targetId', 'requestId'],
  complete_recovery: ['requestId'],
  authorize_media_upload: ['requestId'],
  confirm_media_upload: ['intentId'],
  publish_media: ['intentId'],
  delete_media: ['intentId'],
  media_status: ['intentId'],
  list_media: ['page', 'pageSize'],
}

function valid(body) {
  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    typeof body.action !== 'string' ||
    !Object.hasOwn(fields, body.action)
  )
    return false
  const args = fields[body.action]
  if (Object.keys(body).length !== args.length + 1) return false
  return args.every((key) => {
    if (!Object.hasOwn(body, key)) return false
    const value = body[key]
    if (key === 'page' || key === 'pageSize')
      return (
        Number.isInteger(value) &&
        value >= 1 &&
        value <= (key === 'page' ? 1000 : 50)
      )
    if (typeof value !== 'string') return false
    if (key === 'email')
      return value.length <= 254 && /^[^\s@]+@[^\s@]+$/.test(value)
    if (key === 'role') return role.has(value)
    if (key === 'proof') return /^[a-f0-9]{64}$/.test(value)
    return uuid.test(value)
  })
}

async function dispatch(c, operation, b) {
  let rows
  switch (operation) {
    case 'media_status':
      rows =
        await sql`select seul.edge_media_status(${c.subject}::uuid,${c.session}::uuid,${c.aal}::text,${c.expiresAt}::bigint,${b.intentId}::uuid) as data`
      break
    case 'list_media':
      rows =
        await sql`select seul.edge_list_media(${c.subject}::uuid,${c.session}::uuid,${c.aal}::text,${c.expiresAt}::bigint,${b.page}::integer,${b.pageSize}::integer) as data`
      break
    case 'self':
      rows =
        await sql`select seul.edge_self(${c.subject}::uuid,${c.session}::uuid,${c.aal}::text,${c.totpAt}::bigint,${c.expiresAt}::bigint) as data`
      break
    case 'members':
      rows =
        await sql`select seul.edge_members(${c.subject}::uuid,${c.session}::uuid,${c.aal}::text,${c.totpAt}::bigint,${c.expiresAt}::bigint,${b.page}::integer,${b.pageSize}::integer) as data`
      break
    case 'audit':
      rows =
        await sql`select seul.edge_audit(${c.subject}::uuid,${c.session}::uuid,${c.aal}::text,${c.totpAt}::bigint,${c.expiresAt}::bigint,${b.page}::integer,${b.pageSize}::integer) as data`
      break
    case 'invite':
      rows =
        await sql`select seul.edge_invite(${c.subject}::uuid,${c.session}::uuid,${c.aal}::text,${c.totpAt}::bigint,${c.expiresAt}::bigint,${b.requestId}::uuid,${b.requestId}::uuid,${b.email}::text,${b.role}::text) as data`
      break
    case 'resend':
      rows =
        await sql`select seul.edge_resend(${c.subject}::uuid,${c.session}::uuid,${c.aal}::text,${c.totpAt}::bigint,${c.expiresAt}::bigint,${b.targetId}::uuid,${b.targetId}::uuid) as data`
      break
    case 'cancel_invitation':
      rows =
        await sql`select seul.edge_cancel_invitation(${c.subject}::uuid,${c.session}::uuid,${c.aal}::text,${c.totpAt}::bigint,${c.expiresAt}::bigint,${b.targetId}::uuid,${b.requestId}::uuid) as data`
      break
    case 'reconcile_cancel':
      rows =
        await sql`select seul.edge_reconcile_cancel(${c.subject}::uuid,${c.session}::uuid,${c.aal}::text,${c.totpAt}::bigint,${c.expiresAt}::bigint,${b.targetId}::uuid,${b.requestId}::uuid) as data`
      break
    case 'accept_invitation':
      rows =
        await sql`select seul.edge_accept_invitation(${c.subject}::uuid,${c.session}::uuid,${c.aal}::text,${c.totpAt}::bigint,${c.expiresAt}::bigint,${b.targetId}::uuid,${b.requestId}::uuid,decode(${b.proofHash}::text,'hex')) as data`
      break
    case 'change_role':
      rows =
        await sql`select seul.edge_change_role(${c.subject}::uuid,${c.session}::uuid,${c.aal}::text,${c.totpAt}::bigint,${c.expiresAt}::bigint,${b.targetId}::uuid,${b.requestId}::uuid,${b.role}::text) as data`
      break
    case 'deactivate':
      rows =
        await sql`select seul.edge_deactivate(${c.subject}::uuid,${c.session}::uuid,${c.aal}::text,${c.totpAt}::bigint,${c.expiresAt}::bigint,${b.targetId}::uuid,${b.requestId}::uuid) as data`
      break
    case 'reactivate':
      rows =
        await sql`select seul.edge_reactivate(${c.subject}::uuid,${c.session}::uuid,${c.aal}::text,${c.totpAt}::bigint,${c.expiresAt}::bigint,${b.targetId}::uuid,${b.requestId}::uuid) as data`
      break
    case 'start_recovery':
      rows =
        await sql`select seul.edge_start_recovery(${c.subject}::uuid,${c.session}::uuid,${c.aal}::text,${c.totpAt}::bigint,${c.expiresAt}::bigint,${b.targetId}::uuid,${b.requestId}::uuid) as data`
      break
    case 'complete_recovery':
      rows =
        await sql`select seul.edge_complete_recovery(${c.subject}::uuid,${c.session}::uuid,${c.aal}::text,${c.totpAt}::bigint,${c.expiresAt}::bigint,${b.requestId}::uuid) as data`
      break
    case 'prepare_invitation':
      rows =
        await sql`select seul.edge_prepare_invitation(${c.subject}::uuid,${c.session}::uuid,${c.aal}::text,${c.totpAt}::bigint,${c.expiresAt}::bigint,${b.targetId}::uuid) as data`
      break
    case 'bind_invitation':
      rows =
        await sql`select seul.edge_bind_invitation(${c.subject}::uuid,${c.session}::uuid,${c.aal}::text,${c.totpAt}::bigint,${c.expiresAt}::bigint,${b.targetId}::uuid,${b.identityId}::uuid) as data`
      break
    case 'issue_invitation_proof':
      rows =
        await sql`select seul.edge_issue_invitation_proof(${c.subject}::uuid,${c.session}::uuid,${c.aal}::text,${c.totpAt}::bigint,${c.expiresAt}::bigint,${b.targetId}::uuid,decode(${b.proofHash}::text,'hex')) as data`
      break
    default:
      throw new Error('unsupported operation')
  }
  return rows[0].data
}

async function deliverInvitation({ recipient, link }) {
  // The local adapter only delivers synthetic recipients to Mailpit.
  const response = await fetch(`${mailpit}/api/v1/send`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      From: { Email: 'seul@example.test' },
      To: [{ Email: recipient }],
      Subject: 'Incorporación administrativa SEÚL',
      Text: link,
    }),
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) throw new Error('delivery failed')
  await response.body?.cancel()
}

async function execute(credential, body) {
  const call = (operation, args = body) => dispatch(credential, operation, args)
  if (body.action === 'cancel_invitation') {
    await call('cancel_invitation')
    await call('reconcile_cancel')
    return { accepted: true }
  }
  if (body.action === 'invite' || body.action === 'resend') {
    if (
      !mailpit ||
      !redirect ||
      !serviceKey ||
      (body.email && !/^[a-z0-9.-]+@example\.test$/i.test(body.email))
    )
      throw new Error('invitation delivery unavailable')
    await call(body.action)
    const targetId = body.targetId ?? body.requestId
    await sendAdminInvitation({
      authUrl,
      invitationRedirect: redirect,
      secretKey: serviceKey,
      prepare: async () => {
        const intent = await call('prepare_invitation', { targetId })
        if (!/^[a-z0-9.-]+@example\.test$/.test(intent.recipient))
          throw new Error('non-synthetic invite')
        return { ...intent, id: targetId }
      },
      bind: (identityId) => call('bind_invitation', { targetId, identityId }),
      issueProof: (proofHash) =>
        call('issue_invitation_proof', { targetId, proofHash }),
      deliver: deliverInvitation,
    })
    return { invitationId: targetId, delivered: true }
  }
  if (body.action === 'accept_invitation') {
    const proofHash = createHash('sha256')
      .update(`${body.targetId}:${body.proof}`)
      .digest('hex')
    return { changed: await call(body.action, { ...body, proofHash }) }
  }
  if (body.action === 'start_recovery') {
    if (!serviceKey) throw new Error('recovery unavailable')
    await reconcileMfaRecovery({
      authUrl,
      serviceKey,
      targetId: body.targetId,
      requestId: body.requestId,
      listFactors: () => call(body.action),
    })
    return { accepted: true }
  }
  const result = await call(body.action)
  if (body.action === 'complete_recovery') return { changed: result }
  return result ?? { accepted: true }
}

Deno.serve(async (request) => {
  const origin = request.headers.get('Origin')
  const headers = {
    'Cache-Control': 'no-store',
    Vary: 'Origin',
    'X-Content-Type-Options': 'nosniff',
  }
  const reply = (status, body) => Response.json(body, { status, headers })
  const error = (status, code) => reply(status, { error: { code } })
  if (origin) {
    if (!allowedOrigins.has(origin)) return error(403, 'origin_denied')
    headers['Access-Control-Allow-Origin'] = origin
  }
  if (request.method === 'OPTIONS')
    return new Response(null, {
      status: 204,
      headers: {
        ...headers,
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers':
          'authorization, apikey, content-type, x-client-info',
      },
    })
  if (request.method !== 'POST') {
    headers.Allow = 'POST, OPTIONS'
    return error(405, 'method_not_allowed')
  }
  if (
    request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !==
    'application/json'
  )
    return error(415, 'unsupported_media_type')
  const token = /^Bearer ([A-Za-z0-9_.-]{1,16384})$/i.exec(
    request.headers.get('Authorization') ?? '',
  )?.[1]
  if (!token) return error(401, 'invalid_credential')
  if (!sql || !issuer || !publishableKey) return error(503, 'unavailable')
  let payload
  try {
    payload = await readAdminRequestBody(request)
  } catch {
    return error(400, 'invalid_arguments')
  }
  if (payload.status === 408) return error(408, 'request_timeout')
  if (payload.status === 413) return error(413, 'payload_too_large')
  const { body } = payload
  if (!valid(body)) return error(400, 'invalid_arguments')
  let credential
  try {
    credential = await verifyAdminCredential(token, {
      authUrl,
      issuer,
      publishableKey,
    })
  } catch {
    return error(401, 'invalid_credential')
  }
  for (const key of ['targetId', 'requestId', 'intentId'])
    if (body[key]) body[key] = body[key].toLowerCase()
  try {
    if (body.action === 'delete_media') {
      if (!mediaFixtureRevision(getEnv('SEUL_MEDIA_SIGNING_FIXTURE'), issuer))
        return error(503, 'media_deletion_unavailable')
      const { subject, session, aal, totpAt, expiresAt } = credential
      const { intentId } = body
      const [{ data: target }] =
        await sql`select seul.edge_prepare_media_deletion(${subject}::uuid,${session}::uuid,${aal}::text,${totpAt}::bigint,${expiresAt}::bigint,${intentId}::uuid) as data`
      if (target.state === 'deleted')
        return reply(200, { intentId, state: 'deleted' })
      const partial =
        liveTest &&
        request.headers.get('x-seul-test-fault') === 'commercial-delete-503'
      const simulatedDelete = (url, options) =>
        partial &&
        options.method === 'DELETE' &&
        new URL(url).searchParams.get('asset_ids[]') ===
          target.commercialAssetId
          ? new Response(null, { status: 503 })
          : logLiveTestFetch(url, options)
      const { originalAbsent, commercialAbsent } = liveTest
        ? await deleteCloudinaryMedia(
            scopedMediaTarget(
              target,
              liveTest,
              'originalPublicId',
              'commercialPublicId',
            ),
            liveTest,
            simulatedDelete,
          )
        : deleteSyntheticMedia(target)
      const [{ data: state }] =
        await sql`select seul.edge_finish_media_deletion(${intentId}::uuid,${target.token}::uuid,${originalAbsent}::boolean,${commercialAbsent}::boolean) as data`
      return reply(state === 'deleted' ? 200 : 202, { intentId, state })
    }
    if (body.action === 'publish_media') {
      if (!mediaFixtureRevision(getEnv('SEUL_MEDIA_SIGNING_FIXTURE'), issuer))
        return error(503, 'media_publication_unavailable')
      const { subject, session, aal, expiresAt } = credential
      const { intentId } = body
      const [{ data: target }] =
        await sql`select seul.edge_prepare_media_publication(${subject}::uuid,${session}::uuid,${aal}::text,${expiresAt}::bigint,${intentId}::uuid) as data`
      if (target.state === 'published')
        return reply(200, { intentId, state: target.state })
      const result = liveTest
        ? await publishCloudinaryCopy(
            scopedMediaTarget(target, liveTest, 'originalPublicId', 'publicId'),
            liveTest,
            logLiveTestFetch,
          )
        : publishSyntheticCopy(target)
      if (result.state !== 'observed')
        return error(502, 'media_provider_inconsistent')
      if (
        liveTest &&
        request.headers.get('x-seul-test-fault') === 'lost-publication-result'
      )
        return error(503, 'media_test_response_lost')
      if (liveTest) result.evidence.account = target.account
      const {
        account,
        publicId,
        assetId,
        version,
        resourceType,
        deliveryType,
        format,
        bytes,
        width,
        height,
        source,
      } = result.evidence
      const [{ data: state }] =
        await sql`select seul.edge_finish_media_publication(${subject}::uuid,${session}::uuid,${aal}::text,${expiresAt}::bigint,${intentId}::uuid,${target.token}::uuid,${account}::text,${publicId}::text,${assetId}::text,${version}::bigint,${resourceType}::text,${deliveryType}::text,${format}::text,${bytes}::bigint,${width}::integer,${height}::integer,${source}::text) as data`
      return reply(200, { intentId, state })
    }
    if (body.action === 'confirm_media_upload') {
      const { subject, session, aal, expiresAt } = credential
      const { intentId } = body
      const [{ data: destination }] =
        await sql`select seul.edge_prepare_media_confirmation(${subject}::uuid,${session}::uuid,${aal}::text,${expiresAt}::bigint,${intentId}::uuid) as data`
      if (destination.state === 'rejected') return error(422, 'media_invalid')
      const observed = liveTest
        ? await lookupCloudinaryOriginal(
            scopedMediaTarget(destination, liveTest, 'publicId'),
            liveTest,
            logLiveTestFetch,
          )
        : destination.account === 'seul-media-fixture'
          ? mediaFixtureRevision(getEnv('SEUL_MEDIA_SIGNING_FIXTURE'), issuer)
            ? lookupSyntheticOriginal(
                destination,
                getEnv('SEUL_MEDIA_CONFIRMATION_FIXTURE') ?? 'valid',
              )
            : { state: 'unavailable' }
          : await lookupCloudinaryOriginal(destination, {
              account: getEnv('SEUL_MEDIA_CLOUD_NAME'),
              key: getEnv('SEUL_MEDIA_CLOUD_API_KEY'),
              secret: getEnv('SEUL_MEDIA_CLOUD_API_SECRET'),
            })
      if (observed.state === 'not_found') return error(404, 'media_not_found')
      if (observed.state === 'unavailable')
        return error(503, 'media_provider_unavailable')
      if (observed.state !== 'observed')
        return error(502, 'media_provider_inconsistent')
      if (liveTest) observed.evidence.account = destination.account
      const {
        account,
        publicId,
        assetId,
        version,
        resourceType,
        deliveryType,
        format,
        bytes,
        width,
        height,
      } = observed.evidence
      const [{ data: state }] =
        await sql`select seul.edge_finish_media_confirmation(${subject}::uuid,${session}::uuid,${aal}::text,${expiresAt}::bigint,${intentId}::uuid,${account}::text,${publicId}::text,${assetId}::text,${version}::bigint,${resourceType}::text,${deliveryType}::text,${format}::text,${bytes}::bigint,${width}::bigint,${height}::bigint) as data`
      return state === 'verified'
        ? reply(200, { intentId, state })
        : error(422, 'media_invalid')
    }
    if (body.action === 'authorize_media_upload') {
      const revision = mediaFixtureRevision(
        getEnv('SEUL_MEDIA_SIGNING_FIXTURE'),
        issuer,
      )
      if (!revision) return error(503, 'unavailable')
      const [{ data }] =
        await sql`select seul.edge_issue_media_fixture(${credential.subject}::uuid,${credential.session}::uuid,${credential.aal}::text,${credential.expiresAt}::bigint,${body.requestId}::uuid,${revision}::text) as data`
      return reply(
        200,
        liveTest
          ? signLiveTest(data, credential.expiresAt, liveTest)
          : signMediaFixture(data, credential.expiresAt),
      )
    }
    return reply(200, await execute(credential, body))
  } catch (cause) {
    const code = cause?.code
    if (code === 'P0410') return error(410, 'media_intent_expired')
    if (code === 'P0502') return error(502, 'media_provider_inconsistent')
    if (code === 'P0429') return error(429, 'media_quota_exceeded')
    if (code === '42501') return error(403, 'forbidden')
    if (code === 'P0002') return error(404, 'not_found')
    if (code === '22023' || code === '23514')
      return error(400, 'invalid_arguments')
    if (['23505', '55000', '40001', '40P01'].includes(code))
      return error(409, 'conflict')
    return error(503, 'unavailable')
  }
})
