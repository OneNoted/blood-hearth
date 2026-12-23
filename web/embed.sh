#!/bin/sh
set -eu
cd "$(dirname "$0")"
awk -v q='"###' '
function paste(file,   line) { while ((getline line < file) > 0) print line; close(file) }
BEGIN { printf "namespace hearth\n\nconst PAGE_HEAD: str = r###\"" }
{
    if (match($0, /@@[A-Z]+@@/)) {
        mark = substr($0, RSTART, RLENGTH); before = substr($0, 1, RSTART - 1); after = substr($0, RSTART + RLENGTH)
        printf "%s", before
        if (mark == "@@DATA@@") printf "%s\n\nconst PAGE_TAIL: str = r###\"", q
        else { print ""; paste(mark == "@@SHEET@@" ? "inspect.css" : "inspect.js") }
        print after
    } else print
}
END { print q }
' inspect.html
