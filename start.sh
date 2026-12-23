#!/usr/bin/env bash
# Startar Citywerk: läser .env, startar servern och öppnar webbläsaren.
#   ./start.sh              → http://localhost:8290
#   PORT=9000 ./start.sh    → en annan port
#   NO_OPEN=1 ./start.sh    → öppna inte webbläsaren
set -euo pipefail
cd "$(dirname "$0")"

# Nycklar och CITYWERK_*-inställningar: servern läser dem ur miljön, inte ur en fil.
if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi

PORT="${PORT:-8290}"
URL="http://localhost:$PORT"

open_browser() {
  [ -n "${NO_OPEN:-}" ] && return 0
  if command -v open >/dev/null 2>&1; then open "$URL"
  elif command -v xdg-open >/dev/null 2>&1; then xdg-open "$URL" >/dev/null 2>&1 || true
  fi
}

command -v node >/dev/null 2>&1 || { echo "Node.js saknas (https://nodejs.org)." >&2; exit 1; }

# Redan igång? Visa den bara.
if lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Port $PORT är upptagen, öppnar $URL"
  echo "(stoppa den med: kill \$(lsof -ti tcp:$PORT -sTCP:LISTEN))"
  open_browser
  exit 0
fi

if [ -z "${OPENROUTER_API_KEY:-}" ]; then
  echo "Obs: OPENROUTER_API_KEY saknas. Simulatorn fungerar, men inte assistenten eller researchen av nya stadsdelar."
fi

# Öppna webbläsaren när servern svarar och lämna sedan terminalen till servern.
(
  for _ in $(seq 1 50); do
    if curl -s -o /dev/null "$URL"; then open_browser; exit 0; fi
    sleep 0.2
  done
) &

export PORT
exec node server.mjs
