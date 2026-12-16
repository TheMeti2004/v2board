#requires -Version 7.4
# Local Windows development only. No command in this script imports into the source database.
[CmdletBinding(DefaultParameterSetName = 'Create')]
param(
    [Parameter(ParameterSetName = 'Create')]
    [string] $Directory = (Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'V2Board/Backups'),
    [Parameter(Mandatory, ParameterSetName = 'Check')]
    [string] $Verify
)

$ErrorActionPreference = 'Stop'
if (!$IsWindows) { throw 'This backup uses Windows DPAPI.' }
$scope = [Security.Cryptography.DataProtectionScope]::CurrentUser
$root = [IO.Path]::GetFullPath("$PSScriptRoot/..")

# Use binary streams for SQL. Keep passwords in the container environment and
# avoid passing SQL (including error output containing row values) to the console.
function Invoke-LocalDockerBytes {
    param([string[]] $Arguments, [byte[]] $StdinBytes, [string] $ScratchPassword)
    $start = [Diagnostics.ProcessStartInfo]::new('docker')
    $start.WorkingDirectory = $root
    $start.UseShellExecute = $false
    $start.CreateNoWindow = $true
    $start.RedirectStandardInput = $true
    $start.RedirectStandardOutput = $true
    $start.RedirectStandardError = $true
    foreach ($arg in $Arguments) { $start.ArgumentList.Add($arg) }
    if ($ScratchPassword) { $start.Environment['MYSQL_PASSWORD'] = $ScratchPassword }
    $buffer = [IO.MemoryStream]::new()
    $process = [Diagnostics.Process]::Start($start)
    try {
        $errors = $process.StandardError.ReadToEndAsync()
        $read = $process.StandardOutput.BaseStream.CopyToAsync($buffer)
        if ($StdinBytes) { $process.StandardInput.BaseStream.Write($StdinBytes) }
        $process.StandardInput.Close()
        $process.WaitForExit()
        $read.GetAwaiter().GetResult() | Out-Null
        $errors.GetAwaiter().GetResult() | Out-Null
        if ($process.ExitCode -ne 0) { throw "Docker $($Arguments[0]) failed ($($process.ExitCode))." }
        return ,$buffer.ToArray()
    } finally {
        $process.Dispose()
        $buffer.Dispose()
    }
}

function Add-LocalSnapshotEntry($Zip, [string] $Name, [byte[]] $Bytes) {
    $stream = $Zip.CreateEntry($Name).Open()
    try { $stream.Write($Bytes) } finally { $stream.Dispose() }
}

