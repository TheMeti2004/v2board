import { createContext, useContext } from 'react'

export interface Account {
  email: string
  avatar_url?: string
  plan_id?: number | null
  expired_at?: number | null
  transfer_enable?: number
  banned?: number
  balance?: number
  commission_balance?: number
  discount?: number | null
}
export const AccountContext = createContext<Account | null>(null)
export function useAccount() {
  const account = useContext(AccountContext)
  if (!account) throw Error('Missing user account')
  return account
}
