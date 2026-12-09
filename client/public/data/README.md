# Statyczne dane hydrologiczne

Pliki w tym katalogu generuje polecenie uruchomione z katalogu głównego projektu:

```bash
npm run export:static-data
```

Eksporter łączy się z bazą według zmiennych z `.env` i tworzy dwa pliki na stację:

- `monthly/<stationId>.json` — rekordy `[rok kalendarzowy, miesiąc, minLevel, avgLevel, maxLevel, minFlow, avgFlow, maxFlow, minTemperature, avgTemperature, maxTemperature]`.
- `yearly/<stationId>.json` — rekordy `[rok kalendarzowy, minLevel, avgLevel, maxLevel, minFlow, avgFlow, maxFlow, minTemperature, avgTemperature, maxTemperature]`.
- `map-stations.json` — indeks mapy `{ "stationId": [szerokość, długość] }`.

`null` oznacza brak danych. W `yearly` wartość jest `null`, gdy dla tej konkretnej serii min/avg/max brakuje choć jednego z 12 miesięcy kalendarzowych. `manifest.json` zawiera wersję formatu, moment eksportu i listę identyfikatorów stacji.

Rok źródłowy IMGW jest hydrologiczny: listopad i grudzień są eksportowane do roku kalendarzowego `rok źródłowy - 1`. Roczne agregaty grupują styczeń–grudzień, a średnie są ważone liczbą dni. Po eksporcie uruchom `node scripts/sync-stations-json.js`, aby odświeżyć statusy stacji.
