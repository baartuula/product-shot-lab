# Product Shot Lab

AI product photography for online shops, with a quality gate that stops bad pictures. Two parts:

- **[The service](service/README.md)** (`service/`): FastAPI, a Redis queue and Docker. Shop photo in, checked advertising picture out. A vision model compares each picture with the shop photo, and a rejected one is made again with a new seed. Workers survive a crash without losing or repeating a job. It runs in dry run by default: no keys, no cost. Its README has the architecture, a model and licence comparison, and an honest list of what has only been tested on a mock.
- **The portfolio site** (everything else): the results, the ComfyUI graphs and the benchmark, built with Astro. Its notes below are in Polish.

```bash
cd service && docker compose up --build --wait   # API docs: http://localhost:8000/docs
```

---

## Strona portfolio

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

Przeglądarki do testów (Chromium i WebKit) pobiera osobne polecenie `npm run test:przegladarki`, a samo uruchomienie testów niczego nie pobiera.

```bash
npm ci && WYNIKI="$PWD/wyniki" npm run test:e2e
```

Buduje obie wersje strony, włącza je na portach 47321 i 47322 i testuje przy 1440 i 390 px. W WebKit idą tylko testy filmów (`tests/e2e/films.spec.ts`). Na Macu nie ma WebKita, więc testy puszczamy tam w samym Chromium: `npm run test:e2e -- --project=1440 --project=390`. Gdy port jest zajęty, testy kończą się błędem. Inną parę portów ustawia `PORT_BASE`, np. `PORT_BASE=48000` daje 48000 i 48001. W folderze `WYNIKI` (domyślnie `wyniki/`) zostają:

- `hero-1440.png`, `hero-390.png`, `hero-660.png` (390x660, telefon z paskami przeglądarki): pierwszy ekran,
- `local-1440.png`, `local-390.png`, `local-oil-*.png`: porównanie chmury i MacBooka,
- `local-film-1440.png`, `local-film-390.png`: dwa filmy z parą, plakaty,
- `evening-320.png` do `evening-1920.png`: reklama "An evening at home", `shot-models-*.png`: porównanie modeli wideo,
- `series-320.png` do `series-1440.png`: sekcja z serią,
- `strona-1440.png`, `strona-390.png`: cała strona,
- `strona-probna-*.png`: ta sama strona z próbnymi filmami przy wszystkich czterech produktach, dwoma dodatkowymi produktami bez filmu, muzyką i bez grafu wideo,
- `wynik.json` oraz `szczegoly/` ze śladami nieudanych testów.

Dane próbne są w `tests/fixtures/` i trafiają tylko do `dist-probne/`.

## Nowy produkt

1. Do `src/assets/work/` włóż trzy pliki JPG: `nazwa-ad.jpg` (zostawione ujęcie), `nazwa-original.jpg` (zdjęcie ze sklepu na białym tle, przycięte do produktu), `nazwa-rejected.jpg` (odrzucone ujęcie).
2. W `src/data/work.ts` zaimportuj je na górze i dodaj jeden wpis do `products`. Pola opisuje `src/data/types.ts`.

Układ w Work, nagłówek "Eight takes. Four kept." i zdjęcia w Numbers przeliczą się same. Test w `tests/static.test.mjs` pilnuje tego nagłówka, więc popraw tam liczbę. Każda liczba ma pochodzić z raportu: dopisz ją do tabeli niżej.

## Film przy produkcie

Film jest kwadratowy, trwa 4,5-6,5 s i ma muzykę. Najpierw przygotuj lekki plik z dźwiękiem. Gdy film jest już kwadratowy, w H.264 i AAC i waży do 6 MB, nie koduj go drugi raz:

```bash
mkdir -p src/assets/films
ffmpeg -i film.mp4 -c copy -movflags +faststart src/assets/films/coffee.mp4
```

Gdy jest za ciężki albo w innym kształcie:

