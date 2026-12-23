#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
old=$(cat tests/golden/commands.txt)
echo "$old" | sed -n 's/^\$ hearth //p' | while read -r args; do
    echo "\$ hearth $args"
    code=0
    build/hearth $args 2>&1 </dev/null || code=$?
    [ "$code" = 0 ] || echo "[$code]"
done > build/commands.txt
mv build/commands.txt tests/golden/commands.txt
