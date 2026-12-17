#requires -Version 7.4
# P9.1 only owns the local Compose override. Never runs Git, up, down, SQL or an installer.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string] $Root,
    [ValidateSet('Inspect','Prepare','Resume','Rollback')][string] $Action = 'Inspect',
    [string] $Candidate,
    [string] $StateDirectory,
    [switch] $CheckVolumes
)
$ErrorActionPreference = 'Stop'
$project = 'v2board-local'
$overrideName = 'compose.override.yaml'
$utf8 = [Text.UTF8Encoding]::new($false, $true)

# LF digests from b5dfb282. Never trust a mutable template next to the installed override.
$overridePin = 'dc8ea17c2b8a1fc7f426de4c41a4b331491f819f7c0b34084ac0669a3e3c3717'
$p8 = @{
    'compose.yaml' = 'e599285ff935dfcd6d7034fc11787a10efa074b7d8dd365f198c10472f6640bd'
    'composer.json' = '18f15680aebedf5b53f2ee77a8d8757ed6813c82d139aacc2a7c5bb05be34750'
    'composer.lock' = '9aa9d5abf8146adefcabc0b9e60d02bfebda155ee7bf8b598379340605cbd060'
    'docker/Dockerfile' = 'b367320bf07aa0a8533ea104c411714c08672e26a66b493153925a615bfddd6f'
}
# P9 dependency updates must not change the archived P8 PHP 8.5 fingerprints.
$p9Manifest = '4062bdaa76d0e863d3a884ae6a9e149bcb7019698745a7c876d5cf70eb100929'
$p9Lock = '1596083b0eb7d6b78d5f489d0f4e31eda10dd08266ea57ac756ffe745019477e'
$p9Dockerfile = '5340bfbe19d6cdf8e72b809d9100b207ebeffe3158b6d85cf2fc440fd13a8ca0'
$php85 = @{
    'composer.json' = '8e8e1488fe48d778e9670f14a303b7302cc32196818df0be3dae0d2a0ec715bf'
    'composer.lock' = 'ea3c89a47df3a2bebfea4ecb8386c393d600d3fcd320def3f21739234e33e50a'
    'Dockerfile' = '1061b540ca2050fb6b42bd2772baa1b1fb67529f93e308830dbc8ef9f90ee3cb'
    'phpunit.xml' = 'ffe922d41dafd76c07450faf5a7953a0e2337b14b2bc46fdf90f2a524768023c'
}

function Get-LocalHash([byte[]] $Bytes) {
    [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($Bytes)).ToLowerInvariant()
}

function Get-TextHash([byte[]] $Bytes) {
    $text = $utf8.GetString($Bytes).Replace("`r`n", "`n")
    Get-LocalHash $utf8.GetBytes($text)
}

function Test-LocalPath([string] $Path, [switch] $Directory, [switch] $Optional) {
    try { $item = Get-Item -LiteralPath $Path -Force }
    catch [Management.Automation.ItemNotFoundException] {
        if ($Optional) { return $false }
        throw "Missing required path: $Path"
    }
    if ($item.LinkType -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
        $item.PSIsContainer -ne $Directory.IsPresent) { throw "Unexpected link or path type: $Path" }
    return $true
}

function Resolve-LocalDirectory([string] $Path) {
    if (![IO.Path]::IsPathFullyQualified($Path) -or $Path.StartsWith('\\') -or
        $Path -match '(^|[\\/])\.\.?([\\/]|$)') { throw 'Use an absolute local path without traversal.' }
    $full = [IO.Path]::TrimEndingDirectorySeparator([IO.Path]::GetFullPath($Path))
    $dir = [IO.DirectoryInfo]::new($full)
    if (!$dir.Parent) { throw 'A filesystem root is not an installation directory.' }
    while ($dir.Parent) {
        $null = Test-LocalPath $dir.FullName -Directory
        $dir = $dir.Parent
    }
    return $full
}

function Get-LocalFileHash([string] $Path) {
    $null = Test-LocalPath $Path
    Get-TextHash ([IO.File]::ReadAllBytes($Path))
}