```bash
ffmpeg -i film.mp4 -vf "crop='min(iw,ih)':'min(iw,ih)',scale=1080:1080" \
  -c:v libx264 -crf 26 -preset medium -pix_fmt yuv420p \
  -map 0:v:0 -map 0:a:0 -c:a aac -b:a 128k -movflags +faststart src/assets/films/coffee.mp4
```

`-map 0:a:0` przerwie pracę, gdy plik nie ma dźwięku. Test pilnuje limitu 6 MB, dźwięku i `faststart`. Test w przeglądarce sam obejmuje każdy film z danych.

Plakat to ostra klatka z produktem w ruchu, a nie pierwsza ani ostatnia. Wyjątek: dzbanki mają ostatnią klatkę, na której cytryny już leżą. Widać go przed startem i znów, gdy film wyjdzie z kadru. Osoba bez JavaScriptu zobaczy plakat i na nim link do pliku MP4. Osoba z ograniczonym ruchem zobaczy plakat do chwili, gdy sama włączy film. Obejrzyj kilka sąsiednich klatek i weź najostrzejszą (kawa i olejek: 0.71 s, lampka: 2.0 s):

```bash
ffmpeg -ss 0.7 -i src/assets/films/coffee.mp4 -frames:v 1 -update 1 -q:v 2 src/assets/films/coffee.jpg
```

Potem w `src/data/work.ts` dodaj importy i pole `film` w produkcie. `madeWith` to widoczny podpis pod filmem: napisz w nim zgodnie z prawdą, jak powstał obraz.

```ts
import coffeeFilm from '../assets/films/coffee.mp4';
import coffeePoster from '../assets/films/coffee.jpg';

    film: {
      src: coffeeFilm,
      poster: coffeePoster,
      alt: 'What happens in the film, in one sentence.',
      madeWith: 'This film is a 3D render from Blender, not video from a generative model.',
    },
```

Koszt filmu dopisz do `filmCosts` w `src/data/numbers.ts`. Strona sama policzy sumę i liczbę filmów; test w `tests/static.test.mjs` pilnuje tego zdania, więc popraw je tam.

Bez pola `film` na stronie nic o filmie nie widać, a samo zdjęcie dostaje szeroki rząd z tekstem obok. Produkt z filmem ma własny rząd. Przy pionowym zdjęciu tekst stoi od 1200 px obok, a nie pod spodem, żeby rząd nie był wyższy od innych. Film startuje wyciszony, gdy jest w kadrze. Gra najwyżej jeden naraz. Plakat to natywny `poster` w `<video>`: jest jeden element, który nie zmienia miejsca, rozmiaru ani widoczności, bo Safari na Macu narysowało film pół kadru obok plakatu z osobnej warstwy. Stan: poprawione, sprawdzone tylko w Chromium, w prawdziwym Safari niepotwierdzone. Testy mierzą tylko położenie, więc samego błędu rysowania nie wykryją.

Modele wideo dopisz do `videoModels` w tym samym pliku. Model muzyki to `musicModel`, z linkiem do licencji w `licenceUrl`. Gdy ma wartość `undefined`, strona nic o muzyce nie mówi. Drogi powstania filmów opisuje krok "Motion" w `src/components/HowItWorks.astro`.

## Prawdziwe grafy z ComfyUI

Oba są w `workflows` w `src/data/work.ts`, a pliki w `src/assets/workflow/`:

- `photo`, krok "4. Photo": graf zdjęcia lampki, trzy zbliżenia i `product-photo-flux3.json`,
- `video`, krok "6. Motion": graf pary z filmu kawy i `coffee-steam-wan22.json`.

Zrzuty i JSON-y to kopie bez zmian z `portfolio/graf/strona/`. Tylko ten folder jest oczyszczony, więc nie bierz plików z `portfolio/graf/`. Bez wpisu na stronie nic o grafie nie widać.

Ten graf nie zrobił wszystkich zdjęć i podpis ma to mówić: lampka i dzbanki mają ten sam układ, kawa i butelka powstały w mniejszym grafie. Lekkie pliki ładują się leniwie, a pełny rozmiar dopiero po otwarciu powiększenia.

