#!/bin/sh
set -eu

: "${REDIS_RATELIMIT_API_PASSWORD:?}"

digest() { printf %s "$1" | sha256sum | cut -d' ' -f1; }

ACL=/run/redis/users.acl
umask 077

{
  echo "user default off"
  echo "user api on #$(digest "$REDIS_RATELIMIT_API_PASSWORD") ~* resetchannels +@all -@dangerous +info +client|setname +client|setinfo"
} > "$ACL"

exec redis-server \
  --aclfile "$ACL" \
  --save "" \
  --appendonly no \
  --maxmemory 64mb \
  --maxmemory-policy allkeys-lru