function Get-OfficialOverride([string] $Path) {
    if (!(Test-LocalPath $Path -Optional)) { return '' }
    $bytes = [IO.File]::ReadAllBytes($Path)
    $actual = Get-TextHash $bytes
    if ($actual -cne $overridePin) {
        throw "Custom override preserved at $Path. LF SHA-256 is $actual, expected $overridePin."
    }
    return [Convert]::ToBase64String($bytes)
}

function Assert-LocalEnvironment([string] $Path) {
    $null = Test-LocalPath $Path
    if ([IO.File]::ReadAllText($Path) -match '(?im)^\s*(?:export\s+)?["'']?COMPOSE_(FILE|PROJECT_NAME|ENV_FILES|PATH_SEPARATOR)["'']?\s*[:=]') {
        throw 'Custom Compose environment in .env. No automatic transition.'
    }
}

function Get-ComposeLayout([string] $Base, [bool] $UseOverride, [bool] $Next) {
    # Use the explicit root model even if the old override references files already removed.
    $flags = @('--project-directory',$Base,'--env-file',"$Root/.env",'-f',"$Base/compose.yaml")
    if ($UseOverride) { $flags += @('-f',"$Base/$overrideName") }
    $raw = docker compose @flags config --format json --no-interpolate --no-env-resolution 2>$null
    if ($LASTEXITCODE) { throw 'Compose could not validate the selected configuration.' }
    $model = $raw | ConvertFrom-Json -AsHashtable
    if ($model.name -cne $project) { throw 'Unexpected Compose project name.' }
    $ids = @{}
    foreach ($spec in @(@('mysql','/var/lib/mysql','database'), @('redis','/data','redis'))) {
        $service,$target,$key = $spec
        $mount = @($model.services[$service].volumes | Where-Object target -CEQ $target)
        $volume = $model.volumes[$key]
        $expectedName = if ($Next) { '${COMPOSE_PROJECT_NAME}_' + $key } else { "${project}_$key" }
        if ($mount.Count -ne 1 -or $mount[0].type -cne 'volume' -or $mount[0].source -cne $key -or
            $mount[0].read_only -or $mount[0].volume.subpath -or $volume.name -cne $expectedName -or
            ($Next -and !$volume.external) -or
            $volume.driver_opts -or ($volume.driver -and $volume.driver -ne 'local')) {
            throw "Unexpected data volume for $service."
        }
        $ids[$key] = "${project}_$key"
    }
    if ($Next) {
        $targets = @('/vendor','/bootstrap/cache','/storage/framework/views')
        $image = $model.services.app.image
        if ($image -cne 'v2board-p9:php85' -or
            $model.services.app.build.context -ne (Join-Path $Base 'docker') -or
            $model.services.app.build.dockerfile -cne 'Dockerfile') {
            throw 'Expected a separate P9 PHP image built from docker/.'
        }
        if ($model.services.app.depends_on.prepare.condition -cne 'service_completed_successfully' -or
            $model.services.app.depends_on.prepare.required -eq $false -or
            $model.services.app.healthcheck.disable -or !$model.services.app.healthcheck.test -or
            $model.services.web.depends_on.app.condition -cne 'service_healthy') {
            throw 'Missing P9 preparation or health check.'
        }
        foreach ($service in 'prepare','app','horizon','scheduler') {
            $php = $model.services[$service]
            if (($php.entrypoint -join ' ') -cne "sh docker/local-runtime.sh $service") {
                throw "Unexpected P9 entrypoint for $service."
            }
            if ($service -in 'horizon','scheduler' -and (
                $php.depends_on.app.condition -cne 'service_healthy' -or $php.depends_on.app.required -eq $false -or
                $php.stop_signal -cne 'SIGTERM' -or $php.stop_grace_period -cnotin '100s','1m40s')) {
                throw "Unexpected writer lifecycle for $service."
            }
            $mounts = @{}
            foreach ($m in $php.volumes) { $mounts[$m.target] = $m }
            $site = $mounts['/var/www/html']
            if ($php.image -cne $image -or $site.type -ne 'bind' -or $site.source -ne $Base -or
                $mounts.Count -ne 4 -or $php.volumes.Count -ne 4 -or $php.volumes_from -or $php.tmpfs) {
                throw "Unexpected application mounts or image for $service."
            }
            foreach ($suffix in $targets) {
                $m = $mounts["/var/www/html$suffix"]
                if ($m.type -ne 'volume' -or $m.read_only -or $m.volume.subpath -or !$m.volume.nocopy) { throw "Missing P9 volume for $suffix." }
                $v = $model.volumes[$m.source]
                if ($v.name -cnotmatch '^v2board-local_[a-z0-9_-]+$' -or $v.external -or $v.driver_opts -or
                    ($v.driver -and $v.driver -ne 'local') -or
                    $v.name -in 'v2board-local_vendor','v2board-local_vendor85','v2board-local_bootstrap85','v2board-local_views85' -or
                    ($ids.ContainsKey($suffix) -and $ids[$suffix] -cne $v.name)) {
                    throw "Unsafe or inconsistent P9 volume for $suffix."
                }
                $ids[$suffix] = $v.name
            }
        }
        if (@($ids.Values | Sort-Object -Unique).Count -ne 5) { throw 'Volumes must be distinct.' }
    }
    return $ids
}

