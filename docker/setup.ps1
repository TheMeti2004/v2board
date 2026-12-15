$ErrorActionPreference = 'Stop'
Set-Location "$PSScriptRoot/.."
if (Test-Path .env) { throw 'Existing .env preserved. Check it before starting Compose.' }
function New-LocalSecret {
    $bytes = New-Object byte[] 32
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    [Convert]::ToBase64String($bytes)
}
$settings = @{
    APP_URL='http://127.0.0.1:8080'
    APP_KEY="base64:$(New-LocalSecret)"
    DB_HOST='mysql'
    DB_DATABASE='v2board'
    DB_USERNAME='v2board'
    DB_PASSWORD=(New-LocalSecret)
    REDIS_HOST='redis'
    MAIL_DRIVER='log'
    HORIZON_MAX_PROCESSES='6'
}
$lines = Get-Content .env.example | ForEach-Object {
    $key = ($_ -split '=', 2)[0]
    if ($settings.ContainsKey($key)) { "$key=$($settings[$key])" } else { $_ }
}
[IO.File]::WriteAllLines((Join-Path $PWD '.env'), [string[]]$lines, [Text.UTF8Encoding]::new($false))
