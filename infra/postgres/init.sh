#!/bin/sh
set -eu

: "${POSTGRES_MIGRATOR_PASSWORD:?}" "${POSTGRES_API_PASSWORD:?}" "${POSTGRES_SCRAPER_PASSWORD:?}" "${POSTGRES_ALERTS_PASSWORD:?}"

DATABASES="redmarket"
if [ "${POSTGRES_CREATE_TEST_DB:-0}" = "1" ]; then
  DATABASES="$DATABASES redmarket_test"
fi

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
  -v migrator_pw="$POSTGRES_MIGRATOR_PASSWORD" \
  -v api_pw="$POSTGRES_API_PASSWORD" \
  -v scraper_pw="$POSTGRES_SCRAPER_PASSWORD" \
  -v alerts_pw="$POSTGRES_ALERTS_PASSWORD" <<'SQL'
CREATE ROLE redmarket_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD :'migrator_pw';
CREATE ROLE redmarket_api LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD :'api_pw';
CREATE ROLE redmarket_scraper LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD :'scraper_pw';
CREATE ROLE redmarket_alerts LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD :'alerts_pw';
REVOKE ALL ON DATABASE postgres FROM PUBLIC;
SQL

for db in $DATABASES; do
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
    -v db="$db" <<'SQL'
CREATE DATABASE :"db" OWNER redmarket_migrator;
REVOKE ALL ON DATABASE :"db" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"db" TO redmarket_api, redmarket_scraper, redmarket_alerts;
SQL
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$db" <<'SQL'
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS citext;
ALTER SCHEMA public OWNER TO redmarket_migrator;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO redmarket_api, redmarket_scraper, redmarket_alerts;
SQL
done
