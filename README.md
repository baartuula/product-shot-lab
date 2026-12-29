# Product Shot Lab

Statyczna strona portfolio (Astro, bez Reacta). Strona jest po angielsku. Nie jest opublikowana i ma `noindex`.

## Uruchomienie

Potrzebny Node 22.23.4 lub nowszy.

```bash
npm ci
npm run dev      # podgląd w trakcie pracy
npm run build    # gotowa strona w dist/
npm run check    # typy, oba buildy i testy plików, bez przeglądarki
```

Pierwszy build robi zdjęcia w wielu szerokościach (na 2 rdzeniach ok. 3 min). Następne trwają kilka sekund.

## Testy w przeglądarce (MacBook)

Jedno polecenie, w folderze repozytorium:

```bash
npm ci && WYNIKI="$PWD/wyniki" npm run test:e2e
```

Samo pobiera Chromium, buduje obie wersje strony, włącza je na portach 4321 i 4322 i testuje przy 1440 i 390 px. W folderze `WYNIKI` (domyślnie `wyniki/`) zostają:

- `hero-1440.png`, `hero-390.png`: pierwszy ekran,
- `strona-1440.png`, `strona-390.png`: cała strona,
- `strona-probna-*.png`: ta sama strona z próbnymi filmami, piątym produktem i muzyką,
- `wynik.json` oraz `szczegoly/` ze śladami nieudanych testów.

Dane próbne są w `tests/fixtures/` i trafiają tylko do `dist-probne/`.

## Nowy produkt

1. Do `src/assets/work/` włóż trzy pliki JPG: `nazwa-ad.jpg` (zostawione ujęcie), `nazwa-original.jpg` (zdjęcie ze sklepu na białym tle, przycięte do produktu), `nazwa-rejected.jpg` (odrzucone ujęcie).
2. W `src/data/work.ts` zaimportuj je na górze i dodaj jeden wpis do `products`. Pola opisuje `src/data/types.ts`.

Układ w Work, nagłówek "Eight takes. Four kept." i zdjęcia w Numbers przeliczą się same. Test w `tests/static.test.mjs` pilnuje tego nagłówka, więc popraw tam liczbę. Każda liczba ma pochodzić z raportu: dopisz ją do tabeli niżej.

## Film przy produkcie

Film jest kwadratowy, trwa 5-9 s i ma muzykę. Najpierw przygotuj lekki plik z dźwiękiem i plakat:

```bash
mkdir -p src/assets/films
ffmpeg -i film.mp4 -vf "crop='min(iw,ih)':'min(iw,ih)',scale=1080:1080" \
  -c:v libx264 -crf 26 -preset medium -pix_fmt yuv420p \
  -map 0:v:0 -map 0:a:0 -c:a aac -b:a 128k -movflags +faststart src/assets/films/coffee.mp4
ffmpeg -i src/assets/films/coffee.mp4 -frames:v 1 -update 1 -q:v 2 src/assets/films/coffee.jpg
```

`-map 0:a:0` przerwie pracę, gdy plik nie ma dźwięku. Celuj w plik do ok. 2 MB; większy zmniejsz przez `-crf 28`.

Potem w `src/data/work.ts` dodaj importy i pole `film` w produkcie:

```ts
import coffeeFilm from '../assets/films/coffee.mp4';
import coffeePoster from '../assets/films/coffee.jpg';

    film: { src: coffeeFilm, poster: coffeePoster, alt: 'What happens in the film, in one sentence.' },
```

Bez pola `film` na stronie nic o filmie nie widać. Film startuje wyciszony, gdy jest w kadrze. Gra najwyżej jeden naraz.

Modele wideo dopisz do `videoModels` w tym samym pliku. Model muzyki to `musicModel`; dopóki ma wartość `undefined`, strona nic o muzyce nie mówi:

```ts
export const musicModel: FilmTool | undefined = { name: '...', use: 'makes the music', licence: '...' };
```

## O Bartoszu i kontakt

Wszystko jest w `src/data/about.ts`. Pola z `todo('...')` widać na stronie jako ramki "To fill in". Zamień `todo('...')` na zwykły tekst lub link. Bez e-maila i telefonu.

## Przed publikacją

Usuń `noindex` z `src/layouts/Page.astro` i zmień `public/robots.txt`. Testy pilnują obu, więc trzeba je wtedy poprawić.

## Skąd są liczby

Ścieżki są względem folderu roboczego projektu (`product-shot-lab-2026-12-28`).

| Na stronie | Plik |
|---|---|
| Kawa: 8.31 kredytu, 30.4 s | `proba/v13/raport.md`, oceny `proba/oceny-v13/` |
| Kawa: pochylenie 1.9 stopnia | `proba/v12/raport.md` |
| Butelka: 8.43 kredytu, 30.9 s | `portfolio/olejek/raport.md`, oceny `proba/oceny-olejek/` |
| Dzbanki: 7.58 kredytu, 27.7 s, 8 rzędów wzoru | `portfolio/dzbanki/raport.md`, oceny `proba/oceny-dzbanki/` |
| Lampka: 8.81 kredytu, 32.2 s | `portfolio/lampka/raport.md`, oceny ujęcia sprzed poprawki znaku `proba/oceny-lampka/` |
| 16 kroków, 2 ujęcia w zadaniu | te same raporty |
| Kawa, wersja 6: 7 zdjęć, 20.84 kredytu (10.66 + 10.18) | `proba/v6/raport.md`, `proba/v6/raport-scenaB.md` |
| Kawa, wersja 8: 3 zdjęcia, 4.10 | `proba/v8-qwen/raport-qwen.md` |
| Kawa, wersja 9: 3 zdjęcia, 13.04 | `proba/v9/raport.md` |
| Kawa, wersja 10: 2 zdjęcia, 5.86 | `proba/v10/raport.md` |
| Kawa, wersja 11: 2 zdjęcia, 7.47 | `proba/v11/raport.md` |
| Kawa, wersje 6-13 razem: 59.62, 19 zdjęć | suma powyższych, zgodna z pulą 60 kredytów |
| Wcześniejsze próby kawy i wazonu: 82.90 (61.13 + 21.77) | `proba/v5/raport-runda2.md` |
| Zlecenie butelki: limit 10 kredytów, 2 ujęcia | `portfolio/olejek/zgoda.md` |
| Fragment scenariusza filmu | `wideo/dynamiczne/scenariusz.md` |
| Cytat z oceny | `proba/oceny-lampka/astra-g1.txt` |
| Licencje | `portfolio/graf/licencje.md`, `licencje.md` |
