import { Dashboard } from './pages/Dashboard'
import { Profile } from './pages/Profile'
import { Nodes } from './pages/Nodes'
import { Traffic } from './pages/Traffic'

export function customerPage(path:string) {
  switch (path) {
    case '/dashboard': return <Dashboard />
    case '/profile': return <Profile />
    case '/node': return <Nodes />
    case '/traffic': return <Traffic />
    default: throw Error('Unknown preview page')
  }
}
