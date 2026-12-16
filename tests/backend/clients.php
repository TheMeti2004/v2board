<?php
// Run immediately after the guarded integration seed, before any CLI output.
// Some legacy renderers still use PHP header() and read HTTP_HOST directly.
use App\Models\User;
use App\Services\ServerService;
use Illuminate\Support\Facades\DB;
use Symfony\Component\Yaml\Yaml;

assertTestStack();
$host = $_SERVER['HTTP_HOST'] ?? null;
$_SERVER['HTTP_HOST'] = 'panel.example.test';
DB::beginTransaction();
try {
    DB::table('v2_server_shadowsocks')->insert([
        'id' => 787, 'group_id' => '[1]', 'name' => 'Fixture 87', 'rate' => '1',
        'host' => 'node.example.test', 'port' => '8443', 'server_port' => 8443,
        'cipher' => 'aes-128-gcm', 'show' => 1, 'created_at' => 1700000000, 'updated_at' => 1700000000,
    ]);
    $member = User::findOrFail(8);
    $servers = (new ServerService())->getAvailableServers($member);
    check(count($servers) === 1, 'one synthetic server');
    $path = '/api/v1/client/subscribe?token=' . $member->token;
    $classes = array_merge(glob(app_path('Protocols/*.php')), glob(app_path('Protocols/Singbox/*.php')));
    $actual = [];
    foreach ($classes as $file) {
        $name = basename($file, '.php');
        $class = 'App\\' . str_replace('/', '\\', substr($file, strlen(app_path()) + 1, -4));
        $flag = ['Singbox' => 'sing-box 1.12.0', 'SingboxOld' => 'sing-box 1.11.0'][$name]
            ?? get_class_vars($class)['flag'];
        $body = api($path . '&flag=' . rawurlencode($flag));
        $sample = (new $class($member, $servers))->handle();
        check($body !== '' && $body === (is_string($sample) ? $sample : $sample->getContent()), "$name routing");
        if (in_array($name, ['Clash', 'ClashMeta', 'ClashNyanpasu', 'ClashVerge', 'Stash'], true)) {
            $body = json_encode(Yaml::parse($body), JSON_THROW_ON_ERROR);
        } elseif (in_array($name, ['Shadowsocks', 'Singbox', 'SingboxOld'], true)) {
            $body = json_encode(json_decode($body, true, 512, JSON_THROW_ON_ERROR), JSON_THROW_ON_ERROR);
        }
        // Only these two text templates inherit checkout line endings.
        if (in_array($name, ['Surfboard', 'Surge'], true)) $body = str_replace("\r\n", "\n", $body);
        $actual[$name . ' (' . $flag . ')'] = hash('sha256', $body);
    }
    $yaml = api('/api/v1/client/app/getConfig?token=' . $member->token);
    $actual['app/getConfig'] = hash('sha256', json_encode(Yaml::parse($yaml), JSON_THROW_ON_ERROR));
    ksort($actual);
    // Compare parsed YAML and JSON, so formatting alone doesn't break compatibility.
    $expected = json_decode(file_get_contents(__DIR__ . '/fixtures/clients-laravel8.json'), true, 512, JSON_THROW_ON_ERROR);
    $changed = array_diff_assoc($expected, $actual) + array_diff_assoc($actual, $expected);
    check(!$changed, 'Laravel 8 client output: ' . implode(', ', array_keys($changed)));
    echo count($classes) . " subscription renderers and app/getConfig matched Laravel 8.\n";
} finally {
    DB::rollBack();
    if ($host === null) unset($_SERVER['HTTP_HOST']);
    else $_SERVER['HTTP_HOST'] = $host;
}
