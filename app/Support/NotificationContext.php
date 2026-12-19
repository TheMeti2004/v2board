<?php

namespace App\Support;

use DateTimeImmutable;
use DateTimeZone;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

final readonly class NotificationContext
{
    private function __construct(
        public string $locale,
        public string $timeZone,
        public string $dateFormat,
        public string $hourCycle,
    ) {}

    /** Language middleware has already validated the guest request. Never look up the supplied email. */
    public static function guest(): self
    {
        $site = PanelPreferences::forPanel('user');
        $locale = app()->getLocale();
        return self::fromPolicy($site, [], isset($site['locales'][$locale]) ? $locale : $site['default']);
    }

    public static function recipient(?int $id, string $panel = 'user', ?string $requestLocale = null): self
    {
        if (!$id) return self::fromPolicy(PanelPreferences::forPanel($panel));
        return self::batch([$id], $panel, $requestLocale)[$id];
    }

    /** Resolve only the requested recipients. No per-worker or cross-request account cache. */
    public static function batch(array $ids, string $panel = 'user', ?string $requestLocale = null): array
    {
        $site = PanelPreferences::forPanel($panel);
        $features = $site['features'];
        $rows = [];
        if ($ids && $features['account'] && ($features['language'] || $features['display'])
            && Schema::hasTable('v2_user_preference')) {
            $rows = DB::table('v2_user_preference')->where('panel', $panel)
                ->whereIntegerInRaw('user_id', $ids)->pluck('preferences', 'user_id');
        }
        $result = [];
        foreach ($ids as $id) {
            $stored = isset($rows[$id]) ? json_decode($rows[$id], true, 8) : [];
            if (!is_array($stored)) $stored = [];
            // Only a test message sent to the operator's own address can use the
            // current UI language. A saved reset still wins over a device choice.
            $device = !array_key_exists('language', $stored) && in_array($requestLocale, $site['enabled'], true)
                ? $requestLocale : null;
            $result[$id] = self::fromPolicy($site, $stored, $device);
        }
        return $result;
    }

    private static function fromPolicy(array $site, array $stored = [], ?string $guest = null): self
    {
        $choice = $site['features']['language'] ? ($stored['language'] ?? null) : null;
        $locale = $guest ?? (in_array($choice, $site['enabled'], true) ? $choice : $site['default']);
        $display = $site['features']['display'] ? $site['display'] : [];
        $personal = $site['features']['display'] ? ($stored['display'] ?? []) : [];
        $zone = $personal['timeZone'] ?? null;
        $date = $personal['dateFormat'] ?? null;
        $hours = $personal['hourCycle'] ?? null;
        return new self(
            $locale,
            PanelPreferences::validTimeZone($zone) ? $zone : ($display['timeZone'] ?? 'UTC'),
            in_array($date, ['YMD', 'DMY', 'MDY'], true) ? $date : ($display['dateFormat'] ?? 'YMD'),
            in_array($hours, ['h12', 'h23'], true) ? $hours : ($display['hourCycle'] ?? 'h23'),
        );
    }

    public function snapshot(): array
    {
        return get_object_vars($this);
    }

    /** A queued message keeps its original language even if the panel now disables it. */
    public static function restore(?array $snapshot): self
    {
        $site = PanelPreferences::forPanel('user');
        if (!$snapshot) return self::fromPolicy($site);
        $locale = $snapshot['locale'] ?? '';
        $zone = $snapshot['timeZone'] ?? '';
        $date = $snapshot['dateFormat'] ?? '';
        return new self(
            is_string($locale) && isset($site['locales'][$locale]) ? $locale : 'en-US',
            PanelPreferences::validTimeZone($zone) ? $zone : 'UTC',
            in_array($date, ['YMD', 'DMY', 'MDY'], true) ? $date : 'YMD',
            ($snapshot['hourCycle'] ?? '') === 'h12' ? 'h12' : 'h23',
        );
    }

    public function text(string $key, array $values = []): string
    {
        return trans('notifications.' . $key, $values, $this->locale);
    }

    public function instant(int $seconds): string
    {
        $date = match ($this->dateFormat) {
            'DMY' => 'd-m-Y', 'MDY' => 'm-d-Y', default => 'Y-m-d',
        };
        $clock = $this->hourCycle === 'h12' ? 'h:i:s A' : 'H:i:s';
        return (new DateTimeImmutable('@' . $seconds))->setTimezone(new DateTimeZone($this->timeZone))
            ->format("$date $clock e (P)");
    }
}