$dump = 'export MYSQL_PWD="$MYSQL_PASSWORD"; exec mysqldump --user="$MYSQL_USER" --single-transaction --quick --order-by-primary --no-tablespaces --set-gtid-purged=OFF --hex-blob --skip-comments --skip-add-drop-table --skip-add-locks --skip-extended-insert --default-character-set=utf8mb4 "$MYSQL_DATABASE"'
$image = 'mysql:8.4'
if ($PSCmdlet.ParameterSetName -eq 'Create') {
    $Directory = [IO.Path]::GetFullPath($Directory, $PWD.Path)
    $relative = [IO.Path]::GetRelativePath($root, $Directory)
    if (![IO.Path]::IsPathRooted($relative) -and $relative -ne '..' -and !$relative.StartsWith('..\')) {
        throw 'Use a private directory outside the checkout.'
    }
    if ((Get-Item -Force -LiteralPath "$root/.env").LinkType) { throw 'Expected a local .env file.' }
    $revision = git -C $root rev-parse --verify HEAD
    if ($LASTEXITCODE -ne 0) { throw 'No Git revision.' }
    $source = @('compose','-p','v2board-local','-f','compose.yaml','exec','-T','mysql','sh','-ec')
    $sql = Invoke-LocalDockerBytes ($source + $dump)
    if (!$sql.Length) { throw 'Empty database dump.' }
    $memory = [IO.MemoryStream]::new()
    try {
        $zip = [IO.Compression.ZipArchive]::new($memory, 'Create', $true)
        try {
            Add-LocalSnapshotEntry $zip 'revision.txt' ([Text.Encoding]::ASCII.GetBytes($revision))
            Add-LocalSnapshotEntry $zip 'database.sql' $sql
            Add-LocalSnapshotEntry $zip '.env' ([IO.File]::ReadAllBytes("$root/.env"))
            $paths = @('config/v2board.php','config/theme/*.php','storage/*.key',
                       'public/assets/admin/custom.css','public/theme/default/assets/custom.css',
                       'public/theme/default/assets/custom.js')
            foreach ($pattern in $paths) {
                if (!(Test-Path -Path "$root/$pattern" -PathType Leaf)) { continue }
                foreach ($item in (Get-ChildItem -Path "$root/$pattern" -File -Force)) {
                    if ($item.LinkType) { throw 'Linked settings require a separate backup.' }
                    $relative = [IO.Path]::GetRelativePath($root, $item.FullName).Replace('\','/')
                    Add-LocalSnapshotEntry $zip $relative ([IO.File]::ReadAllBytes($item.FullName))
                }
            }
        } finally { $zip.Dispose() }
        $payload = $memory.ToArray()
        $encrypted = [Security.Cryptography.ProtectedData]::Protect($payload, $null, $scope)
    } finally { $memory.Dispose() }
    [IO.Directory]::CreateDirectory($Directory) | Out-Null
    $Verify = Join-Path $Directory ("v2board-" + (Get-Date -Format 'yyyyMMdd-HHmmss-fff') + '.zip.dpapi')
    $stream = [IO.File]::Open($Verify, 'CreateNew', 'Write', 'None')
    try { $stream.Write($encrypted) } finally { $stream.Dispose() }
    Write-Output "Encrypted snapshot saved to $Verify"
}

# Verify the bytes actually read back from disk, even on the first run.
$Verify = (Resolve-Path -LiteralPath $Verify).ProviderPath
$plain = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($Verify), $null, $scope)
if ($PSCmdlet.ParameterSetName -eq 'Create' -and
    ![Security.Cryptography.CryptographicOperations]::FixedTimeEquals($payload, $plain)) {
    throw 'Archive readback mismatch.'
}
$zip = [IO.Compression.ZipArchive]::new([IO.MemoryStream]::new($plain), 'Read')
try {
    if (!$zip.GetEntry('.env').Length -or !$zip.GetEntry('revision.txt').Length) { throw 'Missing settings or revision.' }
    $reader = [IO.StreamReader]::new($zip.GetEntry('.env').Open())
    try {
        if ($reader.ReadToEnd() -notmatch '(?m)^APP_KEY=base64:[A-Za-z0-9+/]{43}=\s*$') {
            throw 'Expected an application key generated by docker/setup.ps1.'
        }
    } finally { $reader.Dispose() }
    $buffer = [IO.MemoryStream]::new()
    try {
        $zip.GetEntry('database.sql').Open().CopyTo($buffer)
        $savedSql = $buffer.ToArray()
    } finally { $buffer.Dispose() }
    $settings = $zip.Entries.Count - 2
} finally { $zip.Dispose() }
if (!$savedSql.Length) { throw 'No SQL in archive.' }

# No network, host ports or persistent database volume. Only the ID returned by
# this docker run is ever passed to the import and cleanup commands.
$run = @('run','--rm','--detach','--pull','never','--network','none','--log-driver','none',
         '--tmpfs','/var/lib/mysql','-e','MYSQL_RANDOM_ROOT_PASSWORD=yes','-e','MYSQL_DATABASE=restore_test',
         '-e','MYSQL_USER=restore_test','-e','MYSQL_PASSWORD',$image)
$password = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(24))
$id = [Text.Encoding]::ASCII.GetString((Invoke-LocalDockerBytes $run -ScratchPassword $password)).Trim()
if ($id -notmatch '^[0-9a-f]{64}$') { throw 'No isolated MySQL container ID.' }
try {
    $exec = @('exec','-i',$id,'sh','-ec')
    $mysql = 'export MYSQL_PWD="$MYSQL_PASSWORD"; exec mysql --protocol=tcp -h127.0.0.1 --user="$MYSQL_USER" --default-character-set=utf8mb4 "$MYSQL_DATABASE"'
    $ready = 'for i in $(seq 1 90); do if mysqladmin --protocol=tcp -h127.0.0.1 ping --silent >/dev/null 2>&1; then exit 0; fi; sleep 1; done; exit 1'
    Invoke-LocalDockerBytes ($exec + $ready) | Out-Null
    Invoke-LocalDockerBytes ($exec + $mysql) -StdinBytes $savedSql | Out-Null
    $restored = Invoke-LocalDockerBytes ($exec + $dump)
    if (![Security.Cryptography.CryptographicOperations]::FixedTimeEquals($savedSql, $restored)) {
        throw 'Restored schema or data differs from the original dump.'
    }
    $tables = [Text.Encoding]::ASCII.GetString((Invoke-LocalDockerBytes ($exec + ($mysql + ' -N -B -e "SHOW TABLES"'))))
    if ($tables -notmatch '(?m)^v2_order$' -or $tables -notmatch '(?m)^v2_user$') { throw 'Expected a V2Board database.' }
    Write-Output "Verified $($tables.Trim().Split([char]10).Count) tables and $settings settings files."
} finally {
    Invoke-LocalDockerBytes @('stop','--time','5',$id) | Out-Null
}
