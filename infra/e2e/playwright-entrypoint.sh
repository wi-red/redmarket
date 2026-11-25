#!/bin/sh
set -eu

NSSDB="$HOME/.pki/nssdb"
mkdir -p "$NSSDB"
certutil -d "sql:$NSSDB" -N --empty-password
certutil -d "sql:$NSSDB" -A -t "C,," -n rm-e2e -i /ca/root.crt

exec "$@"
