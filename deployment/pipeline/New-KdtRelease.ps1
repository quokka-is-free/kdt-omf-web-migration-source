[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidatePattern('^[a-f0-9]{40}$')][string]$ReleaseId,
    [Parameter(Mandatory)][string]$OutputDirectory,
    [string]$AppFileList,
    [string]$RepositoryRoot = (Join-Path $PSScriptRoot '../..')
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$webRoot = Get-Item -LiteralPath (Join-Path $RepositoryRoot 'j112-web')
if (-not $webRoot.PSIsContainer -or ($webRoot.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    throw 'Expected an ordinary j112-web directory.'
}
$allowedName = '^(?:[a-z0-9][a-z0-9-]*\.(?:mjs|css|html)|modern-toolbar-icons\.svg)$'
if ($AppFileList) {
    $approved = @(Get-Content -LiteralPath $AppFileList -Encoding UTF8)
    if (-not $approved.Count -or @($approved | Where-Object { $_ -cnotmatch $allowedName }).Count -or
        @($approved | Group-Object | Where-Object Count -gt 1).Count) {
        throw 'The approved app file list may contain only unique app asset names.'
    }
    $code = @(foreach ($name in $approved) {
        $file = Get-Item -LiteralPath (Join-Path $webRoot.FullName $name)
        if ($file.PSIsContainer -or $name -cne $file.Name) { throw "Expected a regular asset named $name." }
        $file
    })
    $requiredAssets = @('j112.css','modern-toolbar-icons.svg')
} else {
    $code = @(Get-ChildItem -LiteralPath $webRoot.FullName -File | Where-Object { $_.Name -cmatch $allowedName } | Sort-Object Name)
    $requiredAssets = @('serve.mjs','lab-auth.mjs','login.html','j112.css','modern-toolbar-icons.svg')
}
$names = @($code | ForEach-Object Name)
foreach ($name in $requiredAssets) {
    if ($name -cnotin $names) { throw "The app release requires $name." }
}

$resolvedOut = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputDirectory)
$rootPath = $webRoot.FullName.TrimEnd([IO.Path]::DirectorySeparatorChar)
if ($resolvedOut -eq $rootPath -or $resolvedOut.StartsWith($rootPath + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Build outputs must be outside j112-web.'
}
[void][IO.Directory]::CreateDirectory($resolvedOut)
$archivePath = Join-Path $resolvedOut 'kdt-release.zip'
$checksumPath = Join-Path $resolvedOut 'kdt-release.sha256'
if ([IO.File]::Exists($archivePath) -or [IO.File]::Exists($checksumPath)) {
    throw 'The output directory already contains a KDT release. Use a fresh directory.'
}
$stagedArchive = Join-Path $resolvedOut ('.kdt-release-' + [guid]::NewGuid().ToString('N') + '.tmp')
$stagedChecksum = "$stagedArchive.sha256"
$encoder = [Text.UTF8Encoding]::new($false)
$hash = [Security.Cryptography.SHA256]::Create()
$entryTime = [DateTimeOffset]::new(2000,1,1,0,0,0,[TimeSpan]::Zero)

function Add-ReleaseEntry([IO.Compression.ZipArchive]$Archive, [string]$Name, [byte[]]$Bytes) {
    $entry = $Archive.CreateEntry($Name, [IO.Compression.CompressionLevel]::Optimal)
    $entry.LastWriteTime = $entryTime
    $stream = $entry.Open()
    try { $stream.Write($Bytes, 0, $Bytes.Length) } finally { $stream.Dispose() }
}

try {
    $archive = [IO.Compression.ZipFile]::Open($stagedArchive,[IO.Compression.ZipArchiveMode]::Create)
    try {
        $payload = @(foreach ($file in $code) {
            if (($file.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $file.Length -gt 8MB) {
                throw "Unexpected app file $($file.Name)."
            }
            $data = [IO.File]::ReadAllBytes($file.FullName)
            $digest = [BitConverter]::ToString($hash.ComputeHash($data)).Replace('-','').ToLowerInvariant()
            Add-ReleaseEntry $archive ('j112-web/' + $file.Name) $data
            [ordered]@{ path = $file.Name; sha256 = $digest }
        })
        $manifest = [ordered]@{ schemaVersion = 1; releaseId = $ReleaseId.ToLowerInvariant(); files = $payload }
        Add-ReleaseEntry $archive 'release.json' ($encoder.GetBytes(($manifest | ConvertTo-Json -Depth 4 -Compress)))
    } finally {
        $archive.Dispose()
    }

    $verification = [IO.Compression.ZipFile]::OpenRead($stagedArchive)
    try {
        if ($verification.Entries.Count -ne $payload.Count + 1) { throw 'Archive entry count mismatch.' }
        foreach ($file in $payload) {
            $stream = $verification.GetEntry('j112-web/' + $file.path).Open()
            try { $digest = [BitConverter]::ToString($hash.ComputeHash($stream)).Replace('-','') }
            finally { $stream.Dispose() }
            if ($digest -ne $file.sha256) { throw "Archive content mismatch for $($file.path)." }
        }
    } finally {
        $verification.Dispose()
    }

    $digest = (Get-FileHash -LiteralPath $stagedArchive -Algorithm SHA256).Hash.ToLowerInvariant()
    [IO.File]::WriteAllText($stagedChecksum,($digest + [Environment]::NewLine),$encoder)
    [IO.File]::Move($stagedChecksum,$checksumPath)
    try { [IO.File]::Move($stagedArchive,$archivePath) }
    catch {
        [IO.File]::Delete($checksumPath)
        throw
    }
    [pscustomobject]@{ ReleaseId=$ReleaseId; Files=$payload.Count; SHA256=$digest; Archive=$archivePath }
} finally {
    $hash.Dispose()
    foreach ($temp in @($stagedArchive,$stagedChecksum)) {
        if ([IO.File]::Exists($temp)) { [IO.File]::Delete($temp) }
    }
}
