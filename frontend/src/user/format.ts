export function dateText(seconds: number, separator: string) {
  const date = new Date(seconds * 1000)
  if (!Number.isFinite(date.getTime())) throw Error('Invalid date')
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map(part => String(part).padStart(2, '0')).join(separator)
}

// The original formatter switches units only above each 1024 boundary.
export function bytes(value: number) {
  value = Math.trunc(value)
  if (value < 0) return '0'
  if (value > 1024 ** 3) return (value / 1024 ** 3).toFixed(2) + ' GB'
  if (value > 1024 ** 2) return (value / 1024 ** 2).toFixed(2) + ' MB'
  if (value > 1024) return (value / 1024).toFixed(2) + ' KB'
  return value.toFixed(2) + ' B'
}
