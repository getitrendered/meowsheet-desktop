param(
    [Parameter(Mandatory)][string]$NodePath,
    [Parameter(Mandatory)][string]$NodeLicensePath,
    [Parameter(Mandatory)][string]$WebViewSdkPath,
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
$desktop = Split-Path $app
$sdk = (Resolve-Path $WebViewSdkPath).Path
$files = @('billing.js','bootstrap.cjs','events.js','index.html','logo.png','operations.js','server.cjs','studio.js','style.css','update.cjs','version.json')
foreach ($name in $files) {
    Copy-Item -LiteralPath (Join-Path $root "app/$name") -Destination $app
}
Copy-Item -LiteralPath (Join-Path $root 'app/stickers') -Recurse -Destination $app
Copy-Item -LiteralPath $NodePath -Destination (Join-Path $app 'node.exe')
Copy-Item -LiteralPath $NodeLicensePath -Destination (Join-Path $app 'Node-LICENSE.txt')
foreach ($dll in @('Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll')) {
    Copy-Item -LiteralPath (Join-Path $sdk "lib/net462/$dll") -Destination $desktop
}
Copy-Item -LiteralPath (Join-Path $sdk 'runtimes/win-x64/native/WebView2Loader.dll') -Destination $desktop
Copy-Item -LiteralPath (Join-Path $sdk 'LICENSE.txt') -Destination (Join-Path $desktop 'WebView2-LICENSE.txt')
if ($SeedPath) { Copy-Item -LiteralPath $SeedPath -Destination (Join-Path $app 'studio.seed.json') }
if ($SupabasePath) { Copy-Item -LiteralPath $SupabasePath -Destination (Join-Path $app 'supabase.json') }
Copy-Item -LiteralPath (Join-Path $root 'README.md') -Destination (Join-Path $staging 'MeowSheet/README.md')
$compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
$launcher = Join-Path $staging 'MeowSheet/MeowSheet.exe'
$icon = Join-Path $PSScriptRoot 'MeowSheet.ico'
$manifest = Join-Path $PSScriptRoot 'MeowSheet.manifest'
Copy-Item -LiteralPath $icon -Destination (Join-Path $desktop 'MeowSheet.Brand.ico')
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'MeowSheet.exe.config') -Destination $desktop
& $compiler /nologo /target:winexe /platform:x64 "/out:$launcher" "/win32icon:$icon" "/win32manifest:$manifest" /r:System.Windows.Forms.dll /r:System.Drawing.dll `
    "/r:$desktop/Microsoft.Web.WebView2.Core.dll" "/r:$desktop/Microsoft.Web.WebView2.WinForms.dll" (Join-Path $PSScriptRoot 'Launcher.cs')
if ($LASTEXITCODE) { throw 'Windows launcher build failed.' }
tar.exe -a -c -f $Destination -C $staging 'MeowSheet'
if ($LASTEXITCODE) { throw 'Windows package build failed.' }
Write-Output $Destination
