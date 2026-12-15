import type { ReactNode } from 'react'
import { Language } from './Language'

export function AuthBox({ children, links }: { children:ReactNode; links:ReactNode }) {
  const { background_url, title, logo, description } = window.settings
  return <div id="page-container">
    <main id="main-container">
      <div className="v2board-background" style={background_url ? {backgroundImage:'url(' + JSON.stringify(background_url) + ')'} : undefined} />
      <div className="no-gutters v2board-auth-box">
        <div className="user-auth">
          <div className="mx-2 mx-sm-0">
            <div className="block block-rounded block-transparent block-fx-pop w-100 mb-0 overflow-hidden bg-image">
              <div className="row no-gutters">
                <div className="col-md-12 order-md-1 bg-white">
                  <div className="block-content block-content-full px-lg-4 py-md-4 py-lg-4">
                    <div className="mb-3 text-center">
                      <div className="font-size-h1">{logo ? <img className="v2board-logo mb-3" alt={title} src={logo} /> :
                        <span className="text-dark">{title || 'V2Board'}</span>}</div>
                      {description && <p className="font-size-sm text-muted mb-3">{description}</p>}
                    </div>
                    {children}
                  </div>
                </div>
              </div>
              <div className="text-left bg-gray-lighter p-3 px-4 user-auth-links">
                <span>{links}</span><Language auth />
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  </div>
}
