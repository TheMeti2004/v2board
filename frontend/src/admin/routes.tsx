import { Groups } from './pages/Groups'
import { Users } from './pages/Users'
import { Orders } from './pages/Orders'
import { Dashboard } from './pages/Dashboard'
import { Notices } from './pages/Notices'
import { Knowledge } from './pages/Knowledge'
import { Tickets } from './pages/Tickets'
import { TicketThread } from './pages/TicketThread'
import { Coupons } from './pages/Coupons'
import { GiftCards } from './pages/GiftCards'
import { SystemSettings } from './pages/SystemSettings'
import { ThemeSettings } from './pages/ThemeSettings'
import { Payments } from './pages/Payments'
import { Queue } from './pages/Queue'
import { ServerRoutes } from './pages/ServerRoutes'
import { Nodes } from './pages/Nodes'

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
        case '/coupon': return <Coupons />
        case '/giftcard': return <GiftCards />
        case '/config/system': return <SystemSettings />
        case '/config/theme': return <ThemeSettings />
        case '/config/payment': return <Payments />
        case '/queue': return <Queue />
        case '/server/route': return <ServerRoutes />
        case '/server/manage': return <Nodes />
        default: throw new Error('Unsupported preview route')
    }
}
