# Einen eigenen Windwacht-Raum betreiben

Jeder Raum läuft auf einem eigenen Linux-Dienst. Mehrere Instanzen können denselben Rechner nutzen, wenn jede eine eigene Domain oder Subdomain, TCP-Zuweisung und ein eigenes Datenverzeichnis hat. Es gibt keine zentrale Registrierung. Die [Website](https://yaskui.github.io/Windwacht/) spricht direkt mit der im vollständigen Raumcode angegebenen Domain.

## Pterodactyl

1. [Egg herunterladen](https://yaskui.github.io/Windwacht/egg-windwacht-room.json) und in der Administration unter Nests → Import Egg importieren. **Windwacht · Eigener Raum** für einen neuen Server auswählen. Für Linux ARM64 oder x64 mit Node.js 22.12 oder neuer.
2. Eine TCP-Allocation nur für den Reverse Proxy reservieren. Als Startwerte reichen für den Test 512 MiB RAM, 100 % CPU und 4096 MiB Speicher. Die vorhandenen Versions- und Prüfsummenfelder beibehalten.
3. `ROOM_HOST` auf die eigene Domain setzen, etwa `welt.example.org`. `ROOM_NAME` ist der Anzeigename. `ROOM_CODE` ist der private Teil des Codes. 12 bis 60 Zeichen aus englischen Buchstaben, Ziffern, Bindestrich und Unterstrich sind erlaubt. Groß- und Kleinschreibung sind gleichwertig. Am besten mit `openssl rand -hex 16` zufällig erzeugen.
4. `WORLD_TOKEN` separat mit `openssl rand -hex 32` erzeugen und nur im Adminfeld eintragen. Dieser Schlüssel bleibt beim eigenen Betreiber. Keine Schlüssel in Startbefehle oder öffentliche URLs schreiben. Die Installation lädt das geprüfte Linux-Paket und die WebSocket-Bibliothek. Das Egg enthält den Zugangsdienst.
5. Die Domain per DNS auf den eigenen HTTPS-Proxy zeigen lassen und ein gültiges Zertifikat einrichten. Im passenden HTTPS-Serverblock von nginx die folgende Location einfügen. Die Beispieladresse durch die vom Proxy aus erreichbare interne TCP-Zuweisung ersetzen. Wings kann bei einer Loopback-Zuweisung die Docker-Bridge-Adresse benutzen.

```nginx
location ^~ /windwacht/ {
    client_max_body_size 32m;
    proxy_pass http://127.0.0.1:47003/;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header Cookie "";
    proxy_read_timeout 75s;
    proxy_buffering off;
    access_log off;
}
```

Der Schrägstrich am Ende von proxy_pass ist wichtig. Mit `nginx -t` prüfen und nginx neu laden. Die öffentliche Website verwendet ausschließlich HTTPS und WSS über Port 443. Keine zusätzliche öffentliche UDP-Freigabe erforderlich. Die Zugangskontrolle für den Raum läuft direkt im Container. Der Spielserver lauscht intern auf Loopback. Prüfe, dass `https://welt.example.org/windwacht/api/status` ohne Einladung HTTP 401 liefert.

## Freunde einladen

Teile nur den vollständigen Raumcode im Format `welt.example.org#DEIN-PRIVATER-CODE`. Die Website sendet den privaten Teil ausschließlich an die angegebene Domain. Prüfe die Domain vor der Eingabe. Verwende nur vertrauenswürdige Spielserver. Die Betreiber können Spielstände einsehen und ändern.

Nach „Raum öffnen“ zeigt die Seite den gewählten Raum, seine Spielerzahl, Spielzeit, Schreine, Türme und den letzten Speicherstand. Die persönliche ZIP enthält die Verbindung zu genau diesem Server. Eine Einladung gilt 30 Tage. Der Status wird im geöffneten Tab alle fünf Sekunden aktualisiert. Nach acht Stunden oder einem Neustart des Zugangsdienstes ist die Anmeldung auf der Website erneut erforderlich. Bei einem vollständig abgeschalteten Dienst ist die Adresse nicht erreichbar.

Für einen Codewechsel als Administrator `ROOM_CODE` ändern und neu starten. Jede Codeversion hat eine eigene Einladungsliste in `private/world`. Alte Codes nicht wiederverwenden. Vor Updates das gesamte private Verzeichnis sichern. Niemals Einladungsdateien, Spielstände oder die private Konfiguration öffentlich hochladen.

Die Clients berechnen die eigentliche KI und Physik. Immer nur ein Spieler kann den vollständigen Stand sichern. Bei einer neuen Welt speichert der erste Spieler einmal manuell, bevor andere beitreten können.
