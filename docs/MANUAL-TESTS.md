# Manuelle Abnahmetests

Diese Liste ist für die Abnahme gedacht, sobald der aktuelle Stand auf GitHub Pages erreichbar ist.

## Browser-Abnahme

1. Startseite öffnen und prüfen, dass zunächst die Auswahl der vier Rechenarten (**Einmaleins ·**, **Addition +**, **Subtraktion −**, **Division :**) groß und gut lesbar erscheint.
2. Jede der vier Rechenarten einmal auswählen und prüfen, dass im nächsten Schritt Begrüßung, Profil, passendes Rechenzeichen, Name der Rechenart, der „Rechenart wechseln“-Button und beide Übungsmodi sichtbar sind.
3. Runde im Modus „Üben mit Highscore“ starten und prüfen, dass das Rechenzeichen im Aufgabenfeld korrekt dargestellt wird (`·`, `+`, `−` als echtes Minuszeichen, `:`).
4. Mehrere Aufgaben richtig lösen und prüfen, dass Punkte, Serie, Multiplikator, Zeit und Fortschritt aktualisiert werden.
5. Eine falsche Ziffer eingeben und prüfen, dass die Aufgabe als Fehler gewertet, die richtige Lösung angezeigt und die Serie zurückgesetzt wird.
6. Eine Aufgabe bewusst überspringen (nach falscher Eingabe abwarten) und prüfen, dass der Aufgabenfluss weiterläuft.
7. Stichprobe der Aufgabenlogik:
   - **Addition:** gleiche Aufgabenpaare wie im Einmaleins, korrekte Summe.
   - **Subtraktion:** in Level 1 stets das größere Ergebnis (`s − b = a`), in Level 2 das kleinere Ergebnis (`s − a = b`), in Level 3 beide gemischt.
   - **Division:** in Level 1 stets das größere Ergebnis (`p : b = a`), in Level 2 das kleinere Ergebnis (`p : a = b`), in Level 3 beide gemischt.
8. Ein Spiel bis zum Ende bzw. bis zum Zeitablauf spielen und prüfen, dass im Ergebnisbildschirm die richtige Rechenart, der persönliche Highscore dieser Rechenart sowie die Buttons „Nochmal spielen“ und „Rechenart wechseln“ erscheinen.
9. Über „Rechenart wechseln“ zurück zur Auswahl der vier Rechenarten wechseln und prüfen, dass die persönlichen Highscores der Rechenarten getrennt gespeichert werden (z. B. Rekord in Addition beeinflusst Einmaleins nicht).
10. Eine neue persönliche Bestleistung erzeugen und prüfen, dass sie ausdrücklich angezeigt wird.
11. Dasselbe auch im Modus „Üben ohne Highscore“ prüfen: Die persönliche Rekordprüfung findet trotzdem statt.
12. Nach Spielende auf „Highscore eintragen“ klicken und prüfen, dass die Eintragung in die schulweite Liste nur auf ausdrückliche Zustimmung erfolgt und die Liste der jeweils gespielten Rechenart angezeigt wird.
13. Öffentliche Highscoreseite (`highscore.html`) und Lehrer-Ansicht (`highscore.html?teacher=1`) öffnen und über die Rechenart-Tabs zwischen Einmaleins, Addition, Subtraktion und Division umschalten.
14. Browser-Netzwerkzugriff deaktivieren, eine Runde spielen und prüfen, dass das Spiel weiterläuft und der persönliche Highscore lokal erhalten bleibt.
15. Netzwerk wieder aktivieren und prüfen, dass eine zuvor freiwillig angestoßene ausstehende Highscore-Eintragung automatisch synchronisiert wird.

## PWA-/iPad-Vorbereitung

1. Die veröffentlichte App zum Home-Bildschirm hinzufügen.
2. Die App über das Icon im Standalone-Modus starten.
3. Prüfen, dass die App im Querformat arbeitet bzw. die vom Manifest vorgegebene Querformat-Ausrichtung verwendet und die vier Rechenart-Kacheln ohne Scrollen gut antippbar sind.
4. Netzwerk deaktivieren.
5. Eine Runde in einer beliebigen Rechenart starten und mehrere Aufgaben lösen.
6. Die App in den Hintergrund schicken und zurückkehren.
7. Ergebnis, persönlichen Highscore und ausstehende Synchronisation prüfen.

## Jamf-School-Abnahme

Dieser Test wird erst nach der vollständigen Browser-Abnahme durchgeführt.

1. App über die tatsächlich verwendete Jamf-School-Verteilung öffnen.
2. Prüfen, dass Schüler-ID, Name und Klasse korrekt übernommen werden.
3. Prüfen, dass kein manueller Profilfallback erforderlich ist.
4. Einen neuen persönlichen Highscore in Einmaleins und einer neuen Rechenart erzeugen.
5. Prüfen, dass die schulweite Eintragung weiterhin freiwillig ist und beide Listen sauber getrennt bleiben.

Die Jamf-Variablen und die tatsächliche Ersetzung in der Schulumgebung werden nicht als erfolgreich betrachtet, bevor dieser Test auf dem Zielgerät durchgeführt wurde.
