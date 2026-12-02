#!/usr/bin/env python3
"""
Asset-Optimierung fuer Einmaleins (Schul-WLAN / iPad).
Skaliert alle 48 aktiven PNG-Assets in public/ auf 2x-Retina-Zielgroessen
und konvertiert sie verlustarm nach WebP (~74 MB -> ~2-4 MB).

Voraussetzung:
  pip install pillow

Typischer Ablauf:
  1. Vorschau ohne Aenderungen:
       python scripts/optimize_assets.py --dry-run
  2. WebP-Dateien erzeugen (Original-PNGs bleiben zunaechst erhalten):
       python scripts/optimize_assets.py
  3. Code-Referenzen auf .webp umstellen & Original-PNGs nach _backup_original_pngs/ verschieben:
       python scripts/optimize_assets.py --switch-code
  4. Tests & Build pruefen:
       npm test && npm run build
"""

from __future__ import annotations

import argparse
import re
import shutil
import sys
from pathlib import Path

try:
    from PIL import Image
except ImportError:
    print(
        "Fehler: Das Python-Paket 'Pillow' fehlt.\n"
        "Bitte einmal installieren mit:\n"
        "  pip install pillow",
        file=sys.stderr,
    )
    sys.exit(1)

# Zielgroessen (max. Kantenlaenge in px fuer 2x Retina auf iPad) + WebP-Qualitaet
FULLSCREEN_ASSETS = {
    "Background.png": (1920, 82),
    "Ladebildschirm.png": (1920, 82),
    "Querformathinweis.png": (1920, 82),
}

UI_LARGE_ASSETS = {
    "Tablet3.png": (1280, 85),
    "Alien.png": (768, 84),
    **{f"M{i}.png": (768, 84) for i in range(1, 17)},
}

TILE_ASSETS = {
    **{f"P{i}.png": (256, 85) for i in range(1, 17)},
    "10.png": (256, 82),
    "50.png": (256, 82),
    "100.png": (256, 82),
    "200.png": (256, 82),
    "10000.png": (256, 82),
    "RahmenB.png": (256, 88),
    "RahmenS.png": (256, 88),
    "RahmenG.png": (256, 88),
}

ICON_ASSETS = {
    "Stern1.png": (128, 88),
    "Stern2.png": (128, 88),
    "Stern3.png": (128, 88),
}

ALL_TARGET_ASSETS: dict[str, tuple[int, int]] = {
    **FULLSCREEN_ASSETS,
    **UI_LARGE_ASSETS,
    **TILE_ASSETS,
    **ICON_ASSETS,
}

# Exakte Liste der Dateien, in denen .png-Referenzen auf .webp umgestellt werden
CODE_FILES_TO_UPDATE = [
    "index.html",
    "highscore.html",
    "src/main.ts",
    "src/startupImages.ts",
    "src/game/highscore.ts",
    "src/game/highscoreFlow.ts",
    "src/game/leaderboard.ts",
    "src/public-highscore.ts",
    "public/space-theme.css",
    "public/game-layout-tweaks.css",
    "public/result-screen-tweaks.css",
    "public/result-screen-tweaks-base.css",
    "public/game-feedback.js",
    "public/highscore-demo.html",
    "tests/startupImages.test.ts",
]

CACHE_FILES_TO_BUMP = [
    "public/sw.js",
    "src/startupImages.ts",
]


def format_mb(num_bytes: int) -> str:
    return f"{num_bytes / (1024 * 1024):.2f} MB"


def convert_png_to_webp(
    src_path: Path, dst_path: Path, max_dim: int, quality: int, dry_run: bool
) -> tuple[int, int]:
    orig_size = src_path.stat().st_size
    if dry_run:
        return orig_size, 0

    with Image.open(src_path) as img:
        has_alpha = img.mode in ("RGBA", "LA") or (
            img.mode == "P" and "transparency" in img.info
        )
        converted = img.convert("RGBA" if has_alpha else "RGB")

        w, h = converted.size
        if max(w, h) > max_dim:
            converted.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)

        converted.save(
            dst_path,
            format="WEBP",
            quality=quality,
            method=6,
            exact=False,
        )

    return orig_size, dst_path.stat().st_size


