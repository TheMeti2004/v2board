import { useLayoutEffect, useRef } from 'react'
import { previewLabels } from '../../locales/preview'
import type { Plan } from './planApi'

export interface MenuTarget {
    kind: 'sort' | 'actions'
    plan: Plan
    index: number
    anchor: HTMLButtonElement
    x?: number
    y?: number
}

interface Props {
    target: MenuTarget
    last: number
    onMove: (to: number) => void
    onEdit: () => void
    onDelete: () => void
    onClose: () => void
}

export function RowMenu({ target, last, onMove, onEdit, onDelete, onClose }: Props) {
    const { anchor, index, kind, plan } = target
    const { t, rtl } = window.adminI18n
    const labels = previewLabels()
    const menu = useRef<HTMLDivElement>(null)

    useLayoutEffect(() => {
        const node = menu.current!
        const rect = anchor.getBoundingClientRect()
        const context = target.x || target.y
        const x = context ? target.x! : rect.left
        const y = context ? target.y! : rect.bottom
        const left = context && rtl ? x - node.offsetWidth : x
        const above = (context ? y : rect.top) - node.offsetHeight
        node.style.left = Math.max(0, Math.min(left, window.innerWidth - node.offsetWidth)) + 'px'
        node.style.top = Math.max(0, y + node.offsetHeight > window.innerHeight ? above : y) + 'px'
        node.querySelector<HTMLButtonElement>('button:enabled')?.focus({ preventScroll: true })

        function outside(event: Event) {
            const element = event.target as Node
            if (!node.contains(element) && !anchor.contains(element)) onClose()
        }
        document.addEventListener('pointerdown', outside)
        document.addEventListener('focusin', outside)
        window.addEventListener('resize', onClose)
        window.addEventListener('scroll', onClose, true)
        return () => {
            document.removeEventListener('pointerdown', outside)
            document.removeEventListener('focusin', outside)
            window.removeEventListener('resize', onClose)
            window.removeEventListener('scroll', onClose, true)
        }
    }, [anchor, target, rtl, onClose])

    function choose(action?: () => void) {
        anchor.focus({ preventScroll: true })
        onClose()
        action?.()
    }

    return (
        <div ref={menu} className="ant-dropdown plan-row-menu" role="menu"
            aria-label={`${t(kind === 'sort' ? '排序' : '操作')} · ${plan.name}`}
            onKeyDown={event => {
                if (event.key === 'Escape' || event.key === 'Tab') {
                    if (event.key === 'Escape') event.preventDefault()
                    choose()
                }
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                    event.preventDefault()
                    const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled')
                    const next = Array.from(buttons).find(button => button !== document.activeElement)
                    next?.focus()
                }
            }}>
            <div className="ant-dropdown-menu">
                {kind === 'sort' ? (
                    <>
                        <button className="ant-dropdown-menu-item" role="menuitem" type="button" tabIndex={-1}
                            data-testid="plan-up" disabled={index === 0} onClick={() => choose(() => onMove(index - 1))}>
                            <i className="si si-arrow-up" aria-hidden="true" /> {labels.moveUp}
                        </button>
                        <button className="ant-dropdown-menu-item" role="menuitem" type="button" tabIndex={-1}
                            data-testid="plan-down" disabled={index === last} onClick={() => choose(() => onMove(index + 1))}>
                            <i className="si si-arrow-down" aria-hidden="true" /> {labels.moveDown}
                        </button>
                    </>
                ) : (
                    <>
                        <button className="ant-dropdown-menu-item" role="menuitem" type="button" tabIndex={-1}
                            data-testid="plan-edit" onClick={() => choose(onEdit)}>
                            <i className="si si-pencil" aria-hidden="true" />{t(' 编辑')}
                        </button>
                        <button className="ant-dropdown-menu-item" role="menuitem" type="button" tabIndex={-1}
                            data-testid="plan-delete" onClick={() => choose(onDelete)}>
                            <span className="ant-typography ant-typography-danger">
                                <i className="si si-trash" aria-hidden="true" />{t(' 删除')}
                            </span>
                        </button>
                    </>
                )}
            </div>
        </div>
    )
}
