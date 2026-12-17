#!/usr/bin/env bash
# Copie la base Neon vers une base neuve du Postgres de Railway, puis compare chaque table (nombre de lignes et empreinte du
# contenu) et chaque séquence. Ne modifie jamais la source, n'écrase jamais une base existante, ne bascule rien tout seul.
# Usage : deploy/neon-to-railway.sh [base_cible]     (défaut : paryajpaw)
# Source : NEON_DATABASE_URL, sinon la ligne NEON_DATABASE_URL= du fichier .env.neon à la racine (hors dépôt).
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."

TARGET_DB="${1:-paryajpaw}"
PROJECT=971b4c2c-8870-4e6e-97e6-d38b54ef4f57
ENVIRONMENT=8ae65408-8ac4-4d01-b4ab-1e67454ca14b
PORT="${TUNNEL_PORT:-15439}"
BACKUP_DIR="${BACKUP_DIR:-$HOME/paryaj-paw-sauvegardes}"
WORK="$(mktemp -d)"
TUNNEL=""
cleanup() { [ -n "$TUNNEL" ] && kill "$TUNNEL" 2>/dev/null; rm -rf "$WORK"; }
trap cleanup EXIT

[[ "$TARGET_DB" =~ ^[a-z][a-z0-9_]*$ ]] || { echo "Nom de base invalide : $TARGET_DB"; exit 2; }
SRC="${NEON_DATABASE_URL:-$(sed -n 's/^NEON_DATABASE_URL=//p' .env.neon 2>/dev/null | tail -1 | tr -d "\"' \r")}"
[[ "$SRC" == postgres*://* ]] || { echo "NEON_DATABASE_URL est vide dans .env.neon"; exit 2; }
SRC="${SRC/-pooler./.}"   # pg_dump veut la connexion directe, pas le répartiteur

echo "1/4 Sauvegarde de la source…"
mkdir -p "$BACKUP_DIR"
DUMP="$BACKUP_DIR/neon-$(date +%Y%m%d-%H%M%S).dump"
pg_dump "$SRC" --format=custom --schema=public --no-owner --no-privileges --file="$DUMP"
echo "    $DUMP ($(du -h "$DUMP" | cut -f1))"

echo "2/4 Connexion à Railway…"
railway connect Postgres --project "$PROJECT" --environment "$ENVIRONMENT" --tunnel-only --port "$PORT" >"$WORK/tunnel.log" 2>&1 &
TUNNEL=$!
export PGPASSFILE="$WORK/pgpass"
railway variable list --project "$PROJECT" --environment "$ENVIRONMENT" --service Postgres --json \
  | python3 -c "import json,sys; d=json.load(sys.stdin); print('localhost:$PORT:*:'+d['POSTGRES_USER']+':'+d['POSTGRES_PASSWORD'])" >"$PGPASSFILE"
DEST="host=localhost port=$PORT user=$(cut -d: -f4 "$PGPASSFILE")"
for _ in $(seq 1 30); do psql "$DEST dbname=postgres" -Atc 'SELECT 1' >/dev/null 2>&1 && break; sleep 1; done
psql "$DEST dbname=postgres" -Atc 'SELECT 1' >/dev/null || { echo "Tunnel Railway indisponible"; exit 1; }

if [ "$(psql "$DEST dbname=postgres" -Atc "SELECT count(*) FROM pg_database WHERE datname = '$TARGET_DB'")" != 0 ]; then
  echo "La base « $TARGET_DB » existe déjà sur Railway : arrêt, rien n'a été modifié."; exit 1
fi

echo "3/4 Restauration dans « $TARGET_DB »…"
psql "$DEST dbname=postgres" -qc "CREATE DATABASE $TARGET_DB TEMPLATE template0 ENCODING 'UTF8'"
# Le schéma public existe déjà dans une base neuve : on saute sa seule ligne de création.
pg_restore --list "$DUMP" | grep -v ' SCHEMA - public ' >"$WORK/list"
pg_restore --dbname="$DEST dbname=$TARGET_DB" --use-list="$WORK/list" --no-owner --no-privileges --exit-on-error --single-transaction "$DUMP"

echo "4/4 Comparaison…"
fingerprint() { # connexion → « table|lignes|empreinte » et « séquence|valeur »
  psql "$1" -qAt -v ON_ERROR_STOP=1 <<'SQL'
SET timezone = 'UTC'; SET extra_float_digits = 1;
SELECT format('SELECT %L, count(*), md5(coalesce(string_agg(h, '''' ORDER BY h COLLATE "C"), '''')) FROM (SELECT md5(t::text) AS h FROM public.%I t) x', tablename, tablename)
  FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename COLLATE "C" \gexec
SELECT format('SELECT %L, last_value, is_called FROM public.%I', 'seq ' || sequencename, sequencename)
  FROM pg_sequences WHERE schemaname = 'public' ORDER BY sequencename COLLATE "C" \gexec
SQL
}
fingerprint "$SRC" >"$WORK/src"
fingerprint "$DEST dbname=$TARGET_DB" >"$WORK/dst"
if ! diff "$WORK/src" "$WORK/dst" >"$WORK/diff"; then
  echo "DIFFÉRENCES entre la source et la copie :"; cut -d'|' -f1,2 "$WORK/diff"; exit 1
fi
echo "    identique : $(grep -vc '^seq ' "$WORK/src") tables, $(grep -c '^seq ' "$WORK/src") séquences"
grep -v '^seq ' "$WORK/src" | awk -F'|' '$2 > 0 { printf "    %-28s %s\n", $1, $2 }'
echo "Copie terminée dans « $TARGET_DB ». Le serveur n'utilise cette base qu'après avoir changé DATABASE_URL."
