import { useEffect, useRef, useState } from 'react'
import { AdminOperationError } from '../../services/supabase/adminOperations'

export function useAdminForm() {
  const busy = useRef(false)
  const alive = useRef(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  async function run(operation: () => Promise<void>, failure: string) {
    if (busy.current) return
    busy.current = true
    setPending(true)
    setError('')
    try {
      await operation()
    } catch (cause) {
      if (
        alive.current &&
        !(cause instanceof DOMException && cause.name === 'AbortError')
      ) {
        setError(cause instanceof AdminOperationError ? cause.message : failure)
      }
    } finally {
      busy.current = false
      if (alive.current) setPending(false)
    }
  }
  return { pending, error, run, alive }
}
