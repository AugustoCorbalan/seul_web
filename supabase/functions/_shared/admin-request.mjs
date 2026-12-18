export async function readAdminRequestBody(
  request,
  deadline = AbortSignal.timeout(5000),
) {
  if (deadline.aborted) return { status: 408 }
  const reader = request.body?.getReader()
  if (!reader) throw new Error('empty')
  const cancel = () => void reader.cancel().catch(() => {})
  deadline.addEventListener('abort', cancel, { once: true })
  const buffer = new Uint8Array(4096)
  let length = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (deadline.aborted) return { status: 408 }
      if (done) break
      if (length + value.length > buffer.length) {
        cancel()
        return { status: 413 }
      }
      buffer.set(value, length)
      length += value.length
    }
    return {
      body: JSON.parse(
        new TextDecoder('utf-8', { fatal: true }).decode(
          buffer.subarray(0, length),
        ),
      ),
    }
  } finally {
    deadline.removeEventListener('abort', cancel)
    reader.releaseLock()
  }
}
