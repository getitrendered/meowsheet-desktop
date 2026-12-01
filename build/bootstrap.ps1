param(
    [Parameter(Mandatory)][string]$NodePath,
    [Parameter(Mandatory)][string]$NodeLicensePath,
    [string]$SeedPath,
    [string]$SupabasePath,
    [string]$Destination = (Join-Path $PSScriptRoot '../release/MeowSheet-Windows.zip')
)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$Destination = [IO.Path]::GetFullPath($Destination)
$staging = Join-Path $root ('release/bootstrap-' + [Guid]::NewGuid().ToString('N'))
$app = Join-Path $staging 'MeowSheet/app'
New-Item -ItemType Directory -Path $app -Force | Out-Null
$files = @('billing.js','bootstrap.cjs','events.js','index.html','operations.js','server.cjs','studio.js','style.css','update.cjs','version.json')
foreach ($name in $files) {
    Copy-Item -LiteralPath (Join-Path $root "app/$name") -Destination $app
}
Copy-Item -LiteralPath $NodePath -Destination (Join-Path $app 'node.exe')
Copy-Item -LiteralPath $NodeLicensePath -Destination (Join-Path $app 'Node-LICENSE.txt')
if ($SeedPath) { Copy-Item -LiteralPath $SeedPath -Destination (Join-Path $app 'studio.seed.json') }
if ($SupabasePath) { Copy-Item -LiteralPath $SupabasePath -Destination (Join-Path $app 'supabase.json') }
Copy-Item -LiteralPath (Join-Path $root 'README.md') -Destination (Join-Path $staging 'MeowSheet/README.md')
$compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
$launcher = Join-Path $staging 'MeowSheet/MeowSheet.exe'
$icon = Join-Path $PSScriptRoot 'MeowSheet.ico'
& $compiler /nologo /target:winexe "/out:$launcher" "/win32icon:$icon" /r:System.Windows.Forms.dll (Join-Path $PSScriptRoot 'Launcher.cs')
if ($LASTEXITCODE) { throw 'Windows launcher build failed.' }
tar.exe -a -c -f $Destination -C $staging 'MeowSheet'
if ($LASTEXITCODE) { throw 'Windows package build failed.' }
Write-Output $Destination
