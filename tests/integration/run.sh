#!/usr/bin/env bash
# Integration tests: the real Netlify functions talk, through the real supabase-js client and a real
# PostgREST server, to a real throw-away PostgreSQL database built from db/*.sql. Only Gmail is faked.
#
# Requirements: PostgreSQL 14+ binaries (initdb, pg_ctl, psql), the PostgREST binary, Node 20+, curl.
#   PGBIN=/path/to/postgres/bin   (auto-detected if initdb is on PATH or under /usr/lib/postgresql)
#   POSTGREST=/path/to/postgrest  (auto-detected if on PATH; download: github.com/PostgREST/postgrest/releases)
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

if [ -z "${PGBIN:-}" ]; then
  if command -v initdb >/dev/null 2>&1; then PGBIN="$(dirname "$(command -v initdb)")"
  else PGBIN="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)"; fi
fi
POSTGREST="${POSTGREST:-$(command -v postgrest || true)}"
[ -x "${PGBIN:-}/initdb" ] || { echo "PostgreSQL binaries not found. Set PGBIN=/path/to/postgres/bin" >&2; exit 2; }
[ -n "$POSTGREST" ] || { echo "PostgREST not found. Get it from github.com/PostgREST/postgrest/releases and set POSTGREST=/path/to/postgrest" >&2; exit 2; }

PGPORT="${PGPORT:-55432}"; PGRST_PORT="${PGRST_PORT:-3010}"; PROXY_PORT="${PROXY_PORT:-3011}"
WORK="$(mktemp -d)"
# PostgreSQL refuses to run as root (e.g. inside a container): then use the 'postgres' OS user.
as_pg() { if [ "$(id -u)" = 0 ]; then chown postgres "$WORK" 2>/dev/null || true; su postgres -c "$*"; else bash -c "$*"; fi; }

PIDS=()
cleanup() {
  [ "${#PIDS[@]}" -gt 0 ] && kill "${PIDS[@]}" 2>/dev/null || true
  as_pg "'$PGBIN/pg_ctl' -D '$WORK/data' stop -m fast" >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT
trap 'exit 130' INT TERM HUP   # Ctrl-C or a timeout also stops the database and servers cleanly

as_pg "'$PGBIN/initdb' -D '$WORK/data' -A trust -U postgres" >/dev/null
as_pg "'$PGBIN/pg_ctl' -D '$WORK/data' -o '-p $PGPORT -k $WORK' -l '$WORK/pg.log' -w start" >/dev/null
export PATH="$PGBIN:$PATH" PGHOST="$WORK" PGPORT PGUSER=postgres

# Roles that Supabase provides out of the box, then every migration in order.
psql -q -c "create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;"
for f in "$ROOT"/db/0*.sql; do psql -q -v ON_ERROR_STOP=1 -f "$f"; done
psql -q -c "grant all on all tables in schema public to service_role; grant usage on schema public to anon, authenticated, service_role;"

SECRET="$(node -e "console.log(require('crypto').randomBytes(24).toString('hex'))")"
cat > "$WORK/pgrst.conf" <<EOC
db-uri = "postgres://postgres@/postgres?host=$WORK&port=$PGPORT"
db-schemas = "public"
db-anon-role = "anon"
jwt-secret = "$SECRET"
server-host = "127.0.0.1"
server-port = $PGRST_PORT
EOC
"$POSTGREST" "$WORK/pgrst.conf" >"$WORK/pgrst.log" 2>&1 & PIDS+=($!)
UPSTREAM_PORT="$PGRST_PORT" PROXY_PORT="$PROXY_PORT" node "$ROOT/tests/integration/proxy.mjs" & PIDS+=($!)

# A service_role token signed with the throw-away secret (what Supabase's secret key is, in effect).
JWT="$(node -e "
const c=require('crypto'),b=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
const h=b({alg:'HS256',typ:'JWT'}),p=b({role:'service_role'});
console.log(h+'.'+p+'.'+c.createHmac('sha256','$SECRET').update(h+'.'+p).digest('base64url'))")"

# Wait until PostgREST has loaded the schema and answers real queries (not just until the port is open).
ready=0
for _ in $(seq 1 60); do
  code="$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $JWT" "http://127.0.0.1:$PGRST_PORT/bookings?limit=1" || true)"
  [ "$code" = "200" ] && { ready=1; break; }; sleep 0.5
done
[ "$ready" = 1 ] || { echo "PostgREST did not become ready; log:" >&2; cat "$WORK/pgrst.log" >&2; exit 3; }

export SUPABASE_URL="http://127.0.0.1:$PROXY_PORT" SUPABASE_SECRET_KEY="$JWT" \
  SIGNING_SECRET=test-signing-secret IP_SALT=test-ip-salt SITE_URL=https://site.test \
  OPERATOR_EMAIL=op@example.com GMAIL_USER=studio@example.com GMAIL_APP_PASSWORD=unused
cd "$ROOT" && node tests/integration/integration.test.mjs
