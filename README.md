# Windwacht Headless

Experimenteller Netzwerk- und Spielstandserver für [SavageWind-Coop](https://github.com/Jaumjvrs/SavageWind-Coop) mit Protokoll 129. Der Server benötigt keine GPU und keine Spieldateien. Jeder Spieler startet eine einzige eigene Spielinstanz. Die Clients berechnen die eigentliche Gegner-KI und Physik. Der Server koordiniert Verbindungen, gemeinsame Weltzeit, Gegner- und Objektdaten und merkt sich Turm- und Schreinfortschritt.

## Spieler unter Windows

1. Node.js ab 22.12 und eine fertig eingerichtete Co-op-Installation mit gebautem Overlay verwenden.
2. Das Client-Paket entpacken und client.env.example als client.env speichern. Spielordner, Spielername, HTTPS-Adresse und privat erhaltenen Weltzugang eintragen. Keine SSH-Zugänge oder Schlüssel in das Repository legen.
3. Spielen.cmd starten und die Konsole offen lassen. Bei einer leeren Welt startet ein Spieler ein neues Spiel. Sobald der erste Stand hochgeladen wurde, können die anderen beitreten und den neuesten Stand laden.

Vor dem Ausstieg mit Schreibrecht manuell speichern und auf die Bestätigung der neuen Version warten. Nur ein Client schreibt den vollständigen Spielstand. Beim Wechsel können nicht synchronisierte Änderungen verloren gehen. Die letzten Sicherungen bleiben auf dem Server. Die Weltzeit pausiert ohne aktive Spieler. Bei einer Rücksetzung auch progress.json berücksichtigen.

## Server unter Linux

Benötigt Node.js ab 22.12, einen C-Compiler und die Entwicklungsdateien der C-Bibliothek. Im ausgecheckten Projektordner ausführen.

```sh
sh build.sh
node test-world.mjs
node test-dedicated.mjs
node server.mjs
```

Der Server lauscht standardmäßig auf 127.0.0.1, UDP 47001 und HTTP 18760. Beim ersten Start ist die Welt leer. Der private Zugang wird unter private/world/access.txt erzeugt. Daten liegen unter private/world oder im separat gesetzten WORLD_DIR. Dieses Verzeichnis vor Updates sichern und dauerhaft speichern. Der ursprüngliche Spielstand und die letzten 19 Versionen werden aufbewahrt.

## Pterodactyl

1. Als Administrator `egg-windwacht.json` in ein Nest importieren. Für einen Test neben einem laufenden Dienst separate Ports und ein eigenes Datenverzeichnis verwenden.
2. Für den automatischen Download die öffentliche Repository-URL `https://github.com/OWNER/Windwacht` als `GITHUB_URL` eintragen. Im Release `v0.1.0` muss das geprüfte Paket als `Windwacht-Linux.zip` angehängt sein. Das automatisch erzeugte Quellcodearchiv enthält keine ausführbaren Dateien. Bei einem privaten Repository die URL leer lassen und das Linux-Paket nach der Installation vor dem ersten Start im Serververzeichnis entpacken.
3. PUBLIC_HOST enthält die erreichbare IPv4, SERVER_PORT die primäre UDP-Allocation. WEB_PORT ist die zweite TCP-Allocation hinter einem HTTPS-Proxy. WORLD_TOKEN muss ein privater zufälliger Schlüssel mit 64 kleinen Hexzeichen sein. Server auf eine vertrauenswürdige Gruppe beschränken. Die Statusseite ist ohne Zugangsschlüssel lesbar. Ein GitHub-Download richtet keinen Netzwerkzugang ein.
4. Beim Start auf `Windwacht ready` warten. Für Updates zuerst den Server stoppen und `private/world` sichern. RELEASE_TAG und PACKAGE_SHA256 auf das gewünschte Release und die unabhängig geprüfte SHA-256-Prüfsumme der ZIP-Datei setzen. Erst bei einer Neuinstallation lädt das Egg das Paket erneut. Das Installationsskript ersetzt nur die Programmdateien.

Mit `node test-egg.mjs /pfad/zu/Windwacht-Linux.zip` lässt sich der Installer offline mit sh, unzip und sha256sum prüfen. Der Test ersetzt den Download durch die lokale Datei.

## Herkunft

Die C-Netzwerkdateien basieren auf [SavageWind-Coop, Stand f10b29d](https://github.com/Jaumjvrs/SavageWind-Coop/tree/f10b29d). Lizenz siehe LICENSE. Keine Spielstände, Spielinhalte oder privaten Konfigurationen enthalten.