Test porównuje JSON-y z oryginałami, liczy węzły i szuka ścieżek z dysku, e-maili i kluczy. To tylko dodatkowe zabezpieczenie, nie zamiast czyszczenia.

## Reklama "An evening at home"

Sekcja po galerii: `src/components/Evening.astro`, dane w `src/data/evening.ts`, odtwarzacz `ClipPlayer.astro` ze skryptem `src/scripts/clips.ts`. Film rusza dopiero po kliknięciu i pobiera się tylko wybrana wersja. Napisy są częścią obrazu, więc każdy format i język to osobny plik `evening-<format>-<język>.mp4` z klatką tytułową `title-<format>-<język>.webp`.

Źródła są w `wideo/wieczor-w-domu/etapy/` folderu roboczego. Filmy to `5-realizm/montaz-raz-podchodzi/out/wieczor-*.mp4`, zakodowane w dwóch przebiegach do ok. 5 MB:

```bash
ffmpeg -i film.mp4 -c:v libx264 -preset medium -b:v 2900k -pass 1 -an -f null -
ffmpeg -i film.mp4 -c:v libx264 -preset medium -b:v 2900k -pass 2 -pix_fmt yuv420p -c:a aac -b:a 160k -movflags +faststart src/assets/evening/evening-16x9-en.mp4
```

| Na stronie | Plik w `etapy/` |
|---|---|
| Rysunki, siedem planowanych ujęć | `2-storyboard/`, `plan-calosc.md` |
| Szary układ | `3-szara-bryla/czyste/` |
| Kapsuła i surowy wynik HappyWan (`guide-and-result.mp4`, jeden pod drugim) | `4a-pastylka-u1/`, `5-realizm/happywan-u1-pastylka/` |
| Telefon: Wan 2.2 5B, M3 Max, ok. 25 minut na 3 sekundy | `5-realizm/u4-darmowy-wan5b/raport.md` |
| Woda: Wan 2.2 5B, seed 922 (`u5-woda-s922.mp4`), potem skrypt podnosi poziom wody | `5-realizm/u5-darmowy-wan5b/v3-woda/`, `5-realizm/montaz-raz-podchodzi/src/woda-rosnie-hd.py` |
| Koszty: 833.96 kredytu, w tym 422.42 na trzy odrzucone próby; ok. 4 USD przy 211 kredytach za 1 USD | `6-porownanie/koszty-reklamy.md` |
| Czasy ujęć, napisy, dźwięk, powiększenie SeedVR2 | `5-realizm/montaz-raz-podchodzi/` |

**Porównanie modeli wideo na jednym ujęciu** to `ShotComparison.astro`, a dane są w `src/data/shot-comparison.ts` (źródła: `6-porownanie/wyniki.json`, `oceny-w-ciemno.md`, `plan.md`). Pusta lista `models` chowa całą część. Jeden przycisk włącza cztery filmy (`src/scripts/steam.ts`, ten sam co przy parze z chmury i MacBooka).

Filmy `model-*.mp4` to `6-porownanie/slepe/` bez ponownego kodowania: A = `wan`, B = `ltx`, C = `happywan`, D = `kling`. Klatka tytułowa to klatka 72 (3,0 s) każdego filmu. Punkty dał Gemini, a Bartosz tylko wybrał film D. Kling jest tylko do porównania: regulamin twórcy zabrania użycia komercyjnego bez pisemnej zgody. Żadnego z tych czterech plików nie ma w reklamie (woda w reklamie to inny przebieg Wan 2.2 5B, seed 922).

Na ekranie do 599 px reklama startuje w 1:1 (`narrow` w `src/data/evening.ts`), bo 16:9 zostawia tam duże czarne pasy.

Całe sprawdzenie na MacBooku (czyste klony, build, testy, zrzuty i strona "przed i po") robi `bash scripts/evening-mac.sh <SHA>`.

