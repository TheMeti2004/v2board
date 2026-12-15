import { adminGet } from '../../api'

export const types = {
    v2node: 'V2node', shadowsocks: 'Shadowsocks', vmess: 'VMess', trojan: 'Trojan',
    hysteria: 'Hysteria', tuic: 'Tuic', vless: 'VLess', anytls: 'AnyTLS',
}
export type NodeType = keyof typeof types
export type Values = Record<string, unknown>
export type Choices = Map<string, string>

const tls = ['tls', 'tls_settings', 'network', 'network_settings', 'flow', 'encryption', 'encryption_settings']
const tuic = ['disable_sni', 'udp_relay_mode', 'zero_rtt_handshake', 'congestion_control']
const bandwidth = ['up_mbps', 'down_mbps', 'obfs', 'obfs_password']
const certificate = ['server_name', 'insecure']
const fields = {
    v2node: [...tls, ...tuic, ...bandwidth, 'listen_ip', 'protocol', 'trusted_x_forwarded_for', 'cipher', 'padding_scheme'],
    shadowsocks: ['cipher', 'obfs', 'obfs_settings'],
    vmess: ['tls', 'network', 'networkSettings', 'tlsSettings', 'dnsSettings', 'ruleSettings'],
    trojan: ['network', 'network_settings', 'allow_insecure', 'server_name'],
    hysteria: [...certificate, 'version', ...bandwidth],
    tuic: [...certificate, ...tuic],
    vless: tls,
    anytls: [...certificate, 'padding_scheme'],
}

// The read model includes status and installation data. Only save validated server fields.
const common = ['name', 'rate', 'host', 'port', 'server_port', 'parent_id', 'tags', 'group_id', 'route_id']
export function initialValues(type: NodeType, row?: NodeRow) {
    const defaults: Record<NodeType, Values> = {
        v2node: { tls: 0, network: 'tcp', disable_sni: 0, zero_rtt_handshake: 0 },
        shadowsocks: { cipher: 'chacha20-ietf-poly1305' },
        vmess: { tls: 0 },
        trojan: { allow_insecure: 0 },
        hysteria: { version: 1, insecure: 0 },
        tuic: { insecure: 0, disable_sni: 0, udp_relay_mode: 'native', zero_rtt_handshake: 0, congestion_control: 'cubic' },
        vless: { tls: 0 },
        anytls: { insecure: 0 },
    }
    const result: Values = { rate: 1, ...defaults[type] }
    if (row) {
        result.id = row.id
        for (const key of [...common, ...fields[type]]) {
            if (Object.hasOwn(row.values, key)) result[key] = row.values[key]
        }
    }
    return result
}

export function payload(draft: Values) {
    const values = { ...draft }
    // The V2node column is NOT NULL and has its own default for new records.
    if (values.listen_ip === '') delete values.listen_ip
    for (const name of Object.keys(values)) {
        if (values[name] === '') values[name] = null
    }
    if (values.padding_scheme != null && typeof values.padding_scheme !== 'string') {
        values.padding_scheme = JSON.stringify(values.padding_scheme)
    }
    return values
}

function id(value: unknown) {
    if (!/^\d+$/.test(String(value)) || !Number.isSafeInteger(Number(value)) || Number(value) < 1) {
        throw new TypeError('Invalid ID')
    }
    return String(value)
}

function readChoices(rows: Values[], field: 'name' | 'remarks') {
    const result: Choices = new Map()
    for (const row of rows) {
        const label = row[field]
        const key = id(row.id)
        if (result.has(key) || typeof label !== 'string') throw new TypeError('Invalid node reference')
        result.set(key, label)
    }
    return result
}

export async function loadGroups(signal: AbortSignal) {
    return readChoices(await adminGet<Values[]>('server/group/fetch', {}, signal), 'name')
}

function readNode(values: Values) {
    const { name, host, port, rate, show, group_id, available_status, online, parent_id } = values
    if (typeof values.type !== 'string' || !Object.hasOwn(types, values.type) ||
        typeof name !== 'string' || typeof host !== 'string' || !Array.isArray(group_id) ||
        !['number', 'string'].includes(typeof port) || !Number.isFinite(Number(rate)) ||
        ![0, 1, '0', '1', false, true].some(value => show === value)) throw new TypeError('Invalid node')
    const type = values.type as NodeType
    const nodeId = Number(id(values.id))
    const parent = Number(parent_id) ? id(parent_id) : ''
    return {
        type, id: nodeId, key: type + '-' + nodeId, name, host, port: String(port), parent,
        rate: String(rate), visible: !!Number(show), status: Number(available_status) || 0,
        online: Number(online) || 0, groups: group_id.map(id), values,
    }
}

export async function loadNodes(signal: AbortSignal) {
    const [nodes, groups, routes] = await Promise.all([
        adminGet<Values[]>('server/manage/getNodes', {}, signal),
        loadGroups(signal),
        adminGet<Values[]>('server/route/fetch', {}, signal),
    ])
    const rows = nodes.map(readNode)
    if (new Set(rows.map(row => row.key)).size !== rows.length) throw new TypeError('Duplicate node')
    return { rows, groups, routes: readChoices(routes, 'remarks') }
}
export type NodeData = Awaited<ReturnType<typeof loadNodes>>
export type NodeRow = ReturnType<typeof readNode>

export function sortPayload(rows: NodeRow[]) {
    const order: Record<string, Record<number, number>> = {}
    rows.forEach((row, index) => {
        const group = order[row.type] ??= {}
        group[row.id] = index
    })
    return order
}

export type Reconcile = (latest: NodeRow[]) => 'applied' | 'unchanged' | 'conflict'

// Laravel may return decimal strings, generated defaults and decoded padding JSON.
function matches(actual: unknown, submitted: unknown): boolean {
    if (submitted == null) return actual == null || actual === ''
    if (Array.isArray(submitted)) return Array.isArray(actual) && actual.length === submitted.length &&
        submitted.every((item, index) => matches(actual[index], item))
    if (typeof submitted === 'object') return !!actual && typeof actual === 'object' &&
        Object.entries(submitted).every(([key, value]) => matches((actual as Values)[key], value))
    return actual != null && typeof actual !== 'object' && String(actual) === String(submitted)
}

export function checkSave(type: NodeType, before: NodeRow[], submitted: object, original?: NodeRow): Reconcile {
    const oldKeys = new Set(before.map(row => row.key))
    return latest => {
        const candidates = latest.filter(row => row.type === type &&
            (original ? row.id === original.id : !oldKeys.has(row.key)))
        if (candidates.length === 1 && matches(payload(initialValues(type, candidates[0])), submitted)) return 'applied'
        if (!original) return candidates.length ? 'conflict' : 'unchanged'
        const current = candidates[0]
        if (current && matches(initialValues(type, current), initialValues(type, original))) return 'unchanged'
        return 'conflict'
    }
}

export function checkOrder(before: NodeRow[], requested: NodeRow[]): Reconcile {
    return latest => {
        const sameOrder = (rows: NodeRow[]) => rows.length === latest.length &&
            rows.every((row, i) => row.key === latest[i]?.key)
        return sameOrder(requested) ? 'applied' : sameOrder(before) ? 'unchanged' : 'conflict'
    }
}