def update_code_references(repo_root: Path, dry_run: bool) -> None:
    print("\n--- Code-Referenzen auf .webp umstellen ---")
    png_pattern = re.compile(r"\.png(?=[\"'`\s\)])")

    for rel_path in CODE_FILES_TO_UPDATE:
        file_path = repo_root / rel_path
        if not file_path.exists():
            print(f"  [uebersprungen] {rel_path} nicht gefunden")
            continue

        original = file_path.read_text(encoding="utf-8")
        updated, count = png_pattern.subn(".webp", original)
        if count == 0:
            print(f"  [unveraendert]  {rel_path}")
            continue

        print(f"  [aktualisiert]  {rel_path} ({count} Referenzen)")
        if not dry_run:
            file_path.write_text(updated, encoding="utf-8")

    # Bild-Cache-Namen hochzaehlen, damit alte 74-MB-PNG-Caches auf iPads geloescht werden
    for rel_path in CACHE_FILES_TO_BUMP:
        file_path = repo_root / rel_path
        if not file_path.exists():
            continue
        original = file_path.read_text(encoding="utf-8")
        if "einmaleins-images-v1" in original:
            print(f"  [cache-bump]    {rel_path}: einmaleins-images-v1 -> einmaleins-images-v2")
            if not dry_run:
                file_path.write_text(
                    original.replace("einmaleins-images-v1", "einmaleins-images-v2"),
                    encoding="utf-8",
                )


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Skaliert und konvertiert aktive Einmaleins-PNGs nach WebP."
    )
    parser.add_argument(
        "--repo-root",
        type=Path,
        default=Path(__file__).resolve().parent.parent,
        help="Wurzelverzeichnis des Einmaleins-Repositories.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Nur pruefen und anzeigen, nichts schreiben oder verschieben.",
    )
    parser.add_argument(
        "--switch-code",
        action="store_true",
        help="Stellt Code-/CSS-/Test-Referenzen auf .webp um und verschiebt Original-PNGs ins Backup.",
    )
    parser.add_argument(
        "--keep-pngs",
        action="store_true",
        help="Original-PNGs auch bei --switch-code in public/ belassen.",
    )
    args = parser.parse_args()

    repo_root: Path = args.repo_root.resolve()
    public_dir = repo_root / "public"
    if not public_dir.is_dir():
        print(f"Fehler: public/-Ordner nicht gefunden unter {public_dir}", file=sys.stderr)
        return 1

    total_orig = 0
    total_webp = 0
    converted_pairs: list[tuple[Path, Path]] = []
    missing: list[str] = []

    print(f"Repository: {repo_root}")
    print(f"Modus:      {'DRY-RUN' if args.dry_run else 'LIVE'}")
    print("\n--- Bilder konvertieren ---")

    for filename, (max_dim, quality) in ALL_TARGET_ASSETS.items():
        src = public_dir / filename
        dst = public_dir / (Path(filename).stem + ".webp")

        if not src.exists():
            if dst.exists():
                print(f"  [bereits webp] {dst.name} ({dst.stat().st_size // 1024} KB)")
                continue
            missing.append(filename)
            print(f"  [FEHLT]        {filename}")
            continue

        orig_size, webp_size = convert_png_to_webp(
            src, dst, max_dim=max_dim, quality=quality, dry_run=args.dry_run
        )
        total_orig += orig_size
        total_webp += webp_size
        converted_pairs.append((src, dst))

        if args.dry_run:
            print(f"  [geplant]      {filename} ({orig_size // 1024} KB) -> {dst.name} (max {max_dim}px, q={quality})")
        else:
            saving = (1 - webp_size / orig_size) * 100 if orig_size else 0
            print(
                f"  [ok]           {filename} ({orig_size // 1024} KB) -> "
                f"{dst.name} ({webp_size // 1024} KB, -{saving:.1f}%)"
            )

    if missing:
        print(
            f"\nWarnung: {len(missing)} erwartete PNG-Dateien fehlen: {', '.join(missing)}",
            file=sys.stderr,
        )

    if total_orig > 0:
        if args.dry_run:
            print(f"\nGesamtgroesse Original-PNGs: {format_mb(total_orig)}")
        else:
            saving_total = (1 - total_webp / total_orig) * 100
            print(
                f"\nGesamt: {format_mb(total_orig)} -> {format_mb(total_webp)} "
                f"(-{saving_total:.1f}%)"
            )

    if args.switch_code:
        # Sicherheitspruefung: Im Live-Modus muessen alle Ziel-WebPs existieren
        if not args.dry_run:
            missing_webps = [
                Path(name).stem + ".webp"
                for name in ALL_TARGET_ASSETS
                if not (public_dir / (Path(name).stem + ".webp")).exists()
            ]
            if missing_webps:
                print(
                    "Abbruch vor Code-Umstellung: Folgende WebP-Dateien fehlen in public/: "
                    + ", ".join(missing_webps),
                    file=sys.stderr,
                )
                return 1

        update_code_references(repo_root, dry_run=args.dry_run)

        if not args.keep_pngs and converted_pairs:
            backup_dir = repo_root / "_backup_original_pngs"
            print(f"\n--- Original-PNGs verschieben nach {backup_dir.name}/ ---")
            if not args.dry_run:
                backup_dir.mkdir(exist_ok=True)
            for src, _ in converted_pairs:
                if not src.exists():
                    continue
                target = backup_dir / src.name
                print(f"  [move] {src.relative_to(repo_root)} -> {target.relative_to(repo_root)}")
                if not args.dry_run:
                    shutil.move(str(src), str(target))
            print(
                "\nHinweis: '_backup_original_pngs/' NICHT mit einchecken "
                "(nach erfolgreicher Pruefung loeschen oder in .gitignore aufnehmen)."
            )

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
