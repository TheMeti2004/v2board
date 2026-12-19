import { clock } from '../../../shared/time'
import { dateText } from '../../format'

export function orderTime(seconds: number, detailed = true) {
  const formatted = clock.format(seconds, detailed ? 'full' : 'minute')
  if (formatted) return formatted
  const date = new Date(seconds * 1000)
  const time = [date.getHours(), date.getMinutes()]
  if (detailed) time.push(date.getSeconds())
  return dateText(seconds, detailed ? '-' : '/') + ' ' + time.map(part => String(part).padStart(2, '0')).join(':')
}
