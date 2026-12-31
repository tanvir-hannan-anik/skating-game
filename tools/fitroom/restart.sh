#!/bin/sh
# Restart the fitting room (only the program listening on its own port 5210)
cd "$(dirname "$0")/../.."
P=$(netstat -ano | grep "127.0.0.1:5210 .*LISTENING" | awk '{print $NF}' | head -1)
[ -n "$P" ] && taskkill //F //PID "$P" >/dev/null
nohup npx vite --config tools/fitroom/vite.config.mjs > .wrangler/fitroom.log 2>&1 &
for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do curl -s -o /dev/null http://127.0.0.1:5210/choice && echo up && exit 0; sleep 0.5; done; echo down