function Get-LocalLayout([string] $Base, [switch] $Expect13) {
    foreach ($other in 'compose.override.yml','compose.yml','docker-compose.yaml','docker-compose.yml',
        'docker-compose.override.yml','docker-compose.override.yaml') {
        if (Test-LocalPath "$Base/$other" -Optional) { throw "Unexpected Compose file: $other" }
    }
    $null = Test-LocalPath "$Base/docker" -Directory
    $saved = Get-OfficialOverride "$Base/$overrideName"
    $lockHash = Get-LocalFileHash "$Base/composer.lock"
    $next = $lockHash -ceq $p9Lock
    if (!$next) {
        if ($lockHash -cne $p8['composer.lock']) { throw 'Unrecognized root Composer lock.' }
        foreach ($name in $p8.Keys) {
            if ((Get-LocalFileHash "$Base/$name") -cne $p8[$name]) { throw "Unrecognized P8 file: $name" }
        }
        if ($saved -or $Expect13) {
            $null = Test-LocalPath "$Base/docker/php85" -Directory
            foreach ($name in $php85.Keys) {
                if ((Get-LocalFileHash "$Base/docker/php85/$name") -cne $php85[$name]) { throw "P8 runtime mismatch: $name" }
            }
        }
        $kind = if ($saved) { 'P8-Laravel13' } else { 'P8-Laravel8' }
    } else {
        if ((Get-LocalFileHash "$Base/composer.json") -cne $p9Manifest -or
            (Get-LocalFileHash "$Base/phpunit.xml") -cne $php85['phpunit.xml'] -or
            (Get-LocalFileHash "$Base/docker/Dockerfile") -cne $p9Dockerfile) {
            throw 'Unrecognized P9 runtime.'
        }
        $kind = if ($saved) { 'P9-pending-override' } else { 'P9-Laravel13' }
    }
    $composeHash = Get-LocalFileHash "$Base/compose.yaml"
    $volumes = Get-ComposeLayout $Base ($saved -and !$next) $next
    return @{ Kind=$kind; Override=$saved; Compose=$composeHash; Volumes=$volumes }
}

function Get-DataIdentity($Volumes) {
    $raw = docker volume inspect $Volumes.database $Volumes.redis 2>$null
    if ($LASTEXITCODE) { throw 'Existing data volumes required. No volumes will be created.' }
    $items = @($raw | ConvertFrom-Json -AsHashtable)
    $identity = foreach ($key in 'database','redis') {
        $found = @($items | Where-Object Name -CEQ $Volumes[$key])
        $v = $found[0]
        if ($found.Count -ne 1 -or $v.Driver -cne 'local' -or !$v.CreatedAt -or $v.Options.Count -or
            $v.Labels['com.docker.compose.project'] -cne $project -or $v.Labels['com.docker.compose.volume'] -cne $key) {
            throw "Unexpected Docker data volume: $key"
        }
        $created = ([DateTimeOffset]$v.CreatedAt).ToUnixTimeSeconds()
        "$($v.Name)|$created|$($v.Mountpoint)"
    }
    return Get-LocalHash $utf8.GetBytes(($identity -join ';'))
}