## Porównanie modeli

Sekcja "Model benchmark" to `src/components/Benchmark.astro`, a dane są w `src/data/benchmark.ts`. Liczby są przepisane z `benchmark/summary.md`, strona niczego sama nie liczy. Kolejność modeli jest alfabetyczna, bo to nie ranking. Obrazy w `src/assets/benchmark/` to pliki z `benchmark/wyniki/` i `benchmark/wejscia/` zmniejszone do JPG (wyniki 1024 px, sceny 480 px).

Przełącznik to zwykłe pola wyboru i CSS, bez JavaScriptu. Zdjęcia niewybranych produktów są ukryte i leniwe, więc przeglądarka pobiera je dopiero po wybraniu.

Wiersz "MacBook, local" to pole `macbook`. Dopóki ma wartość `undefined`, na stronie nic o nim nie widać. Wypełnij je dopiero po pomiarze i popraw test w `tests/static.test.mjs`.

## Chmura i MacBook

Sekcja to `src/components/Local.astro`, suwak `src/scripts/local.ts`, a czasy, koszty i sprzęt są tylko w `src/data/local.ts`. Po nowym pomiarze popraw liczby i zdania `measured` w tym pliku oraz w teście w `tests/static.test.mjs`.

Zdjęcia po obu stronach mają ten sam seed: 4102 kawa i dzbanki, 4101 lampka i olejek. Na stronie numerów nie ma.

Obrazy w `src/assets/local/` to surowe wyniki zapisane tak samo po obu stronach: WebP, jakość 92, 1440x1440. Olejek jest przycięty do 912x1620 od y=400. Olejek stoi na jednym płaskim kolorze. Bez JavaScriptu oba zdjęcia stoją obok siebie. Test dostępności używa `axe-core` (tylko do testów, nie trafia na stronę).

Filmy z parą (`steam-cloud.mp4`, `steam-mac.mp4`) to surowe klipy z tego samego zdjęcia, polecenia i seeda 12345, ale z dwóch różnych modeli. Obraz nie był kodowany ponownie, plik został tylko przepakowany, bez dźwięku:

```bash
ffmpeg -i klip.mp4 -c copy -an -movflags +faststart src/assets/local/steam-cloud.mp4
```

Plakat (`steam-*.webp`, jakość 92) to klatka z 4.8 s każdego filmu, bo na początku pary prawie nie ma. Liczby i opisy są w `clips` i `clipNotes` w `src/data/local.ts`. Odtwarzanie jest w `src/scripts/steam.ts`: jeden przycisk dla obu filmów, wspólna pętla, start tylko po naciśnięciu i dopiero wtedy pobranie plików. Cały start ma 20 s, potem wracają plakaty i komunikat. Para i filmy produktów zatrzymują się nawzajem zdarzeniami `pair:start`, `pair:stop` i `film:picked` (druga strona jest w `films.ts`). Poniżej 600 px CSS pokazuje z obu filmów tę samą lewą część, 300x480 z 640x640. Bez JavaScriptu zostają plakaty i linki do plików.

Obramowanie zaznaczenia z klawiatury (tu i w porównaniu modeli) ma drugą regułę, `[data-keys] label:focus-within`, z `src/scripts/keys.ts`. W WebKit po strzałce fokus był na dobrym polu, ale `label:has(:focus-visible)` nie rysowało ramki. Test strzałek w `local.spec.ts` zapisuje w `wynik.json` (adnotacja `focus`), która część tego selektora zawodzi.

## Seria 6 produktów

Sekcja to `src/components/Series.astro`, dane i sumy są w `src/data/series.ts`. Blok "What the series cost" w Numbers liczy się z tych samych danych. Bez JavaScriptu.

