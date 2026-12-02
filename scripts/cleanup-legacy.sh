#!/usr/bin/env bash
set -euo pipefail

DRY_RUN=0
if [[ "${1:-}" == "--dry-run" ]]; then
  DRY_RUN=1
fi

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

PATHS_TO_REMOVE=(
  "vite.config.mjs"
  "src/main.ts.bak-for-animation-fix"
  "public/space-background-original.jpg"
  "public/space-background-original.png"
  "public/space-background-copy.txt"
  "public/space-bg"
  "public/space-background.svg"
  "public/space-background.webp"
  "public/space-bg.svg"
  "public/Tablet.png"
  "public/Tablet2.png"
  "public/header-statuses.js"
  "public/start-class-mascot.css"
  "public/start-class-mascot.js"
)

echo "Repository: $REPO_ROOT"
[[ $DRY_RUN -eq 1 ]] && echo "Modus: DRY-RUN (es wird nichts veraendert)"

for rel in "${PATHS_TO_REMOVE[@]}"; do
  if [[ -e "$rel" ]]; then
    if [[ $DRY_RUN -eq 1 ]]; then
      echo "  [geplant: entfernen] $rel"
    else
      rm -rf -- "$rel"
      echo "  [entfernt] $rel"
    fi
  else
    echo "  [nicht vorhanden] $rel"
  fi
done

if [[ -e "Anweisung.pdf" ]]; then
  if [[ $DRY_RUN -eq 1 ]]; then
    echo "  [geplant: verschieben] Anweisung.pdf -> docs/Anweisung.pdf"
  else
    mkdir -p docs
    mv "Anweisung.pdf" "docs/Anweisung.pdf"
    echo "  [verschoben] Anweisung.pdf -> docs/Anweisung.pdf"
  fi
fi

echo ""
echo "Fertig. Bitte anschliessend 'git status', 'npm test' und 'npm run build' pruefen."
