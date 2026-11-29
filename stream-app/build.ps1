# Builds dist\Sela-vagon.zip: portable Sela.exe for upload to Vagon Streams.
# (@electron/packager hangs while unzipping on Node 26, so assemble it directly.)
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
$version = (Get-Content node_modules\electron\package.json | ConvertFrom-Json).version
$zip = Get-ChildItem "$env:LOCALAPPDATA\electron\Cache" -Recurse -Filter "electron-v$version-win32-x64.zip" | Select-Object -First 1
if (-not $zip) { npx @electron/get --version $version --platform win32 --arch x64 | Out-Null; $zip = Get-ChildItem "$env:LOCALAPPDATA\electron\Cache" -Recurse -Filter "electron-v$version-win32-x64.zip" | Select-Object -First 1 }
Remove-Item dist -Recurse -Force -ErrorAction SilentlyContinue
Expand-Archive $zip.FullName -DestinationPath dist\Sela
Remove-Item dist\Sela\resources\default_app.asar -ErrorAction SilentlyContinue
New-Item -ItemType Directory dist\Sela\resources\app | Out-Null
Copy-Item main.js, package.json dist\Sela\resources\app\
Rename-Item dist\Sela\electron.exe Sela.exe
Compress-Archive -Path dist\Sela\* -DestinationPath dist\Sela-vagon.zip -Force
Write-Host "Built dist\Sela-vagon.zip"
