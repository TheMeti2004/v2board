#requires -Version 7.4
# Real Compose parser, synthetic volume inventory. No test may reach the Docker daemon.
param([string] $Tool = "$PSScriptRoot/../../docker/transition-local.ps1")
$ErrorActionPreference = 'Stop'
$pin = 'b5dfb28206685a86790cd117846b4f1cfe38c269'
$Tool = (Get-Item -LiteralPath $Tool).FullName
$dockerCli = (Get-Command docker -CommandType Application | Select-Object -First 1).Source
$scratch = [IO.Directory]::CreateTempSubdirectory('v2board-p91-').FullName
$source = Join-Path $scratch 'P8 installation'
$target = Join-Path $scratch 'P9 candidate'
$archive = Join-Path $scratch 'reference.tar'
$override = Join-Path $source 'compose.override.yaml'
$volumeDate = '2026-01-01T00:00:00Z'
$checks = 0

function Invoke-FixtureDocker {
    if ($args[0] -eq 'compose' -and $args -contains 'config') {
        & $dockerCli @args
        return
    }
    if (($args -join ' ') -cne 'volume inspect v2board-local_database v2board-local_redis') {
        throw 'Unexpected Docker operation'
    }
    $volumes = foreach ($name in 'database','redis') {
        @{
            Name="v2board-local_$name"; CreatedAt=$volumeDate; Driver='local'; Mountpoint="/fixture/$name"
            Labels=@{ 'com.docker.compose.project'='v2board-local'; 'com.docker.compose.volume'=$name }
        }
    }
    ConvertTo-Json -InputObject $volumes -Compress
}

function Invoke-TransitionTest {
    # Only the tool invocation sees the test double.
    Set-Alias -Name docker -Value Invoke-FixtureDocker -Scope Local
    & $Tool -Root $source @args
}

function Assert-Result($Actual, $Expected, [string] $Case) {
    if ($Actual -cne $Expected) {
        if ($Expected.Length -gt 400) {
            Compare-Object $Expected.Split('|') $Actual.Split('|') | Out-Host
            throw "Inventory changed in $Case"
        }
        throw "Failed $Case. Expected $Expected, received $Actual"
    }
    $script:checks++
}

function Assert-Rejected([scriptblock] $Test, [string] $Reason) {
    try { $null = & $Test }
    catch {
        if ($_.Exception.Message -notlike "*$Reason*") { throw }
        $script:checks++
        return
    }
    throw "Expected rejection for $Reason"
}

function Get-TestInventory {
    $lines = Get-ChildItem -LiteralPath $scratch -Recurse -Force | Sort-Object FullName | ForEach-Object {
        $_.Refresh()
        $hash = if (!$_.PSIsContainer) { (Get-FileHash -LiteralPath $_.FullName).Hash }
        "$([IO.Path]::GetRelativePath($scratch,$_.FullName)) $hash $($_.LastWriteTimeUtc.Ticks)"
    }
    $lines -join '|'
}

function Set-TestRoot([string] $Template) {
    foreach ($file in 'compose.yaml','composer.json','composer.lock','docker/Dockerfile','phpunit.xml') {
        [IO.File]::Copy("$Template/$file","$source/$file",$true)
    }
}

function Set-TestPhase([string] $Dir, [string] $Phase) {
    $record = Get-Content -Raw -LiteralPath "$Dir/transition.json" | ConvertFrom-Json -AsHashtable
    $record.Phase = $Phase
    [IO.File]::WriteAllText("$Dir/transition.json", ($record | ConvertTo-Json))
}

