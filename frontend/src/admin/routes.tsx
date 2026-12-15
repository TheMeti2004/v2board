import { Groups } from './pages/Groups'
import { Users } from './pages/Users'
import { Orders } from './pages/Orders'
import { Dashboard } from './pages/Dashboard'
import { Notices } from './pages/Notices'
import { Knowledge } from './pages/Knowledge'
import { Tickets } from './pages/Tickets'
import { TicketThread } from './pages/TicketThread'

export function pageFor(path: string) {
    const thread = /^\/ticket\/(\d+)$/.exec(path)
    if (thread) return <TicketThread id={Number(thread[1])} />
    switch (path) {
        case '/server/group': return <Groups />
        case '/user': return <Users />
        case '/order': return <Orders />
        case '/dashboard': return <Dashboard />
        case '/notice': return <Notices />
        case '/knowledge': return <Knowledge />
        case '/ticket': return <Tickets />
        default: throw new Error('Unsupported preview route')
    }
}
