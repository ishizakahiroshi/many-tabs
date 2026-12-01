#Requires -Version 7
# Windows PowerShell 5.1 の Compress-Archive は ZIP の中のパスを \ 区切りで書く（ZIP の仕様は /）。
# 出荷する ZIP を作るので、/ で書く PowerShell 7 以降だけで動かす
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$manifestPath = Join-Path $root 'manifest.json'
$validateScript = Join-Path $PSScriptRoot 'validate-extension.ps1'

# 検査に落ちたまま ZIP を作らない。validate-extension.ps1 は失敗を exit 1 で返すが、
# & で呼んだ子スクリプトの exit は呼び出し元を止めないので、終了コードを自分で見る
if (-not (Test-Path -LiteralPath $validateScript -PathType Leaf)) {
  throw "validate-extension.ps1 is missing; refusing to package without validation: $validateScript"
}
$global:LASTEXITCODE = 0
& $validateScript
if ($LASTEXITCODE -ne 0) {
  throw "validate-extension failed (exit code $LASTEXITCODE)"
}

# Layer 4 gate: package するファイル群はすべて git 追跡対象なので、
# --all-tracked のスキャンがそのまま出荷物のゲートになる。
# --block で一致を exit 1 にし、リポジトリ直下で走らせる（呼び出し時の cwd に依らない）。
# コピーの前に走らせ、止まったときに staging へ中身を残さない
$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) {
  throw 'Node.js was not found; refusing to package without the secrets-scan gate.'
}
Push-Location -LiteralPath $root
try {
  & $node.Source (Join-Path $PSScriptRoot 'secrets-scan.mjs') '--all-tracked' '--block'
  $scanExit = $LASTEXITCODE
} finally {
  Pop-Location
}
if ($scanExit -ne 0) {
  throw "secrets-scan blocked packaging (exit code $scanExit)"
}

$manifest = Get-Content -Raw -LiteralPath $manifestPath | ConvertFrom-Json
$version = $manifest.version
$slug = 'many-tabs'

$distDir = Join-Path $root 'dist\release-assets'
$stagingDir = Join-Path $root "dist\staging\$slug"
$zipPath = Join-Path $distDir "$slug-v$version-webstore.zip"

if (Test-Path -LiteralPath $stagingDir) {
  Remove-Item -LiteralPath $stagingDir -Recurse -Force
}
New-Item -ItemType Directory -Force -Path $stagingDir, $distDir | Out-Null

$files = @(
  'manifest.json',
  'background.js',
  'rail.js',
  'rail-config.js',
  'sidepanel.html',
  'sidepanel.js',
  'styles.css',
  'search.html',
  'search.js',
  'search.css',
  'icons/icon16.png',
  'icons/icon32.png',
  'icons/icon48.png',
  'icons/icon128.png',
  'i18n/ja.js',
  'i18n/en.js',
  '_locales/ja/messages.json',
  '_locales/en/messages.json'
)

foreach ($file in $files) {
  $source = Join-Path $root $file
  if (-not (Test-Path -LiteralPath $source)) {
    throw "Required file missing: $file"
  }

  $target = Join-Path $stagingDir $file
  $targetDir = Split-Path -Parent $target
  New-Item -ItemType Directory -Force -Path $targetDir | Out-Null
  Copy-Item -LiteralPath $source -Destination $target -Force
}

if (Test-Path -LiteralPath $zipPath) {
  Remove-Item -LiteralPath $zipPath -Force
}

Compress-Archive -Path (Join-Path $stagingDir '*') -DestinationPath $zipPath -CompressionLevel Optimal

$hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $zipPath).Hash.ToLowerInvariant()
$sumsPath = Join-Path $distDir "SHA256SUMS-v$version.txt"
Set-Content -LiteralPath $sumsPath -Value "$hash  $(Split-Path -Leaf $zipPath)" -Encoding ASCII
Write-Host "Created: $zipPath"
Write-Host "SHA256:  $hash"
Write-Host "Sums:    $sumsPath"
