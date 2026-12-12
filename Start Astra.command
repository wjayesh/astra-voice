#!/bin/zsh
set -e
cd "${0:A:h}"
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
url="http://127.0.0.1:4317"
if curl -fsS "$url" 2>/dev/null | grep -q '<title>Astra Voice</title>'; then
  open "$url"
  exit
fi
(
  for attempt in {1..30}; do
    if curl -fsS "$url" 2>/dev/null | grep -q '<title>Astra Voice</title>'; then
      open "$url"
      break
    fi
    sleep 0.2
  done
) &
PORT=4317 exec node server.js
