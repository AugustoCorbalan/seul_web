import { createClient } from '@supabase/supabase-js'
import type { DataConfig } from '../../app/config/dataConfig'
import type { Database } from './database.types'

export function createPublicClient(
  config: Extract<DataConfig, { mode: 'supabase' }>,
) {
  return createClient<Database, 'api'>(config.url, config.publishableKey, {
    db: { schema: 'api' },
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  })
}
