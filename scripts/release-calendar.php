<?php

// Called by the trusted activator after the staged release has built its own cache.
// The previous installation can predate both markers and know only Shanghai.
function checkReleaseCalendar(string $environment, array $candidate, ?array $current): void
{
    try {
        $settings = Dotenv\Dotenv::parse($environment);
    } catch (Throwable $e) {
        throw new RuntimeException('Cannot verify the shared installation calendar.');
    }
    $expected = ($settings['PANEL_INSTALL_VERSION'] ?? null) === '1'
        && ($settings['PANEL_OPERATIONAL_TIMEZONE'] ?? null) === 'UTC' ? 'UTC' : 'Asia/Shanghai';
    if (($candidate['app']['timezone'] ?? null) !== $expected
        || ($current !== null && ($current['app']['timezone'] ?? null) !== $expected)) {
        throw new RuntimeException('Operational timezone mismatch. Keep the active release and use a calendar-compatible build.');
    }
}
