#requires -Version 7.4
# Windows local development only. Prepare the other runtime's vendor volume first.
param([Parameter(Mandatory)][ValidateSet('8','13')][string] $Target)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath("$PSScriptRoot/..")
$template = "$root/docker/php85/local.yaml"
$override = "$root/compose.override.yaml"

function Invoke-RuntimeCompose([string] $Version, [string[]] $Arguments) {
    $files = @('-p','v2board-local','-f','compose.yaml')
    if ($Version -eq '13') { $files += @('-f','docker/php85/local.yaml') }
    docker compose @files @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Local Compose failed at $($Arguments[0])" }
}

function Get-RuntimeState([string] $Version, [switch] $Panels) {
    $cmd = @('exec','-T','app','php','docker/local-state.php')
    if ($Panels) { $cmd += '--panels' }
    $state = Invoke-RuntimeCompose $Version $cmd | ConvertFrom-Json
    if ($state.version.Split('.')[0] -ne $Version) { throw 'Unexpected Laravel runtime.' }
    return $state
}

function Get-LocalDatabaseDigest {
    $dump = 'export MYSQL_PWD="$MYSQL_PASSWORD"; mysqldump --user="$MYSQL_USER" --single-transaction --quick --order-by-primary --no-tablespaces --set-gtid-purged=OFF --hex-blob --skip-comments --skip-add-drop-table --skip-add-locks --skip-extended-insert --default-character-set=utf8mb4 "$MYSQL_DATABASE" | sha256sum'
    $digest = Invoke-RuntimeCompose '8' @('exec','-T','mysql','bash','-eo','pipefail','-c',$dump)
    if ($digest -notmatch '^[a-f0-9]{64} ') { throw 'Missing SQL fingerprint.' }
    return $digest
}

function Stop-LocalProcess([string] $Version, [string] $Service) {
    # The FPM image defaults to SIGQUIT. Horizon's CLI handles SIGTERM.
    $id = Invoke-RuntimeCompose $Version @('ps','-q',$Service)
    if (!$id) { return }
    if ($id -isnot [string] -or $id -notmatch '^[a-f0-9]{12,64}$') { throw "Unexpected container ID for $Service." }
    docker stop --signal SIGTERM --timeout 90 $id | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Could not stop $Service." }
}

function Stop-LocalWriters([string] $Version) {
    # Keep serving both panels until the scheduler has stopped.
    Stop-LocalProcess $Version 'scheduler'
    Invoke-RuntimeCompose $Version @('stop','--timeout','90','web')
    for ($i=0; $i -lt 30; $i++) {
        $state = Get-RuntimeState $Version
        if ($state.jobs -eq 0) { break }
        Start-Sleep -Seconds 1
    }
    if ($state.jobs -ne 0) { throw 'Queue is still busy.' }
    Stop-LocalProcess $Version 'horizon'
    $state = Get-RuntimeState $Version
    if ($state.jobs -ne 0 -or $state.masters -ne 0) { throw 'Workers did not drain.' }
}

function Start-LocalRuntime([string] $Version, [string] $Digest) {
    $up = @('up','-d','--no-deps','--no-build','--pull','never')
    Invoke-RuntimeCompose $Version ($up + 'app')
    Invoke-RuntimeCompose $Version @('start','web')
    $url = 'http://127.0.0.1:8080/api/v1/health'
    $health = Invoke-RestMethod $url -TimeoutSec 5 -MaximumRetryCount 4 -RetryIntervalSec 1
    if ($health.data.status -ne 'ok' -or !$health.data.checks.mysql -or !$health.data.checks.redis) {
        throw 'HTTP health check failed.'
    }
    $state = Get-RuntimeState $Version -Panels
    if ($Digest -and ($state.settings -ne $before.settings -or (Get-LocalDatabaseDigest) -ne $Digest)) {
        throw 'Configuration or database changed during switch.'
    }
    Invoke-RuntimeCompose $Version ($up + @('horizon','scheduler'))
    for ($i=0; $i -lt 15; $i++) {
        $state = Get-RuntimeState $Version
        if ($state.masters -eq 1) { return }
        Start-Sleep -Seconds 1
    }
    throw 'Expected a single Horizon master.'
}

Push-Location -LiteralPath $root
try {
    if (!$IsWindows -or $env:COMPOSE_FILE -or $env:COMPOSE_PROJECT_NAME -or
        (Test-Path -LiteralPath 'compose.override.yml') -or
        (Select-String -Quiet -LiteralPath '.env' -Pattern '^\s*COMPOSE_(FILE|PROJECT_NAME)=')) {
        throw 'Expected the default Windows Compose project with no custom overrides.'
    }
    $source = '8'
    if (Test-Path -LiteralPath $override) {
        if ((Get-Item -LiteralPath $override).LinkType -or
            (Get-FileHash -LiteralPath $override).Hash -ne (Get-FileHash -LiteralPath $template).Hash) {
            throw 'Preserving an unrecognized local override.'
        }
        $source = '13'
    }
    $before = Get-RuntimeState $source -Panels
    if ($source -eq $Target) { Write-Output "Laravel $Target is already active."; return }
    if ($before.masters -ne 1) { throw 'Expected one active Horizon master.' }
    # Rebuild only the inactive release's config, including any recent panel edits.
    $run = @('run','--rm','--no-deps','--pull','never','-T','app')
    Invoke-RuntimeCompose $Target ($run + @('php','artisan','config:cache','--quiet'))
    $next = Invoke-RuntimeCompose $Target ($run + @('php','docker/local-state.php')) | ConvertFrom-Json
    if ($next.version.Split('.')[0] -ne $Target -or $before.settings -ne $next.settings) {
        throw 'Prepare compatible dependencies, keys and settings before switching.'
    }
    & "$PSScriptRoot/local-snapshot.ps1"
    try {
        Stop-LocalWriters $source
    } catch {
        Invoke-RuntimeCompose $source @('start','horizon','scheduler','web')
        throw
    }
    try {
        $digest = Get-LocalDatabaseDigest
        Start-LocalRuntime $Target $digest
        if ($Target -eq '13') {
            [IO.File]::Copy($template, $override, $false)
        } else {
            if ((Get-FileHash -LiteralPath $override).Hash -ne (Get-FileHash -LiteralPath $template).Hash) {
                throw 'Override changed during the switch.'
            }
            Remove-Item -LiteralPath $override
        }
    } catch {
        Write-Warning 'Switch failed. Restoring the previous runtime without restoring SQL.'
        Stop-LocalProcess $Target 'scheduler'
        Invoke-RuntimeCompose $Target @('stop','--timeout','90','web')
        Stop-LocalProcess $Target 'horizon'
        Start-LocalRuntime $source ''
        throw
    }
    Write-Output "Laravel $($next.version) active on localhost:8080. Both panels, health, SQL fingerprint, settings and Horizon verified."
} finally {
    Pop-Location
}
