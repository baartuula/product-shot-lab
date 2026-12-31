#!/bin/bash
# Całe sprawdzenie sekcji "An evening at home" na MacBooku jednym poleceniem: czyste klony, build, testy, zrzuty, strona "przed i po".
#   bash scripts/evening-mac.sh <SHA po> [SHA przed] [pusty folder na wyniki]
# Kod wyjścia 0 tylko wtedy, gdy wszystko przeszło. Zrzuty i strona powstają także po nieudanych testach.
set -uo pipefail
AFTER=${1:?Podaj SHA wersji po}
BEFORE=${2:-03fbf3f}
OUT=${3:-$(mktemp -d "${TMPDIR:-/tmp}/evening.XXXXXX")}
REPO=$(git -C "$(dirname "$0")" remote get-url origin)
mkdir -p "$OUT" && OUT=$(cd "$OUT" && pwd)
[ -z "$(ls -A "$OUT")" ] || { echo "Folder $OUT nie jest pusty"; exit 2; }
mkdir "$OUT/logi" "$OUT/przed" "$OUT/po"
FAILED=0
PIDS=()
trap '[ ${#PIDS[@]} -eq 0 ] || kill "${PIDS[@]}" 2>/dev/null' EXIT

step() { # nazwa, polecenie; pełny log w logi/<nazwa>.log
  local name=$1; shift
  if "$@" > "$OUT/logi/$name.log" 2>&1; then echo "OK    $name"; else echo "BŁĄD  $name (logi/$name.log)"; tail -25 "$OUT/logi/$name.log"; FAILED=1; return 1; fi
}
prepare() { # folder, SHA: nowy klon i nowe paczki, więc bez starego dist i pamięci podręcznej
  git clone --quiet "$REPO" "$1" && cd "$1" && git checkout --quiet --detach "$2" &&
    rm -rf dist dist-probne .astro node_modules && npm ci && rm -rf node_modules/.astro node_modules/.vite && git log -1 --format='%H %s'
}
before() { prepare "$OUT/repo-przed" "$BEFORE" && npm run build && npm run build:probne; }
after() { prepare "$OUT/repo-po" "$AFTER"; }
in_after() { cd "$OUT/repo-po" && "$@"; }
known() { # benchmark i nagłówek na starej wersji: czy te błędy były już wcześniej
  cd "$OUT/repo-przed" && WYNIKI="$OUT/logi/przed" npx playwright test benchmark.spec.ts hero.spec.ts --project=1440 --project=390
}
serve() { # folder, port
  (cd "$1" && STRICT_PORT=1 exec npx astro preview --ignore-lock --host 127.0.0.1 --port "$2") > "$OUT/logi/serwer-$2.log" 2>&1 &
  PIDS+=($!)
  for _ in $(seq 60); do curl -fs "http://127.0.0.1:$2/" > /dev/null && return 0; sleep 0.5; done
  return 1
}

(before) > "$OUT/logi/przed-build.log" 2>&1 &
BEFORE_PID=$!
step po-paczki after || { wait $BEFORE_PID; exit 1; }
step po-check in_after npm run check
if wait $BEFORE_PID; then echo "OK    przed-build"; else echo "BŁĄD  przed-build"; tail -25 "$OUT/logi/przed-build.log"; FAILED=1; fi
[ -f "$OUT/repo-po/dist/index.html" ] && [ -f "$OUT/repo-przed/dist/index.html" ] || { echo "Brak zbudowanej strony"; exit 1; }

# Obie wersje są już zbudowane, więc testy ruszają bez drugiego buildu.
step po-e2e in_after env WYNIKI="$OUT/testy" npx playwright test --project=1440 --project=390
if (known) > "$OUT/logi/przed-e2e.log" 2>&1; then echo "INFO  przed: benchmark i hero przechodzą"; else echo "INFO  przed: błędy benchmark i hero były już na $BEFORE:"; grep -E "^ +[0-9]+ (failed|passed|skipped)|^    \[" "$OUT/logi/przed-e2e.log"; fi

if serve "$OUT/repo-przed" 47331 && serve "$OUT/repo-po" 47332; then
  step zrzuty-przed in_after env BASE_URL=http://127.0.0.1:47331 WYNIKI="$OUT/przed" node scripts/evening-przed-po.mjs przed
  step zrzuty-po in_after env BASE_URL=http://127.0.0.1:47332 WYNIKI="$OUT/po" node scripts/evening-przed-po.mjs po
  step po-webkit in_after env BASE_URL=http://127.0.0.1:47332 WYNIKI="$OUT/po" node scripts/evening-webkit.mjs
  RESULTS=()
  [ -f "$OUT/testy/wynik.json" ] && RESULTS=("$OUT/testy/wynik.json")
  step strona-html in_after node scripts/evening-przed-po.mjs strona "$OUT/przed" "$OUT/po" "$BEFORE" "$AFTER" ${RESULTS[@]+"${RESULTS[@]}"}
else echo "BŁĄD  serwer (logi/serwer-*.log)"; FAILED=1; fi

echo "Strona: $OUT/po/przed-i-po.html"
echo "Wyniki: $OUT"
exit $FAILED
