#!/bin/sh
# Serve Wayfinder at http://localhost:${1:-8080}
cd "$(dirname "$0")/web" && echo "Open http://localhost:${1:-8080}" && exec python3 -m http.server "${1:-8080}" --bind 127.0.0.1
