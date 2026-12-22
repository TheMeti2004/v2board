// WebKit does not always focus a clicked button. Give the native dialog
// the same return target for pointer and keyboard activation.
export function dialogTrigger(open: () => void) {
  return (event: { currentTarget: HTMLButtonElement }) => {
    event.currentTarget.focus({ preventScroll: true })
    open()
  }
}

// The native dialog makes the page inert. Keep Tab inside its visible controls
// at both ends, including when a child dialog is open in a drawer.
function wrapTab(event: KeyboardEvent) {
  if (event.key !== 'Tab' || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
  const dialog = event.currentTarget as HTMLDialogElement
  if (!(event.target instanceof Element) || event.target.closest('dialog') !== dialog) return
  const controls = Array.from(dialog.querySelectorAll<HTMLElement>(
    'button, a[href], input, select, textarea, [tabindex], [contenteditable=true]',
  )).filter(el => el.tabIndex >= 0 && !el.matches(':disabled') && !el.closest('[inert]') &&
    el.getClientRects().length && getComputedStyle(el).visibility === 'visible')
  const first = controls[0]
  const last = controls.at(-1)
  if (event.target === dialog || event.target === (event.shiftKey ? first : last)) {
    event.preventDefault()
    const next = event.shiftKey ? last : first
    next?.focus()
  }
}

// React detaches the ref before removing the node. Closing it here lets
// the browser restore the opener while the dialog is still connected.
export function showModal(dialog: HTMLDialogElement | null) {
  if (!dialog) return
  dialog.showModal()
  dialog.querySelector<HTMLElement>('[data-initial-focus]')?.focus()
  dialog.addEventListener('keydown', wrapTab)
  return () => {
    dialog.removeEventListener('keydown', wrapTab)
    dialog.close()
  }
}