function Write-TransitionFile([string] $Path, [byte[]] $Bytes, [bool] $Replace = $false) {
    $tmp = Join-Path $StateDirectory ([IO.Path]::GetRandomFileName())
    $stream = [IO.File]::Open($tmp, 'CreateNew', 'Write', 'None')
    try {
        $stream.Write($Bytes)
        $stream.Flush($true)
    } finally { $stream.Dispose() }
    [IO.File]::Move($tmp, $Path, $Replace)
}

# Journal the intent before each move. Store only the known public override and fingerprints.
function Save-Transition([string] $Phase) {
    $record.Phase = $Phase
    Write-TransitionFile $journal $utf8.GetBytes(($record | ConvertTo-Json -Compress)) $hasJournal
}

function Invoke-LocalTransition {
    if ($env:COMPOSE_FILE -or $env:COMPOSE_PROJECT_NAME -or $env:COMPOSE_ENV_FILES -or $env:COMPOSE_PATH_SEPARATOR) {
        throw 'Unset custom Compose file, project or environment selection first.'
    }
    Assert-LocalEnvironment "$Root/.env"
    $envHash = Get-LocalHash ([IO.File]::ReadAllBytes("$Root/.env"))
    $journal = $retired = $null
    $hasJournal = $false
    if ($StateDirectory) {
        $journal = Join-Path $StateDirectory 'transition.json'
        $retired = Join-Path $StateDirectory 'override.retired'
        $hasJournal = Test-LocalPath $journal -Optional
    }
    $record = $null
    $backup = ''
    if ($hasJournal) {
        $record = [IO.File]::ReadAllText($journal) | ConvertFrom-Json -AsHashtable
        $backup = $record.Override
        if ($record.Schema -ne 1 -or $record.Root -cne $Root -or $record.Environment -cne $envHash -or
            $record.Source -cnotin 'P8-Laravel8','P8-Laravel13' -or
            $record.Phase -cnotin 'Prepared','Retiring','Ready','Restoring','RolledBack' -or
            ($record.Source -ceq 'P8-Laravel13') -ne [bool]$backup -or
            ($backup -and (Get-TextHash ([Convert]::FromBase64String($backup))) -cne $overridePin)) {
            throw 'Stale or invalid transition record. Check the installation, backup and .env.'
        }
    } elseif ($Action -in 'Resume','Rollback') { throw 'Missing transition record.' }

    $layout = Get-LocalLayout $Root -Expect13:([bool]$backup)
    $target = $null
    if ($Candidate) {
        if (Test-LocalPath "$Candidate/.env" -Optional) { Assert-LocalEnvironment "$Candidate/.env" }
        $target = Get-LocalLayout $Candidate
        if ($target.Kind -cne 'P9-Laravel13') { throw 'Expected a separate clean P9 candidate.' }
        if ($record -and $record.TargetCompose -cne $target.Compose) { throw 'Candidate changed since preparation.' }
    }
    $identity = $null
    if ($CheckVolumes -or $Action -ne 'Inspect') {
        $identity = Get-DataIdentity $layout.Volumes
        if ($record -and $identity -cne $record.Data) { throw 'Data volumes changed since preparation.' }
    }
    $current = $layout.Override
    $parked = if ($retired) { Get-OfficialOverride $retired } else { '' }
    if ($parked -and (!$record -or $parked -cne $backup -or $current)) { throw 'Unexpected retired override.' }
    if ($record -and $current -and $current -cne $backup) { throw 'Override changed since preparation.' }
    $isP9 = $layout.Kind.StartsWith('P9-')
    if ($record -and $isP9 -and $layout.Compose -cne $record.TargetCompose) { throw 'Installed Compose does not match the candidate.' }

    if ($Action -ne 'Inspect' -and ((Get-LocalHash ([IO.File]::ReadAllBytes("$Root/.env"))) -cne $envHash -or
        (Get-OfficialOverride "$Root/$overrideName") -cne $current -or
        (Get-LocalFileHash "$Root/compose.yaml") -cne $layout.Compose)) {
        throw 'Local configuration changed during preflight.'
    }
    switch ($Action) {
        'Prepare' {
            if ($isP9 -or !$target) { throw 'Prepare requires a P8 root and a verified P9 candidate.' }
            if ($record) {
                if ($record.Phase -cne 'Prepared' -or $layout.Kind -cne $record.Source) {
                    throw 'Existing transition. Use Resume or Rollback.'
                }
            } else {
                $record = @{
                    Schema=1; Root=$Root; Source=$layout.Kind; Override=$current; Environment=$envHash
                    TargetCompose=$target.Compose; Data=$identity
                }
                Save-Transition 'Prepared'
            }
        }
        'Resume' {
            if (!$isP9) { throw 'P8 preserved. Resume only after the reviewed P9 code is in place.' }
            if ($record.Phase -notin 'Prepared','Retiring','Ready') { throw 'Rollback has already started.' }
            if ($record.Phase -eq 'Ready') {
                if ($current -or $parked -cne $backup) { throw 'Ready state changed unexpectedly.' }
                break
            }
            if ($record.Phase -eq 'Prepared' -and $current -cne $backup) { throw 'Original override no longer present.' }
            if ($current) {
                Save-Transition 'Retiring'
                if ((Get-OfficialOverride "$Root/$overrideName") -cne $backup) { throw 'Override changed during transition.' }
                [IO.File]::Move("$Root/$overrideName", $retired)
            }
            if ((Get-OfficialOverride $retired) -cne $backup) { throw 'Retired override differs from backup.' }
            Save-Transition 'Ready'
        }
        'Rollback' {
            if ($isP9) { throw 'Restore the pinned P8 code before restoring its override.' }
            if ($record.Phase -eq 'RolledBack') {
                if ($backup -cne $current) { throw 'Rolled-back configuration changed.' }
                break
            }
            Save-Transition 'Restoring'
            if ($backup -and !$current) {
                if (!$parked) {
                    # Recover from the journal if the parked copy was lost.
                    Write-TransitionFile $retired ([Convert]::FromBase64String($backup))
                }
                if ((Get-OfficialOverride $retired) -cne $backup) { throw 'Invalid rollback copy.' }
                [IO.File]::Move($retired, "$Root/$overrideName")
            }
            if ((Get-OfficialOverride "$Root/$overrideName") -cne $backup) { throw 'Rollback verification failed.' }
            Save-Transition 'RolledBack'
        }
    }
    if ($Action -in 'Resume','Rollback') { $layout = Get-LocalLayout $Root }
    [pscustomobject]@{
        Installation=$layout.Kind; Project=$project; Volumes=$layout.Volumes
        CheckedVolumes=[bool]$identity; Phase=$record.Phase; Original=$record.Source; Candidate=$target.Kind
    }
}

