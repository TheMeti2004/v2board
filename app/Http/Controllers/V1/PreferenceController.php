<?php

namespace App\Http\Controllers\V1;

use App\Http\Controllers\Controller;
use App\Support\PanelPreferences;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

final class PreferenceController extends Controller
{
    private const TABLE = 'v2_user_preference';

    public function admin(Request $request): JsonResponse
    {
        return $this->preferences($request, 'admin');
    }

    public function user(Request $request): JsonResponse
    {
        return $this->preferences($request, 'user');
    }

    private function preferences(Request $request, string $panel): JsonResponse
    {
        $policy = PanelPreferences::forPanel($panel);
        $features = $policy['features'];
        abort_unless($features['account'] && ($features['language'] || $features['display']), 403, __('Invalid parameter'));
        // User/Admin middleware has authenticated the session and replaced the user input.
        $id = (int) $request->input('user')['id'];
        $write = $request->isMethod('POST');
        if (!Schema::hasTable(self::TABLE)) {
            return $this->response(null, $write ? 503 : 200);
        }
        if (!$write) {
            return $this->response($this->read($id, $policy));
        }
        [$version, $patch] = $this->validatePatch($request, $policy);
        $result = DB::transaction(function () use ($id, $policy, $version, $patch, $panel) {
            // Lock the owner even before the first preference exists. Two first
            // writes cannot both consume the revision for an empty row.
            $owner = DB::table('v2_user')->where('id', $id)->where('banned', 0)->lockForUpdate()->first(['is_admin']);
            abort_unless($owner && ($panel === 'user' || $owner->is_admin), 403, __('Invalid parameter'));
            $row = DB::table(self::TABLE)->where(['user_id' => $id, 'panel' => $panel])->lockForUpdate()->first();
            $revision = (int) ($row->revision ?? 0);
            if (!hash_equals($this->version($id, $panel, $revision), $version)) {
                return null;
            }
            $stored = $row ? json_decode($row->preferences, true, 8, JSON_THROW_ON_ERROR) : [];
            // Missing keys mean "no choice yet". An explicit JSON null means "use site".
            $next = array_replace_recursive($stored, $patch);
            if ($next !== $stored) {
                DB::table(self::TABLE)->updateOrInsert(['user_id' => $id, 'panel' => $panel], [
                    'preferences' => json_encode($next, JSON_THROW_ON_ERROR),
                    'revision' => $revision + 1,
                ]);
            }
            return $this->read($id, $policy);
        }, 3);
        return $this->response($result, $result === null ? 409 : 200);
    }

    private function validatePatch(Request $request, array $policy): array
    {
        // Laravel normalizes empty strings to null. Only an explicit JSON null
        // may reset a choice, and query parameters must never become edits.
        $patch = $request->isJson() ? json_decode($request->getContent(), true, 8) : null;
        abort_unless(is_array($patch), 422, __('Invalid parameter'));
        $version = $patch['version'] ?? null;
        unset($patch['version'], $patch['auth_data']);
        $valid = is_string($version) && preg_match('/^[a-f0-9]{64}$/D', $version) && $patch
            && !array_diff(array_keys($patch), ['language', 'display']);
        if (array_key_exists('language', $patch)) {
            $valid = $valid && $policy['features']['language']
                && ($patch['language'] === null || in_array($patch['language'], $policy['enabled'], true));
        }
        if (array_key_exists('display', $patch)) {
            $display = $patch['display'];
            $valid = $valid && $policy['features']['display'] && is_array($display) && $display
                && !array_diff(array_keys($display), ['timeZone', 'dateFormat', 'hourCycle'])
                && (!isset($display['timeZone']) || PanelPreferences::validTimeZone($display['timeZone']))
                && (!isset($display['dateFormat']) || in_array($display['dateFormat'], ['YMD', 'DMY', 'MDY'], true))
                && (!isset($display['hourCycle']) || in_array($display['hourCycle'], ['h12', 'h23'], true));
        }
        abort_unless($valid, 422, __('Invalid parameter'));
        return [$version, $patch];
    }

    private function version(int $id, string $panel, int $revision): string
    {
        return hash_hmac('sha256', "$id/$panel/$revision", config('app.key'));
    }

    private function read(int $id, array $policy): array
    {
        $panel = $policy['panel'];
        $row = DB::table(self::TABLE)->where(['user_id' => $id, 'panel' => $panel])->first();
        $stored = $row ? json_decode($row->preferences, true, 8, JSON_THROW_ON_ERROR) : [];
        $result = ['panel' => $panel, 'version' => $this->version($id, $panel, (int) ($row->revision ?? 0))];
        if ($policy['features']['language'] && array_key_exists('language', $stored)) {
            $result['language'] = in_array($stored['language'], $policy['enabled'], true) ? $stored['language'] : null;
        }
        if ($policy['features']['display'] && isset($stored['display'])) {
            $result['display'] = array_intersect_key($stored['display'], array_flip(['timeZone', 'dateFormat', 'hourCycle']));
        }
        return $result;
    }

    private function response(?array $data, int $status = 200): JsonResponse
    {
        return response()->json(['data' => $data], $status, ['Cache-Control' => 'private, no-store']);
    }
}
