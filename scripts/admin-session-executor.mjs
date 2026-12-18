import { cancelAdminInvitation } from './admin-auth-invitation.mjs'

import {
  verifyAdminCredential,
  reconcileMfaRecovery,
} from '../supabase/functions/_shared/admin-credentials.mjs'

const authUrl = 'http://127.0.0.1:54321/auth/v1'
export function verifyLocalAdminCredential(accessToken, publishableKey) {
  return verifyAdminCredential(accessToken, {
    publishableKey,
    issuer: authUrl,
    authUrl,
  })
}

export function reconcileLocalMfaRecovery(options) {
  return reconcileMfaRecovery({ ...options, authUrl })
}

// Each store method commits a private SQL call. Cancellation commits the
// revocation first, then retries cleanup separately even on an idempotent retry.
export function createLocalAdminExecutor({ publishableKey, store }) {
  return async (accessToken, operation, input) => {
    const credential = await verifyLocalAdminCredential(
      accessToken,
      publishableKey,
    )
    if (operation === 'cancel_invitation')
      return cancelAdminInvitation({
        cancel: () => store.dispatch(credential, operation, input),
        finish: () => store.finishCancellation(input.targetId),
      })
    return store.dispatch(credential, operation, input)
  }
}
