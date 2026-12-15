import { createRoot } from 'react-dom/client'
import type { ReactNode } from 'react'

// Build the separate customer entry now. Its Blade template still loads only the original app.
export function mount(container: HTMLElement, app: ReactNode) {
  const root = createRoot(container)
  root.render(app)
  return () => root.unmount()
}