Obrazy w `src/assets/series/` to WebP z folderu `seria`: `-shop` (zdjęcie ze sklepu, 720 px), `-first` (wynik automatu, 1024 px), `-second` (po naprawie, a przy donicy druga próba) i `-zoom` (powiększenie). Powiększenia są wycięte z PNG 1440 px i powiększone do 4 razy (Lanczos, najwyżej 960 px), więc są tak ostre, jak pozwala oryginał. Wycinki jako część ramki produktu z maski (lewo, góra, prawo, dół): detergent .235 .775 .575 .832, mydło .70 .818 .905 .915, donica .1 .3 .55 .5, garnek .435 .015 .56 .07. To ciaśniejsze fragmenty tych samych miejsc co w `seria/repair/sheet.py`, żeby druk dało się czytać na telefonie.

Ocenę "usable" wystawił asystent AI, nie Bartosz, i strona ma to mówić. Donica zostaje porażką.

## Przymierzalnia i bramka jakości

Dwa osobne projekty po sekcji Numbers: `src/components/TryOn.astro` (dane `src/data/tryon.ts`) i `src/components/QualityGate.astro` (dane `src/data/gate.ts`). Bez własnego JavaScriptu. Źródła są w dwóch osobnych folderach roboczych, poza tym repo: `comfyui-virtual-tryon/` i `comfyui-quality-gate/`.

Obrazy w `src/assets/tryon/` to WebP, jakość 88, z plików `input/gen/uNN.jpg` (wieszak) i `uNN__final_cm.png` (wynik). Wynik jest przycięty do 640x960 od punktu 96,70. `uNN.webp` to para obok siebie (960x720), `-hanger`, `-before` i `-after` to trzy powtórzone pary, a `-length` to cały kadr 832x1248. Czerwone linie na nim rysuje strona z długości na ciele i skali 8,99 px/cm od barku w y=365. Zrzut grafu bramki to kopia `examples/screenshot.png`, a zdjęcia produktów są te same co w serii.

| Na stronie | Plik |
|---|---|
| Przymierzalnia: oceny, koszt 69.38, czas, dE2000, 4 z 18, licencje, powody błędów | `comfyui-virtual-tryon/README.md` |
| Przymierzalnia: długości i uwagi do par | `comfyui-virtual-tryon/seria/metryki.csv` |
| Bramka: tabela wyników, decyzje i powody | `comfyui-quality-gate/evaluation/results/comfyui-loader/summary.md` |
| Bramka: testy 40 z 40 | `comfyui-quality-gate/tests/last-run.txt` |
| Bramka: ComfyUI 0.50.0, 21 s, 3 zmienione decyzje, ograniczenia, licencje | `comfyui-quality-gate/README.md` |

## Kto zatwierdził wyniki

Jedno pole: `approval` w `src/data/process.ts`. Strona pokazuje je w kroku "Check" i nigdzie indziej nie mówi o zatwierdzaniu. Bartosz zatwierdził wszystkie cztery zdjęcia i cztery filmy głównych produktów. Serii 6 produktów to nie dotyczy. Nowy film wchodzi na stronę dopiero po jego zgodzie, a wtedy popraw w tym zdaniu liczbę filmów. Test pilnuje, że stoi na stronie raz.

## O Bartoszu

Wszystko jest w `src/data/about.ts`. Bio jest zatwierdzone słowo w słowo i pilnuje go test. Na stronie są tylko imię i bio, bez danych do kontaktu.

## Przed publikacją

Usuń `noindex` z `src/layouts/Page.astro` i zmień `public/robots.txt`. Testy pilnują obu, więc trzeba je wtedy poprawić.

## Skąd są zdjęcia ze sklepu

Amazon Berkeley Objects, (c) Amazon.com, CC BY 4.0, wszystkie zmienione. Źródło: `abo/README-abo.md` w folderze roboczym projektu.

