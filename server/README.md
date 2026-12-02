# Schulweite Highscore-API (Option B – geplant fuer das naechste Schuljahr)

> **Aktueller Status:** Im laufenden Schuljahr nutzt die App **Option A (Firebase / Firestore)** mit gehaerteten Sicherheitsregeln (`firestore.rules`). Dieser Ordner (`worker.ts`, `schema.sql`, `wrangler.toml.example`) bleibt bewusst als vorbereitete Grundlage fuer den Umstieg auf **Option B (Cloudflare Worker + D1)** im kommenden Schuljahr im Repository.

## Geplante Anpassungen vor Inbetriebnahme von Option B

Vor dem Produktivgang muessen folgende Punkte aus dem Sicherheits-Audit umgesetzt werden:

1. **Authentifizierung & Missbrauchsschutz:**
   - Schreibendpunkt `POST /scores` mit signiertem Schul-Token / HMAC oder Session-Token absichern und Rate-Limiting aktivieren.
   - Separater geschuetzter Lehrer-Endpunkt (z. B. `GET /scores?includePrivate=1` mit `Authorization: Bearer <TEACHER_SECRET>`).
   - `ALLOWED_ORIGIN` verpflichtend setzen (keinen `"*"`-Fallback in Produktion).
2. **Schema-Erweiterung (`schema.sql`):**
   - Spalten fuer `is_public`, `completed_games`, `stern1`, `stern2`, `stern3`, `rahmen_b`, `rahmen_s`, `rahmen_g` ergaenzen.
   - Serverseitige Obergrenzen (`score <= 65000`, Feldlaengen, gueltiger ISO-8601-Timestamp) erzwingen und Sterne/Rahmen/Spiele monoton per SQL mergen.
3. **Datenschutz (DSGVO) & Frontend-Kompatibilitaet:**
   - Oeffentlicher Endpunkt `GET /scores` liefert nur Vorname, Klasse, Score, Sterne, Rahmen und Hintergrund (keine Nachnamen).
   - `studentId` (bzw. ein eigenes `isMe`-Kennzeichen) im Response-Format an `src/game/leaderboard.ts` angleichen.
4. **Umgebungen:**
   - Getrennte D1-Datenbanken fuer Produktion (`main`) und Test (`/Einmaleins/test/`) ueber `VITE_LEADERBOARD_URL` in `.github/workflows/deploy.yml`.