try {
    $p8 = Join-Path $scratch 'P8 reference'
    $state = Join-Path $scratch 'recovery'
    foreach ($dir in $p8,$source,$target,$state) { $null = [IO.Directory]::CreateDirectory($dir) }
    git -c core.autocrlf=false -c core.eol=lf archive --format=tar "--output=$archive" $pin -- compose.yaml composer.json composer.lock phpunit.xml docker/Dockerfile docker/php85
    if ($LASTEXITCODE) { throw 'Tests need the pinned P8 commit in local Git history.' }
    tar -xf $archive -C $p8
    if ($LASTEXITCODE) { throw 'Cannot unpack fixture files.' }
    Copy-Item -LiteralPath "$p8/docker" -Destination $source -Recurse
    Set-TestRoot $p8
    $dotenv = "APP_ENV=local" + [Environment]::NewLine + "DB_DATABASE=fixture" + [Environment]::NewLine +
        "DB_USERNAME=fixture" + [Environment]::NewLine + "DB_PASSWORD=private-fixture-password" + [Environment]::NewLine
    [IO.File]::WriteAllText("$source/.env",$dotenv)
    $lf = [IO.File]::ReadAllText("$p8/docker/php85/local.yaml")
    $crlf = $lf.Replace("`n","`r`n")
    # Exercise the shipping P9 files against a checkout of the pinned P8 reference.
    $root = (Get-Item -LiteralPath "$PSScriptRoot/../..").FullName
    $null = [IO.Directory]::CreateDirectory("$target/docker")
    foreach ($file in 'composer.json','composer.lock','phpunit.xml','docker/Dockerfile') {
        [IO.File]::Copy("$root/$file","$target/$file")
    }
    $yaml = [IO.File]::ReadAllText("$root/compose.yaml").ReplaceLineEndings("`n")
    [IO.File]::WriteAllText("$target/compose.yaml",$yaml)
    $begin = @{ Action='Prepare'; Candidate=$target; StateDirectory=$state }
    $before = Get-TestInventory
    Assert-Result (Get-TestInventory) $before 'inventory stable'
    $result = Invoke-TransitionTest -Candidate $target -StateDirectory $state
    Assert-Result $result.Installation 'P8-Laravel8' 'old root'
    Assert-Result $result.Candidate 'P9-Laravel13' 'new root'
    Assert-Result (Get-TestInventory) $before 'inspect read-only'
    [IO.File]::WriteAllText($override,$lf)
    Assert-Result (Invoke-TransitionTest).Installation 'P8-Laravel13' 'LF override'
    [IO.File]::WriteAllText($override,$crlf)
    Assert-Result (Invoke-TransitionTest).Installation 'P8-Laravel13' 'CRLF override'
    $custom = $lf + '# user configuration'
    [IO.File]::WriteAllText($override,$custom)
    [IO.File]::WriteAllText("$source/docker/php85/local.yaml",$custom)
    $before = Get-TestInventory
    Assert-Rejected { Invoke-TransitionTest @begin } 'Custom override'
    Assert-Result (Get-TestInventory) $before 'custom override and template left intact'
    [IO.File]::WriteAllText("$source/docker/php85/local.yaml",$lf)
    [IO.File]::WriteAllText($override,$crlf)
    foreach ($line in 'export COMPOSE_FILE = override.yml','COMPOSE_PROJECT_NAME=other','COMPOSE_ENV_FILES=a') {
        [IO.File]::WriteAllText("$source/.env",$dotenv + $line)
        Assert-Rejected { Invoke-TransitionTest @begin } 'Compose environment'
    }
    [IO.File]::WriteAllText("$source/.env",$dotenv)
    $oldProject = $env:COMPOSE_PROJECT_NAME
    try {
        $env:COMPOSE_PROJECT_NAME = 'other'
        Assert-Rejected { Invoke-TransitionTest @begin } 'Unset custom Compose'
    } finally { $env:COMPOSE_PROJECT_NAME = $oldProject }
    $oldCompose = $env:COMPOSE_FILE
    try {
        $env:COMPOSE_FILE = 'other.yaml'
        Assert-Rejected { Invoke-TransitionTest @begin } 'Unset custom Compose'
    } finally { $env:COMPOSE_FILE = $oldCompose }
    Assert-Rejected { Invoke-TransitionTest -StateDirectory "$source/docker" } 'separate'
    Assert-Rejected { Invoke-TransitionTest -Candidate $source } 'separate'
    Assert-Rejected { Invoke-TransitionTest -StateDirectory $state -Action Resume } 'Missing transition record'
    [IO.File]::Move($override,"$source/compose.override.yml")
    Assert-Rejected { Invoke-TransitionTest @begin } 'Unexpected Compose file'
    [IO.File]::Move("$source/compose.override.yml",$override)
    $null = New-Item -ItemType HardLink -Path "$source/linked" -Target $override
    Assert-Rejected { Invoke-TransitionTest @begin } 'link or path'
    Remove-Item -LiteralPath "$source/linked"
    # The archived P8 override and the P9 root use the same PHP version, but separate dependency graphs.
    [IO.File]::Copy("$p8/docker/php85/composer.lock","$target/composer.lock",$true)
    Assert-Rejected { Invoke-TransitionTest @begin } 'Unrecognized root Composer lock'
    [IO.File]::Copy("$root/composer.lock","$target/composer.lock",$true)
    [IO.File]::Copy("$p8/docker/php85/composer.json","$target/composer.json",$true)
    Assert-Rejected { Invoke-TransitionTest @begin } 'Unrecognized P9 runtime'
    [IO.File]::Copy("$root/composer.json","$target/composer.json",$true)
    [IO.File]::Copy("$root/composer.lock","$source/docker/php85/composer.lock",$true)
    Assert-Rejected { Invoke-TransitionTest @begin } 'P8 runtime mismatch: composer.lock'
    [IO.File]::Copy("$p8/docker/php85/composer.lock","$source/docker/php85/composer.lock",$true)
    [IO.File]::Copy("$p8/docker/php85/Dockerfile","$target/docker/Dockerfile",$true)
    Assert-Rejected { Invoke-TransitionTest @begin } 'Unrecognized P9 runtime'
    [IO.File]::Copy("$root/docker/Dockerfile","$target/docker/Dockerfile",$true)
    foreach ($case in @(
        @('v2board-p9:php85','v2board-upgrade:php85','P9 PHP image'),
        @('name: v2board-local','name: other','project name'),
        @('database:/var/lib/mysql','redis:/var/lib/mysql','data volume'),
        @('external: true','external: false','data volume'),
        @('service_completed_successfully','service_started','P9 preparation'),
        @('stop_signal: SIGTERM','stop_signal: SIGQUIT','writer lifecycle'),
        @('stop_grace_period: 100s','stop_grace_period: 5s','writer lifecycle'),
        @('local-runtime.sh','unknown.sh','P9 entrypoint'),
        @('vendor9','vendor85','P9 volume'),
        @('nocopy: true','nocopy: false','P9 volume'),
        @('source: bootstrap9','source: views9','distinct')
    )) {
        [IO.File]::WriteAllText("$target/compose.yaml",$yaml.Replace($case[0],$case[1]))
        Assert-Rejected { Invoke-TransitionTest @begin } $case[2]
    }
    [IO.File]::WriteAllText("$target/compose.yaml",$yaml)
    # Simulate another process holding the project lock on a separate thread.
    $lock = [PowerShell]::Create()
    $signal = [Threading.ManualResetEventSlim]::new()
    $release = [Threading.ManualResetEventSlim]::new()
    try {
        $null = $lock.AddScript({
            param($started,$finish)
            $m = [Threading.Mutex]::new($false,'Global\V2Board.P9.v2board-local')
            if (!$m.WaitOne(0)) { throw 'Already locked' }
            try { $started.Set(); $null = $finish.Wait(20000) }
            finally { $m.ReleaseMutex(); $m.Dispose() }
        }).AddArgument($signal).AddArgument($release)
        $task = $lock.BeginInvoke()
        if (!$signal.Wait(5000)) { throw 'Lock test could not start.' }
        Assert-Rejected { Invoke-TransitionTest @begin } 'already running'
    } finally {
        $release.Set()
        $null = $lock.EndInvoke($task)
        $lock.Dispose()
        $signal.Dispose()
        $release.Dispose()
    }
    Assert-Result (Get-ChildItem -Force -LiteralPath $state | Measure-Object).Count 0 'no journal on rejection'

    Assert-Result (Invoke-TransitionTest @begin).Phase 'Prepared' 'prepared'
    $before = Get-TestInventory
    Assert-Result (Invoke-TransitionTest @begin).Phase 'Prepared' 'repeat prepare'
    Assert-Rejected { Invoke-TransitionTest -Action Resume -StateDirectory $state } 'P8 preserved'
    Assert-Result (Get-TestInventory) $before 'P8 unchanged'
    $contents = Get-Content -Raw -LiteralPath "$state/transition.json"
    Assert-Result $contents.Contains('private-fixture-password') $false 'secret excluded'
    [IO.File]::WriteAllText("$source/.env",$dotenv + 'CHANGED=1')
    Assert-Rejected { Invoke-TransitionTest -StateDirectory $state -Action Resume } 'invalid transition record'
    [IO.File]::WriteAllText("$source/.env",$dotenv)
    Set-TestRoot $target
    [IO.Directory]::Move("$source/docker/php85","$scratch/saved-php85")
    Assert-Result (Invoke-TransitionTest).Installation 'P9-pending-override' 'retired path absent'
    [IO.File]::WriteAllText("$source/compose.yaml",$yaml + '# different candidate')
    Assert-Rejected { Invoke-TransitionTest -StateDirectory $state -Action Resume } 'does not match the candidate'
    [IO.File]::WriteAllText("$source/compose.yaml",$yaml)
    $volumeDate = '2026-01-02T00:00:00Z'
    Assert-Rejected { Invoke-TransitionTest -StateDirectory $state -Action Resume } 'volumes changed'
    $volumeDate = '2026-01-01T00:00:00Z'
    [IO.File]::WriteAllText($override,$custom)
    Assert-Rejected { Invoke-TransitionTest -StateDirectory $state -Action Resume } 'Custom override'
    [IO.File]::WriteAllText($override,$crlf)
    Set-TestPhase $state 'Retiring'
    Assert-Result (Invoke-TransitionTest -StateDirectory $state -Action Resume).Phase 'Ready' 'resume before move'
    Assert-Result (Test-Path -LiteralPath $override) $false 'retired'
    Assert-Result ([IO.File]::ReadAllText("$state/override.retired")) $crlf 'exact backup'
    Set-TestPhase $state 'Retiring'
    Assert-Result (Invoke-TransitionTest -StateDirectory $state -Action Resume).Phase 'Ready' 'resume after move'
    $before = Get-TestInventory
    Assert-Result (Invoke-TransitionTest -StateDirectory $state -Action Resume).Installation 'P9-Laravel13' 'ready again'
    Assert-Rejected { Invoke-TransitionTest -StateDirectory $state -Action Rollback } 'Restore the pinned P8 code'
    Assert-Result (Get-TestInventory) $before 'ready and incorrect rollback do not write'
    [IO.Directory]::Move("$scratch/saved-php85","$source/docker/php85")
    Set-TestRoot $p8
    [IO.File]::WriteAllText($override,$custom)
    Assert-Rejected { Invoke-TransitionTest -StateDirectory $state -Action Rollback } 'Custom override'
    Assert-Result ([IO.File]::ReadAllText($override)) $custom 'rollback kept custom file'
    [IO.File]::Move($override,"$scratch/custom")
    Assert-Result (Invoke-TransitionTest -StateDirectory $state -Action Rollback).Phase 'RolledBack' 'rollback'
    Assert-Result ([IO.File]::ReadAllText($override)) $crlf 'preserved original bytes'
    Set-TestPhase $state 'Restoring'
    Assert-Result (Invoke-TransitionTest -StateDirectory $state -Action Rollback).Phase 'RolledBack' 'resume rollback after move'
    $before = Get-TestInventory
    Assert-Result (Invoke-TransitionTest -StateDirectory $state -Action Rollback).Installation 'P8-Laravel13' 'repeat rollback'
    Assert-Result (Get-TestInventory) $before 'idempotent rollback'
    # Normal P8.13 to P9 path and fallback to the byte-exact journal copy.
    $state = [IO.Directory]::CreateDirectory("$scratch/recovery13").FullName
    $begin.StateDirectory = $state
    Assert-Result (Invoke-TransitionTest @begin).Original 'P8-Laravel13' 'repeat with a fresh journal'
    Set-TestRoot $target
    Assert-Result (Invoke-TransitionTest -Action Resume -StateDirectory $state).Installation 'P9-Laravel13' 'normal transition'
    [IO.File]::Move("$state/override.retired","$scratch/lost")
    Set-TestRoot $p8
    $savedJournal = [IO.File]::ReadAllText("$state/transition.json")
    $bad = $savedJournal | ConvertFrom-Json -AsHashtable
    $bad.Override = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($custom))
    [IO.File]::WriteAllText("$state/transition.json",($bad | ConvertTo-Json))
    Assert-Rejected { Invoke-TransitionTest -Action Rollback -StateDirectory $state } 'invalid transition record'
    Assert-Result (Test-Path -LiteralPath $override) $false 'invalid backup was not written'
    [IO.File]::WriteAllText("$state/transition.json",$savedJournal)
    Assert-Result (Invoke-TransitionTest -Action Rollback -StateDirectory $state).Phase 'RolledBack' 'journal recovery'
    Assert-Result ([IO.File]::ReadAllText($override)) $crlf 'journal restored original bytes'
    [IO.File]::Move($override,"$scratch/saved")
    $state = [IO.Directory]::CreateDirectory("$scratch/recovery8").FullName
    $begin.StateDirectory = $state
    Assert-Result (Invoke-TransitionTest @begin).Original 'P8-Laravel8' 'P8 without override'
    Set-TestRoot $target
    Assert-Result (Invoke-TransitionTest -Action Resume -StateDirectory $state).Phase 'Ready' 'P8 to P9 without override'
    Set-TestRoot $p8
    Assert-Result (Invoke-TransitionTest -Action Rollback -StateDirectory $state).Installation 'P8-Laravel8' 'back to P8 without override'
    Assert-Result (Test-Path -LiteralPath $override) $false 'no new override'
    Assert-Result ([IO.File]::ReadAllText("$source/.env")) $dotenv 'environment preserved'
    Write-Output "Passed $checks local transition checks."
} finally {
    $item = Get-Item -LiteralPath $scratch
    $temp = [IO.Path]::TrimEndingDirectorySeparator([IO.Path]::GetFullPath([IO.Path]::GetTempPath()))
    if ($item.Parent.FullName -eq $temp -and $item.Name.StartsWith('v2board-p91-') -and !$item.LinkType) {
        Remove-Item -LiteralPath $item.FullName -Recurse -Force
    }
}
