export function EmptyState({ label }: { label: string }) {
    return <div className="ant-table-placeholder" role="status">
        <div className="ant-empty ant-empty-normal">
            <div className="ant-empty-image" aria-hidden="true">
                <svg viewBox="0 0 64 40" width="64" fill="none">
                    <ellipse cx="32" cy="33" rx="31" ry="7" fill="currentColor" opacity=".15" />
                    <path d="M10 14 20 2Q21 1 24 1H40Q43 1 44 2L54 14V31Q54 35 50 35H14Q10 35 10 31Z"
                        stroke="currentColor" fill="white" />
                    <path d="M10 14H20Q22 14 23 17T27 20H37Q40 20 41 17T44 14H54" stroke="currentColor" />
                </svg>
            </div>
            <p className="ant-empty-description">{label}</p>
        </div>
    </div>
}
