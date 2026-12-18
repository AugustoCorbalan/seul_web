import { createContext, useContext } from 'react'
import type { createAdminSessionStore } from './adminSessionStore'

export type AdminStore = ReturnType<typeof createAdminSessionStore>
export const AdminAuth = createContext<{
  store: AdminStore
  state: ReturnType<AdminStore['snapshot']>
} | null>(null)
export const useAdminAuth = () => useContext(AdminAuth)
