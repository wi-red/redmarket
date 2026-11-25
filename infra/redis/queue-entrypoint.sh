#!/bin/sh
set -eu

: "${REDIS_API_PASSWORD:?}" "${REDIS_API_JOBS_PASSWORD:?}" "${REDIS_SCRAPER_PASSWORD:?}" "${REDIS_ALERTS_PASSWORD:?}"

digest() { printf %s "$1" | sha256sum | cut -d' ' -f1; }

PERMS="+@all -@dangerous +info +client|setname +client|setinfo"
ACL=/run/redis/users.acl
umask 077

{
  echo "user default off"
  echo "user api on #$(digest "$REDIS_API_PASSWORD") ~rm:q:notify.email:* ~rm:q:maintenance:* ~rm:t:* resetchannels $PERMS"
  echo "user api-jobs on #$(digest "$REDIS_API_JOBS_PASSWORD") ~rm:q:notify.email:* ~rm:q:maintenance:* ~rm:t:* resetchannels $PERMS"
  echo "user scraper on #$(digest "$REDIS_SCRAPER_PASSWORD") ~rm:q:scrape.merchant:* ~rm:q:scrape.deals:* ~rm:q:price.changed:* ~rm:q:deal.created:* resetchannels $PERMS"
  echo "user alerts on #$(digest "$REDIS_ALERTS_PASSWORD") ~rm:q:price.changed:* ~rm:q:deal.created:* ~rm:q:notify.email:* ~rm:q:notify.push:* resetchannels $PERMS"
} > "$ACL"

exec redis-server \
  --aclfile "$ACL" \
  --dir /data \
  --appendonly yes \
  --maxmemory "${REDIS_MAXMEMORY:-256mb}" \
  --maxmemory-policy noeviction
