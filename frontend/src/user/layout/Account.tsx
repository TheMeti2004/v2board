import { createContext, useContext } from 'react'

export interface Account { email:string; avatar_url?:string }
export const AccountContext = createContext<Account | null>(null)
export function useAccount() {
  const account = useContext(AccountContext)
  if (!account) throw Error('Missing user account')
  return account
}
