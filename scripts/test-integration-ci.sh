#!/usr/bin/env bash
set -euo pipefail

project=seul-store-local
network=seul-local
database="supabase_db_$project"
fixture=supabase/functions/.env

# This runner owns the network, containers and volumes it creates.
test "${GITHUB_ACTIONS:-}" = true
test "$(./node_modules/.bin/supabase --version)" = 3.5.0
test "$(docker info --format '{{.OSType}}')" = linux
test ! -e supabase/.temp/project-ref
test ! -e "$fixture"
test -z "$(docker ps -aq --filter "name=$project")"
test -z "$(docker volume ls -q --filter "name=$project")"
docker network create --driver bridge \
  --opt com.docker.network.bridge.host_binding_ipv4=127.0.0.1 "$network"

cleanup() {
  local result=$?
  rm -f -- "$fixture"
  if (( result != 0 )); then
    docker ps -a --filter "name=$project" --format '{{.Names}} | {{.Status}} | {{.Ports}}'
  fi
  if ! npm run supabase:stop -- --no-backup; then result=1; fi
  if ! docker network rm "$network"; then result=1; fi
  exit "$result"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

check_profile() {
  local profile=$1 service
  local services=(db auth inbucket kong rest)
  if [[ "$profile" == edge ]]; then services+=(edge_runtime); fi
  local containers=()
  for service in "${services[@]}"; do
    containers+=("supabase_${service}_$project")
  done
  local actual expected
  actual=$(docker ps --filter "name=$project" --format '{{.Names}}' | sort)
  expected=$(printf '%s\n' "${containers[@]}" | sort)
  test "$actual" = "$expected"
  test "$(docker inspect --format '{{.State.Health.Status}}' "$database")" = healthy
  docker inspect --format '{"state":{{json .State}},"network":{{json .NetworkSettings}}}' "${containers[@]}" |
    node --input-type=module -e '
      import assert from "node:assert/strict";
      import { readFileSync } from "node:fs";
      for (const line of readFileSync(0, "utf8").trim().split("\n")) {
        const { state, network: { Networks, Ports } } = JSON.parse(line);
        assert.ok(state.Running && !state.OOMKilled);
        if (state.Health) assert.equal(state.Health.Status, "healthy");
        assert.deepEqual(Object.keys(Networks), ["seul-local"]);
        for (const bindings of Object.values(Ports ?? {})) {
          for (const { HostIp } of bindings ?? []) {
            assert.ok(["127.0.0.1", "::1"].includes(HostIp), "Puerto fuera de loopback");
          }
        }
      }'
}

sql() {
  docker exec -i "$database" psql -XqAt -U postgres -v ON_ERROR_STOP=1
}

npm run supabase:start:api
check_profile api
node scripts/test-api-boundary-local.mjs --disposable
node scripts/test-public-catalog-local.mjs --disposable
node scripts/test-auth-abuse-local.mjs --disposable
npm run supabase:stop -- --no-backup

umask 077
admin_password=$(openssl rand -hex 24)
worker_password=$(openssl rand -hex 24)
worker_key=$(openssl rand -hex 24)
for secret in "$admin_password" "$worker_password" "$worker_key"; do
  printf '::add-mask::%s\n' "$secret"
done
cat > "$fixture" <<EOF
SEUL_AUTH_ISSUER=http://127.0.0.1:54321/auth/v1
SEUL_ADMIN_ORIGINS=http://127.0.0.1:5173
SEUL_LOCAL_MAILPIT_URL=http://supabase_inbucket_$project:8025
SEUL_INVITATION_REDIRECT=http://127.0.0.1:5173/admin/accept-invitation
SEUL_MEDIA_SIGNING_FIXTURE=v1
SEUL_ADMIN_DB_URL=postgres://seul_admin_edge:$admin_password@db:5432/postgres?sslmode=disable
SEUL_MEDIA_RECONCILE_FIXTURE=1
SEUL_MEDIA_WORKER_DB_URL=postgres://seul_media_worker:$worker_password@db:5432/postgres?sslmode=disable
SEUL_MEDIA_WORKER_KEY=$worker_key
EOF

npm run supabase:start:edge
check_profile edge
sql >/dev/null <<SQL
create extension if not exists pg_cron;
create extension if not exists pg_net;
alter role seul_media_worker login password '$worker_password';
select vault.create_secret('http://kong:8000/functions/v1/media-reconcile','seul_media_worker_url');
select vault.create_secret('$worker_key','seul_media_worker_key');
SQL
node scripts/test-media-worker-local.mjs --disposable

npm run supabase:reset:local
check_profile edge
sql >/dev/null <<SQL
create extension if not exists pg_cron;
alter role seul_admin_edge login password '$admin_password';
SQL
SEUL_TEST_TURNSTILE_STUB=1 node scripts/test-admin-onboarding-local.mjs --disposable --media-fixture
