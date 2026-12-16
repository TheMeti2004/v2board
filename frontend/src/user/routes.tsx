import { Dashboard } from './pages/Dashboard'
import { Profile } from './pages/Profile'
import { Nodes } from './pages/Nodes'
import { Traffic } from './pages/Traffic'
import { Plans } from './pages/Plans'
import { PlanDetail } from './pages/PlanDetail'
import { Orders } from './pages/Orders'
import { OrderDetail } from './pages/OrderDetail'
import { Invite } from './pages/Invite'
import { Knowledge } from './pages/Knowledge'
import { Tickets } from './pages/Tickets'
import { TicketThread } from './pages/TicketThread'

export function customerPage(path:string) {
  const [,section,id] = path.split('/')
  switch ('/' + section) {
    case '/dashboard': return <Dashboard />
    case '/profile': return <Profile />
    case '/node': return <Nodes />
    case '/traffic': return <Traffic />
    case '/plan': return id ? <PlanDetail planId={Number(id)} /> : <Plans />
    case '/order': return id ? <OrderDetail tradeNo={id} /> : <Orders />
    case '/invite': return <Invite />
    case '/knowledge': return <Knowledge />
    case '/ticket': return id ? <TicketThread ticketId={Number(id)} /> : <Tickets />
    default: throw Error('Unknown preview page')
  }
}
