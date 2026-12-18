import react from '@vitejs/plugin-react'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'
import { parseDataConfig } from './src/app/config/dataConfig'

export default defineConfig(({ mode }) => {
  const config = parseDataConfig(loadEnv(mode, '.', 'VITE_'))
  return {
    plugins: [react()],
    envPrefix: [],
    define: {
      'import.meta.env.VITE_TURNSTILE_SITE_KEY':
        config.mode === 'supabase' && config.turnstileSiteKey
          ? JSON.stringify(config.turnstileSiteKey)
          : 'undefined',
      'import.meta.env.VITE_DATA_MODE': JSON.stringify(config.mode),
      'import.meta.env.VITE_SUPABASE_URL':
        config.mode === 'supabase' ? JSON.stringify(config.url) : 'undefined',
      'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY':
        config.mode === 'supabase'
          ? JSON.stringify(config.publishableKey)
          : 'undefined',
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      include: ['src/**/*.test.{ts,tsx}'],
    },
  }
})
