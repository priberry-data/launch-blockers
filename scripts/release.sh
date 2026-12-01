#!/bin/sh
# Publishes greenlitlab, then launch-blockers (which pins it), in the right order.
# Each npm step asks for the security key in the browser: press ENTER when npm offers to open it.
set -e
npm whoami >/dev/null 2>&1 || npm login --auth-type=web
cd "$HOME/Developer/greenlitlab"
V=$(node -p 'require("./package.json").version')
if [ "$(npm view greenlitlab version)" != "$V" ]; then npm publish --auth-type=web; fi
cd "$HOME/Developer/launch-blockers"
until [ "$(npm view greenlitlab version)" = "$V" ]; do echo "waiting for npm to show greenlitlab $V..."; sleep 5; done
# An exact pin, not a range: the deploy guard carries copies of greenlitlab's scan files in hooks/, so the copies and
# the dependency must be the same version. Rebuild hooks/ from the installed greenlitlab and commit it.
npm install --no-audit --no-fund "greenlitlab@$V" --save-exact
npm run plugin
git add package.json hooks .claude-plugin
git diff --cached --quiet || git -c user.name=Priberry -c user.email=353032942+priberry-data@users.noreply.github.com commit -m "greenlitlab $V (exact pin); hooks rebuilt from it"
npm test
npm publish --auth-type=web
echo
echo "Both published. Tell Claude: published."
