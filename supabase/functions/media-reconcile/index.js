/* global Deno, URL, Response, performance, console */
import postgres from 'npm:postgres@3.4.7'
import { createHash, timingSafeEqual } from 'node:crypto'
import {
  reconcileMediaBatch,
  syntheticMediaInventory,
  cloudinaryMediaInventory,
} from '../_shared/media-reconciliation.mjs'
import { logLiveTestFetch, mediaLiveTest } from '../_shared/media-live-test.mjs'

const env = (key) => Deno.env.get(key)
const liveTest = mediaLiveTest(env)
const digest = (data) => createHash('sha256').update(data).digest()
const signingFixture =
  env('SEUL_MEDIA_RECONCILE_FIXTURE') === '1' &&
  env('SEUL_AUTH_ISSUER') === 'http://127.0.0.1:54321/auth/v1'
const dsn = env('SEUL_MEDIA_WORKER_DB_URL')
const secret = env('SEUL_MEDIA_WORKER_KEY')
const sql =
  signingFixture && dsn && new URL(dsn).username === 'seul_media_worker'
    ? postgres(dsn, {
        max: 1,
        prepare: false,
        connect_timeout: 5,
        idle_timeout: 5,
        connection: { statement_timeout: 5000 },
      })
    : null

Deno.serve(async (request) => {
  if (request.method !== 'POST') return new Response(null, { status: 405 })
  const issued = request.headers.get('x-seul-dispatch-at') ?? ''
  const provided = request.headers.get('authorization') ?? ''
  const age = Math.floor(Date.now() / 1000) - Number(issued)
  if (
    !sql ||
    !secret ||
    secret.length < 32 ||
    !/^\d{10}$/.test(issued) ||
    age < -5 ||
    age > 120 ||
    provided.length > 512 ||
    !timingSafeEqual(digest(provided), digest('Bearer ' + secret))
  ) {
    return new Response(null, { status: 403 })
  }
  try {
    // Include the SQL round trip in the budget, leaving time for an in-flight
    // provider request before the 90-second database lease can expire.
    const started = performance.now()
    const [{ jobs }] = await sql`select seul.media_worker_claim() as jobs`
    if (jobs.length === 0) return Response.json({ acknowledged: 0 })
    const begin = Date.now()
    const readExpected = async () => {
      let cursor = null
      const expected = []
      for (let i = 0; i < 100; i++) {
        const [{ rows }] =
          await sql`select seul.media_worker_expected(${jobs[0].token}::uuid,${cursor}::uuid) as rows`
        expected.push(...rows)
        if (rows.length < 100) return expected
        cursor = rows.at(-1).id
      }
      throw new Error('expected_page_limit')
    }
    const fixture = JSON.parse(env('SEUL_MEDIA_INVENTORY_FIXTURE') ?? '[]')
    const outcomes = await reconcileMediaBatch(
      jobs,
      readExpected,
      liveTest
        ? cloudinaryMediaInventory(liveTest, logLiveTestFetch)
        : syntheticMediaInventory(fixture),
      liveTest && env('SEUL_MEDIA_LIVE_TEST_ACCELERATED') === '1'
        ? begin + 48 * 60 * 60 * 1000
        : begin,
      () => performance.now() - started < 60000,
    )
    let acknowledged = 0
    for (const job of jobs) {
      const [{ done }] =
        await sql`select seul.media_worker_finish(${job.id}::uuid,${job.token}::uuid,${outcomes.get(job.id)}::text) as done`
      if (done) acknowledged++
    }
    return Response.json({ acknowledged })
  } catch {
    console.error('media_reconciliation_failed')
    return new Response(null, { status: 503 })
  }
})
