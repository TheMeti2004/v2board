#requires -Version 7.4
# Provision a new local project only. Never adopt an existing or partially created data volume.
param(
    [switch] $Fresh,
    [ValidatePattern('^[a-z0-9][a-z0-9_-]+$')][string] $ProjectName = 'v2board-local',
    [ValidateSet('UTC','Asia/Shanghai', IgnoreCase = $false)][string] $OperationalTimeZone = 'UTC'
)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath("$PSScriptRoot/..")
if (!$Fresh) { throw 'New installation only. Pass -Fresh explicitly after confirming the project and empty disks.' }
if ($env:PANEL_INSTALL_VERSION -or $env:PANEL_OPERATIONAL_TIMEZONE) {
    throw 'Remove inherited panel installation settings before provisioning a fresh project.'
}
if ($env:COMPOSE_FILE -or $env:COMPOSE_PROJECT_NAME -or $env:COMPOSE_ENV_FILES -or $env:COMPOSE_PATH_SEPARATOR) {
    throw 'Unexpected Compose environment. Check the installation first.'
}
foreach ($file in '.env','.env.backup','.local-admin.txt','.local-demo.txt','config/v2board.php','bootstrap/cache/config.php',
    'compose.override.yaml','compose.override.yml','compose.yml','docker-compose.yaml','docker-compose.yml',
    'docker-compose.override.yml','docker-compose.override.yaml') {
    if (Get-Item -LiteralPath "$root/$file" -Force -ErrorAction SilentlyContinue) {
        throw "Existing configuration preserved ($file). Check the installation first."
    }
}
$raw = docker compose --project-directory $root --env-file "$root/.env.example" -f "$root/compose.yaml" config --format json 2>$null
if ($LASTEXITCODE) { throw 'Cannot verify the project configuration.' }
$model = $raw | ConvertFrom-Json -AsHashtable
if ($model.name -cne $ProjectName) { throw 'Unexpected Compose project name.' }
$existing = @(docker volume ls --format '{{.Name}}')
if ($LASTEXITCODE) { throw 'Cannot check for existing Docker volumes.' }
$owned = @(docker volume ls --filter "label=com.docker.compose.project=$ProjectName" --format '{{.Name}}')
if ($LASTEXITCODE -or $owned.Count -or ($existing | Where-Object { $_.StartsWith($ProjectName + '_') })) {
    throw 'Existing or unknown volumes. Check the previous installation and its backups.'
}
$disks = @{database=@('mysql','/var/lib/mysql'); redis=@('redis','/data')}
foreach ($key in $disks.Keys) {
    $service,$target = $disks[$key]
    $mounts = @($model.services[$service].volumes | Where-Object target -CEQ $target)
    $v = $model.volumes[$key]
    if (!$v.external -or $v.name -cne "${ProjectName}_$key" -or $mounts.Count -ne 1 -or
        $mounts[0].type -cne 'volume' -or $mounts[0].source -cne $key) { throw "Unexpected $key volume." }
}

function New-LocalSecret {
    [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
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
$lines = Get-Content -LiteralPath "$root/.env.example" | ForEach-Object {
    $key = ($_ -split '=', 2)[0]
    if ($settings.ContainsKey($key)) { "$key=$($settings[$key])" } else { $_ }
}

# Docker returns success for an existing name. Check a per-run label before publishing any configuration.
$run = [Guid]::NewGuid().ToString('N')
foreach ($key in 'database','redis') {
    $name = $model.volumes[$key].name
    $null = docker volume create --driver local --label "com.docker.compose.project=$ProjectName" --label "com.docker.compose.volume=$key" --label "v2board.bootstrap=$run" $name
    if ($LASTEXITCODE) { throw "Failed to create $name. Inspect the partial setup." }
    $volume = docker volume inspect $name | ConvertFrom-Json -AsHashtable
    if ($LASTEXITCODE -or $volume.Labels['v2board.bootstrap'] -cne $run) {
        throw "Refusing to adopt $name. Inspect the partial setup."
    }
}
# Only this explicit fresh path has verified ownership of both new volumes.
$lines += 'PANEL_INSTALL_VERSION=1'
$lines += "PANEL_OPERATIONAL_TIMEZONE=$OperationalTimeZone"
$file = [IO.File]::Open("$root/.env", 'CreateNew', 'Write', 'None')
try {
    $file.Write([Text.Encoding]::UTF8.GetBytes(($lines -join [Environment]::NewLine) + [Environment]::NewLine))
    $file.Flush($true)
} finally { $file.Dispose() }
Write-Output "Prepared $ProjectName. Follow the fresh installation steps in docker/README.fa.md."
