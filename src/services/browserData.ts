import { parseDataConfig } from '../app/config/dataConfig'
import { createDataServices } from './dataServices'

export const dataConfig = parseDataConfig({
  VITE_TURNSTILE_SITE_KEY: import.meta.env.VITE_TURNSTILE_SITE_KEY,
  VITE_DATA_MODE: import.meta.env.VITE_DATA_MODE,
  VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL,
  VITE_SUPABASE_PUBLISHABLE_KEY: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
})

export const browserData = createDataServices(dataConfig)
