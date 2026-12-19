import * as React from 'react'
import '../../shared/time'
import '../../../../public/assets/admin/time-field.js'

export const TimeField = window.createTimeField(React)

export function focusInvalidField(form: HTMLFormElement | null, name: string | undefined) {
    const input = form?.querySelector<HTMLElement>('[name="' + name + '"]')
    const offset = input?.closest('.panel-time-field')?.querySelector<HTMLElement>('select[aria-invalid=true]')
    const target = offset ?? input
    target?.focus()
}
