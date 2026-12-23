#!/bin/sh
set -eu
cd "$(dirname "$0")"

page() {
    awk '
    function paste(file,   line) { while ((getline line < file) > 0) print line; close(file) }
    /@@SHEET@@/ { sub(/@@SHEET@@.*/, ""); print; paste("inspect.css"); print "</style>"; next }
    /@@SCRIPT@@/ { sub(/@@SCRIPT@@.*/, ""); print; paste("walk.js"); paste("inspect.js"); print "</script>"; next }
    { print }
    ' inspect.html
}

case "${1:-html}" in
html) page ;;
blood)
    printf 'namespace hearth\n\npriv const PAGE: str = r###"'
    page
    printf '"###\n'
    ;;
esac
