// Keep search terms out of shared URLs. Only this live tab and session can restore a view.
const selections = new Map<string, { path: string, value: string }>()
let owner: string | null = null

export function clearSelections() {
    selections.clear()
    owner = null
}

function syncOwner() {
    const current = localStorage.getItem('authorization')
    if (owner !== current) clearSelections()
    owner = current
}

export function remember(path: string, value: string) {
    syncOwner()
    for (const [id, previous] of selections) {
        if (previous.path === path && previous.value === value) return id
    }
    const key = crypto.randomUUID()
    if (selections.size >= 100) selections.delete(selections.keys().next().value!)
    selections.set(key, { path, value })
    return key
}

export function recall(path: string, key: string | null) {
    syncOwner()
    const result = key ? selections.get(key) : undefined
    return owner && result?.path === path ? result.value : undefined
}
