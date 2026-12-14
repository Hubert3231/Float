# Float

**Float** — przeglądarka jak światło przez szkło. Aplikacja Electron (Chromium) na Windows:
jeden czysty pasek narzędzi, wyśrodkowane pole adresu, panel boczny, mleczne szkło i płynne animacje.
Repozytorium: https://github.com/Hubert3231/Float

## Uruchomienie

```
npm install
npm start          (albo start.bat)
npm run dist       (albo build.bat — instalator i wersja przenośna w folderze dist)
```

## Spotify i DRM (Widevine) — konfiguracja jednorazowa

Float używa Electrona castLabs z Widevine (pobiera go `scripts/get-castlabs.js`). Spotify w przeglądarce
odrzuca jednak licencję, gdy Electron nie ma **podpisu produkcyjnego VMP** — wtedy gra tylko reklamy.
Podpis jest darmowy (konto EVS castLabs), robi się go raz:

1. Zainstaluj Pythona (https://www.python.org/downloads/, zaznacz „Add to PATH”).
2. Uruchom **`setup-drm.bat`** — skrypt zainstaluje `castlabs-evs`, założy konto EVS (na e-mail przyjdzie kod),
   podpisze Electrona i sprawdzi podpis.
3. Od tej pory każde `npm start` samo odświeża podpis (`scripts/sign-dev.js`).

Instalator budowany lokalnie lub w GitHub Actions podpisuje się automatycznie, gdy ustawisz sekrety
`EVS_USER` i `EVS_PASSWORD` (Settings → Secrets and variables → Actions).
Spotify jest zawsze wyłączony z blokowania reklam i trackerów, żeby muzyka grała bez zacięć.

## Blokowanie reklam (uBlock Origin)

Domyślnie działają listy: uBlock filters (filters, badware, privacy, quick-fixes, unbreak, resource-abuse), EasyList,
EasyPrivacy, Peter Lowe i polskie filtry MajkiIT — każda z zapasowym źródłem, więc awaria jednej nie wyłącza reszty.
Działają też filtry kosmetyczne (ukrywanie elementów) i skryptlety uBO. Opcjonalnie: listy uciążliwości
(banery cookies, nakładki). Stan list i przycisk „Zaktualizuj listy teraz”: Ustawienia → Prywatność i blokowanie.

## Aktualizacje z GitHuba

Float sprawdza wydania w `Hubert3231/Float` po starcie i co 6 godzin (można wyłączyć), pyta o zgodę, pobiera instalator,
weryfikuje SHA-256 (gdy GitHub je podaje) i instaluje po zamknięciu. Ręcznie: menu `⋯` → „Sprawdź aktualizacje”.

Jak wydać nową wersję:
1. Podnieś `version` w `package.json` (np. `2.1.1`) i wypchnij na `main`.
2. Workflow „Build Windows exe” zbuduje `Float-<wersja>-setup.exe` oraz `-portable.exe` i opublikuje wydanie `v<wersja>`.
3. Zainstalowane kopie Float zaproponują aktualizację. (Wersja przenośna pokaże pobrany plik do podmiany.)

## Funkcje

- **Wygląd:** motywy Automatyczny / Float jasny / Float nocny (+ klasyczne szklane), pasek kart widoczny od dwóch kart,
  własne menu zamiast natywnego, ikony w stylu Safari, animacje kart, panelu, nakładek i strony startowej.
- **Karty:** przegląd z miniaturami (Ctrl+Shift+\\), grupy kolorowe, podział widoku, sortowanie, zamykanie duplikatów.
- **Wyszukiwanie:** Smart Search z kalkulatorem, paleta poleceń (Ctrl+K).
- **Czytanie:** tryb czytania, lista czytelnicza, czytaj na głos, obraz w obrazie, ciemna strona, zoom per witryna.
- **Narzędzia:** zrzuty ekranu (także całej strony), PDF, udostępnianie, uprawnienia witryny.
- **Prywatność:** raport prywatności, blokowanie z listami uBO, tryb „Tylko HTTPS”, karty prywatne.

## Skróty

| Skrót | Działanie |
|---|---|
| Ctrl+K | Paleta poleceń |
| Ctrl+L / Ctrl+E | Pasek adresu |
| Ctrl+Shift+\\ | Przegląd kart |
| Ctrl+B | Panel boczny |
| Ctrl+Alt+R / D / L / P / S | Tryb czytania / ciemna strona / czytaj na głos / PiP / podział widoku |
| Ctrl+Shift+D | Do listy czytelniczej |
| Ctrl+Shift+S / C | Zrzut ekranu → plik / schowek |
| Ctrl+T / W / Shift+T | Nowa / zamknij / przywróć kartę |

## Uwagi

- Dane są w `%APPDATA%\Float`. Przy pierwszym uruchomieniu dane ze starych folderów („Aurelune”, „Glass Browser”) są kopiowane.
- Adresy wewnętrzne: `float://settings`, `float://library`, `float://welcome` (stare `aurelune://` i `glass://` nadal działają).
- Podpowiedzi wyszukiwarki wysyłają wpisywany tekst do wybranej wyszukiwarki — wyłączysz je w Ustawienia → Funkcje.
