<#
.SYNOPSIS
  Entfernt tote Altlasten, defekte Platzhalterdateien und ungenutzte Duplikate im Einmaleins-Repository
  und verschiebt Anweisung.pdf nach docs/Anweisung.pdf.

.EXAMPLE
  # Vorschau (loescht nichts):
  pwsh -File scripts/cleanup-legacy.ps1 -WhatIf

  # Tatsaechlich ausfuehren:
  pwsh -File scripts/cleanup-legacy.ps1
#>
[CmdletBinding(SupportsShouldProcess = $true)]
param()

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")

$PathsToRemove = @(
  "vite.config.mjs",
  "src/main.ts.bak-for-animation-fix",
  "public/space-background-original.jpg",
  "public/space-background-original.png",
  "public/space-background-copy.txt",
  "public/space-bg",
  "public/space-background.svg",
  "public/space-background.webp",
  "public/space-bg.svg",
  "public/Tablet.png",
  "public/Tablet2.png",
  "public/header-statuses.js",
  "public/start-class-mascot.css",
  "public/start-class-mascot.js"
)

Write-Host "Repository: $RepoRoot" -ForegroundColor Cyan

foreach ($relPath in $PathsToRemove) {
  $fullPath = Join-Path $RepoRoot $relPath
  if (Test-Path -LiteralPath $fullPath) {
    if ($PSCmdlet.ShouldProcess($relPath, "Entfernen")) {
      Remove-Item -LiteralPath $fullPath -Recurse -Force
      Write-Host "  [entfernt] $relPath" -ForegroundColor Green
    }
  } else {
    Write-Host "  [nicht vorhanden] $relPath" -ForegroundColor DarkGray
  }
}

$OldPdf = Join-Path $RepoRoot "Anweisung.pdf"
$DocsDir = Join-Path $RepoRoot "docs"
$NewPdf = Join-Path $DocsDir "Anweisung.pdf"

if (Test-Path -LiteralPath $OldPdf) {
  if ($PSCmdlet.ShouldProcess("Anweisung.pdf -> docs/Anweisung.pdf", "Verschieben")) {
    if (-not (Test-Path -LiteralPath $DocsDir)) {
      New-Item -ItemType Directory -Path $DocsDir | Out-Null
    }
    Move-Item -LiteralPath $OldPdf -Destination $NewPdf -Force
    Write-Host "  [verschoben] Anweisung.pdf -> docs/Anweisung.pdf" -ForegroundColor Green
  }
} else {
  Write-Host "  [nicht vorhanden] Anweisung.pdf" -ForegroundColor DarkGray
}

Write-Host "`nFertig. Bitte anschliessend 'git status', 'npm test' und 'npm run build' pruefen." -ForegroundColor Cyan
