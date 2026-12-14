#!/bin/zsh
# Launch the private, local copy in the player's default browser.
set -eu
cd -- "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null || ! node -e 'process.exit(+process.versions.node.split(".")[0] < 24 ? 1 : 0)'; then
  print "The shared leaderboard needs Node 24 or newer. Opening the offline edition."
  if [[ -f "Goat Lips - Back Deck Rush.html" ]]; then
    exec /usr/bin/open "Goat Lips - Back Deck Rush.html"
  fi
  exec /usr/bin/open "index.html"
fi
if [[ ! -d node_modules/@napi-rs/canvas || ! -d node_modules/obscenity ]]; then
  npm ci --omit=dev --no-audit --no-fund
fi
if /usr/bin/curl -fsS --max-time 1 http://127.0.0.1:4317/ 2>/dev/null | /usr/bin/grep -q 'id="house-settings"'; then
  exec /usr/bin/open 'http://127.0.0.1:4317/'
fi
print "Keep this window open while playing. Press Control-C to stop the game."
export GOAT_OPEN=1
exec node server/start.mjs
