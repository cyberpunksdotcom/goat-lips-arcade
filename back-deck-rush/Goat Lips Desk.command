#!/bin/zsh
# Owner-only actions on the machine that stores the leaderboard.
set -eu
cd -- "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if [[ ! -d node_modules/obscenity ]]; then
  npm ci --omit=dev --no-audit --no-fund
fi
while true; do
  node tools/house.mjs summary
  print ""
  print "[1] Export player contacts   [2] Export winner contact   [3] Show Page post status"
  print "[R] Refresh                  [Q] Quit"
  read -r "choice?Choose an action > "
  case "$choice" in
    1|2)
      if [[ "$choice" == 1 ]]; then
        kind=export
      else
        kind=winner
      fi
      print "The CSV contains private details. Store it securely and avoid sharing it."
      read -r "answer?Save a private CSV and reveal it in Finder? [y/N] "
      if [[ "$answer" == [yY] ]]; then
        folder="$HOME/Downloads/Goat Lips Private"
        /bin/mkdir -p -m 700 -- "$folder"
        output="$folder/$(/bin/date +%Y-%m-%d-%H%M%S)-$kind-contacts.csv"
        node tools/house.mjs "$kind" "$output"
        if [[ -f "$output" ]]; then /usr/bin/open -R "$output"; fi
      fi ;;
    3) node tools/house.mjs posts ;;
    [qQ]|'') break ;;
  esac
done
