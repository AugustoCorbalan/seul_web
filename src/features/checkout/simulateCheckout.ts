import type { CheckoutRequest } from './checkoutRequest'

export async function simulateCheckout(
  request: CheckoutRequest,
): Promise<{ simulated: true }> {
  // The stub only checks the local operation envelope. The server will validate the real request.
  if (!request.items.length || !request.idempotencyKey)
    throw new Error('Invalid simulation request')
  await new Promise<void>((resolve) => window.setTimeout(resolve, 400))
  return { simulated: true }
}