| Produkt | Obraz | Numer produktu | Marka |
|---|---|---|---|
| Kawa | 81fGaa+ArIL | B07462T9FB | Allegro Coffee |
| Butelka | 71WNNejOi1L | B00MHX0EFE | 365 Everyday Value |
| Dzbanki | 81xTOG+Ce9L | B07HSK2H7M | Rivet |
| Lampka | 71L0IBlk8KL | B07B4ZFBWP | Stone & Beam |
| Seria: herbata | 81E6iYfP8-L | B07CN8JW1P | Solimo |
| Seria: detergent | 61Du5OT8HtL | B07WYZK26R | Solimo |
| Seria: mydło | 71Ig84WjBpL | B074HBVVYM | 365 Everyday Value |
| Seria: donica | 81Xd7uhweZL | B07QD6Z6NZ | Rivet |
| Seria: garnek | 81+j6pcisSL | B073Q9VDCS | AmazonBasics |
| Seria: wazon | 81GQWzDxMlL | B078JMJC49 | Rivet |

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
| Graf lampki 30 węzłów, dzbanki w tym samym układzie, kawa i butelka w mniejszym grafie (14 węzłów); ziarna 4101 i 4102, kwadrat 1440 px | `portfolio/graf/strona/README.md`, `product-photo-flux3.json` |
| Graf pary 18 węzłów, złożenie i ruch kamery w skrypcie | `portfolio/graf/strona/README.md`, `coffee-steam-wan22.json` |
| Kawa, wersja 6: 7 zdjęć, 20.84 kredytu (10.66 + 10.18) | `proba/v6/raport.md`, `proba/v6/raport-scenaB.md` |
| Kawa, wersja 8: 3 zdjęcia, 4.10 | `proba/v8-qwen/raport-qwen.md` |
| Kawa, wersja 9: 3 zdjęcia, 13.04 | `proba/v9/raport.md` |
| Kawa, wersja 10: 2 zdjęcia, 5.86 | `proba/v10/raport.md` |
| Kawa, wersja 11: 2 zdjęcia, 7.47 | `proba/v11/raport.md` |
| Kawa, wersje 6-13 razem: 59.62, 19 zdjęć | suma powyższych, zgodna z pulą 60 kredytów |
| Wcześniejsze próby kawy i wazonu: 82.90 razem | `kom-298.txt`, `handoff-trzeci-produkt.txt` |
| Zlecenie butelki: limit 10 kredytów, 2 ujęcia | `portfolio/olejek/zgoda.md` |
| Fragment scenariusza filmu kawy, plan 9 s | `wideo/dynamiczne/scenariusz.md` |
| Cytat z oceny | `proba/oceny-lampka/astra-g1.txt` |
| Muzyka: 16 utworów (4 + 2 + 7 + 3 ujęcia poprawek), na stronie 5: cztery w filmach z galerii i `lampka-retro` w reklamie "An evening at home"; 16.73 kredytu za wszystkie próby (6.58 + 1.05 + 9.10); raporty nie dzielą kosztu na utwory | `noc/BUDZET.md`, wiersze 03:13, 08:44 i 09:00; wybór Bartosza: wiersz 10:07 |
| Muzyka lampki, olejku i dzbanków: finał z samego utworu, skrypt dodał ciche dźwięki przedmiotów | `wideo/reszta/muzyka-3/ocena.md`, `noc/muzyka/mix_muzyka3.py` |
| Film kawy: 6 s, render do 2.75 s | `portfolio/filmy/kawa.mp4`, `strona/film-kawa-zlecenie.md` |
| Film kawy: ujęcie z parą 23.46 kredytu | `wideo/klip-1/raport.md` |
| Film kawy: render za 0 kredytów, krótsze zwolnienie, słońce od pierwszej klatki | `wideo/dynamiczne/poprawki-2.md`, `wideo/dynamiczne/poprawki-3.md` |
| Film kawy: realizm 4/5 i 4/5, ruch 3/5 i 2/5, wysoki lot ziaren, skrócone zbliżenie | `noc/BUDZET.md`, wiersz 03:31; `wideo/dynamiczne/ocena/film-1080/` (`astra.txt`, `neon.txt`) |
| Film olejku: render z Blendera, 0 kredytów, 4.67 s | `noc/BUDZET.md`, wiersze 04:31 i 04:36; `noc/olejek-dzwiek.md` |
| Film dzbanków: nieruszone zdjęcie z FLUX 3 Klein, dwie cytryny to skan 3D "Lemon" z Poly Haven (CC0, https://polyhaven.com/a/lemon), ruch z silnika Bullet (pybullet, kolizje na siatce cytryny), render cytryn i cienia w Blenderze (Cycles) na MacBooku, złożenie w skrypcie, 0 kredytów, 5 s | `wideo/reszta/dzbanki-fizyka/` (`szkic-ruchu-v7/szukaj.py`, `final/warstwy/`, `final/film/dzbanki-cytryny-v1.mp4`) |
| Film dzbanków: ten sam utwór ACE-Step co wcześniej, toczenie i stuknięcie z własnej syntezy | `wideo/reszta/dzbanki-fizyka/final/film/mix.py` |
| Film dzbanków: wcześniejsza wersja, zastąpiona. Wan 2.2 z LoRA lightx2v (4 kroki), klip odwrócony, 6.6 kredytu, 4.5 s | `wideo/reszta/dzbanki-wan/` (`README.md`, `koszt.md`, `skladanie.py`, `graf-wan-i2v.json`), `portfolio/filmy/dzbanki.mp4` |
| Film dzbanków: pierwsza wersja, render z Blendera, odpadła | `noc/BUDZET.md`, wiersz 07:30 |
| Praca nad filmami razem: 46.79 kredytu (para 23.46 + zastąpiony klip dzbanków 6.6 + muzyka 16.73 + rendery 0) | suma wierszy o parze, dzbankach i muzyce w tej tabeli |
| Film lampki: obraz za 0 kredytów | `noc/BUDZET.md`, `noc/strona-film1.md` |
| Film lampki: realizm 5/5 i 4/5, ruch 3/5 i 2/5 | `noc/BUDZET.md`, wiersz 03:07; `wideo/reszta/lampka/ocena/film-1080/` (`astra.txt`, `neon.txt`) |
| Skrócony moment z wiszącym kloszem | `wideo/reszta/lampka/montaz.md` |
| Porównanie modeli: oceny, kredyty, kiedy użyć, ograniczenia | `benchmark/summary.md`, dane surowe `benchmark/wyniki.csv` |
| Chmura i MacBook: czasy, koszty, seedy, wersje modelu (int8, bf16) | `strona/chmura-mac-zlecenie.md`, `mac/README.md`; chmura zmierzona na olejku: `portfolio/olejek/raport.md` (zadanie z dwoma ujęciami) |
| Chmura i MacBook: obrazy | `proba/v13/g2.png`, `portfolio/dzbanki/g2.png`, `portfolio/lampka/g1.png`, `portfolio/olejek/g1.png`; `mac/wyniki/`, `portfolio/olejek/mac-flux3/run1-s4101_00001_.png` |
| Chmura i MacBook: filmy, 85.9 s i 23.46 kredytu, 21 min 13 s i 0 kredytów | `strona/filmy-chmura-mac-zlecenie.md`; `wideo/klip-1/surowy-klip.mp4`, `wideo/klip-1/raport.md`; `mac/wyniki/film-kawa-wan5b/kawa-para-wan5b_00001_.mp4`, `mac/README.md` (także licencja Wan 2.2 5B i VAE) |
| Seria: kolejność, werdykty, powody, kredyty (razem 27.35), 20-39 s, ocena "usable" | `seria/runs/series-1/report.csv`, `seria/runs/series-1/look.json` |
| Seria: naprawa druku za 0 kredytów, 5 z 6, druga próba donicy 4.13 | `seria/runs/series-1-repair/README.md` |
| Seria: kontrola 3 z 62, 0 z 36, 16 z 36, zabezpieczenia | `seria/README.md` |
| Licencje, w tym LoRA lightx2v, UMT5-XXL i Wan 2.1 VAE | `portfolio/graf/licencje.md`, `licencje.md`, muzyka `noc/plan-klipow.md` |
