# Aurelune 2.0

**Aurelune** — przeglądarka jak światło przez szkło. (Dawniej „Glass Browser”.)
Nazwa łączy łacińskie *aurum / aura* (złoty blask) z francuskim *lune* (księżyc).

Aplikacja Electron (Chromium) na Windows. Interfejs w stylu „unified toolbar”: jeden czysty pasek narzędzi
z wyśrodkowanym polem adresu, pasek kart pod spodem, wysuwany panel boczny, mleczne szkło i dużo płynnych animacji.

## Uruchomienie

```
npm install
npm start          (albo start.bat)
npm run dist       (albo build.bat — instalator i wersja przenośna w folderze dist)
```

## Najważniejsze funkcje

**Wygląd i animacje**
- Motywy: *Automatyczny* (jasny/nocny wg systemu), *Aurelune jasny*, *Aurelune nocny* + stare motywy szklane.
- Pasek kart pojawia się automatycznie przy 2+ kartach (animowana zmiana wysokości), karty wjeżdżają i zwijają się przy zamykaniu.
- Pole adresu pokazuje samą domenę, rozszerza się przy edycji, ma postęp ładowania wypełniający pole.
- Podświetlenie podążające za kursorem, sprężyste przyciski, płynny panel boczny (okno i widok strony animowane razem).
- Komunikaty (np. „Skopiowano link”) wysuwają się w polu adresu zamiast okienek.

**Karty i widoki**
- **Przegląd kart** (Ctrl+Shift+\\) — siatka miniatur z wyszukiwarką i zamykaniem.
- **Grupy kart** z kolorami i nazwami (zwijane, zapamiętywane między sesjami).
- **Podział widoku** (Ctrl+Alt+S) — dwie strony obok siebie.
- Przypinanie, wyciszanie, duplikowanie, sortowanie według witryn, zamykanie duplikatów.
- **Panel boczny** (Ctrl+B): Karty + Ulubione, Zakładki, Lista czytelnicza, Historia (z wyszukiwaniem).

**Wyszukiwanie**
- **Smart Search**: podpowiedzi z kart, zakładek, historii i listy czytelniczej, autouzupełnianie domen, kalkulator
  (np. `12*(3+4)`), podpowiedzi wyszukiwarki (można wyłączyć), Ulubione pod pustym polem.
- **Paleta poleceń** (Ctrl+K) — ponad 50 poleceń, karty i zakładki w jednym miejscu.

**Czytanie i strony**
- **Tryb czytania** (Ctrl+Alt+R): czcionka, rozmiar, motyw jasny/sepia/ciemny, pasek postępu.
- **Lista czytelnicza** (Ctrl+Shift+D) z oznaczaniem przeczytanych.
- **Czytaj na głos**, **Obraz w obrazie**, **Ciemna strona** (zapamiętywana dla witryny), powiększenie zapamiętywane dla witryny.
- Zrzuty ekranu (widoczna część / cała strona, do pliku lub schowka), zapis do PDF, udostępnianie linku.
- Menu strony: uprawnienia witryny (kamera, mikrofon, lokalizacja, powiadomienia).

**Prywatność**
- **Raport prywatności**: blokady na bieżącej stronie, wykres z 7 dni, przełączniki per witryna.
- Blokowanie reklam i trackerów (silnik Ghostery), tryb „Tylko HTTPS” z awaryjnym wyjściem, karty prywatne.
- Strona startowa z kartami: raport prywatności, lista czytelnicza, często odwiedzane.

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
| Ctrl+Shift+U | Menu strony |
| Ctrl+T / W / Shift+T | Nowa / zamknij / przywróć kartę |

## Uwagi

- Dane (ustawienia, historia, zakładki) są w `%APPDATA%\Aurelune`. Przy pierwszym uruchomieniu dane ze starego folderu
  `Glass Browser` są kopiowane automatycznie.
- Adresy wewnętrzne: `aurelune://settings`, `aurelune://library`, `aurelune://welcome` (stare `glass://` nadal działają).
- Podpowiedzi wyszukiwarki wysyłają wpisywany tekst do wybranej wyszukiwarki — wyłączysz je w Ustawienia → Funkcje.