$Root = Resolve-LocalDirectory $Root
if ($Candidate) { $Candidate = Resolve-LocalDirectory $Candidate }
if ($StateDirectory) {
    $StateDirectory = Resolve-LocalDirectory $StateDirectory
    if ([IO.Path]::GetPathRoot($Root) -ne [IO.Path]::GetPathRoot($StateDirectory)) {
        throw 'Keep the state directory on the installation drive for atomic moves.'
    }
} elseif ($Action -ne 'Inspect') { throw 'Supply a dedicated directory for the recovery record.' }
$dirs = @($Root,$Candidate,$StateDirectory | Where-Object { $_ })
for ($i=0; $i -lt $dirs.Count; $i++) {
    for ($j=0; $j -lt $i; $j++) {
        $a = $dirs[$i] + [IO.Path]::DirectorySeparatorChar
        $b = $dirs[$j] + [IO.Path]::DirectorySeparatorChar
        if ($a.StartsWith($b,'OrdinalIgnoreCase') -or $b.StartsWith($a,'OrdinalIgnoreCase')) {
            throw 'Installation, candidate and recovery directories must be separate.'
        }
    }
}
if ($Action -eq 'Inspect') { Invoke-LocalTransition; return }

# One writer per Compose project, even if two callers supply different state directories.
$mutex = [Threading.Mutex]::new($false, 'Global\V2Board.P9.v2board-local')
$locked = $false
try {
    try { $locked = $mutex.WaitOne(0) }
    catch [Threading.AbandonedMutexException] { $locked = $true }
    if (!$locked) { throw 'A local transition is already running.' }
    Invoke-LocalTransition
} finally {
    if ($locked) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
