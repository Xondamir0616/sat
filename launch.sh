#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
if [[ ${1:-} == test ]]; then exec python3 tests/run_tests.py; fi
exec python3 server/server.py "$@"
