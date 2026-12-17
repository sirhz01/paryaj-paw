#!/usr/bin/env bash
# Met en ligne sur Railway le dernier commit de la branche main, attend la fin, puis vérifie que le site répond.
# Un « git push » seul ne déploie pas : l'application GitHub de Railway n'a pas accès au dépôt.
#
#   Usage :  git push && bash deploy/railway.sh
#
# Prérequis : la CLI Railway connectée (railway login) et python3. Aucun secret ici : ce sont des identifiants, pas des clés.
set -euo pipefail
cd "$(dirname "$0")/.."

PROJECT="${RAILWAY_PROJECT_ID:-971b4c2c-8870-4e6e-97e6-d38b54ef4f57}"
ENVIRONMENT="${RAILWAY_ENVIRONMENT_ID:-8ae65408-8ac4-4d01-b4ab-1e67454ca14b}"
SERVICE="${RAILWAY_SERVICE_ID:-3649a547-8921-4368-b01e-8b189ab1071f}"
SITE="${SITE_URL:-https://paryajpaw.online}"

git fetch -q origin main
COMMIT="$(git rev-parse origin/main)"
[[ "$(git rev-parse HEAD)" == "$COMMIT" ]] || { echo "Le dernier commit n'est pas sur GitHub : faites d'abord « git push »." >&2; exit 1; }
[[ -z "$(git status --porcelain)" ]] || echo "Attention : des fichiers modifiés ne sont pas dans ce déploiement."

echo "→ Déploiement de ${COMMIT:0:7} : $(git log -1 --format=%s)"
railway api 'mutation d($s:String!,$e:String!,$c:String){ serviceInstanceDeployV2(serviceId:$s,environmentId:$e,commitSha:$c) }' \
  --variables "{\"s\":\"$SERVICE\",\"e\":\"$ENVIRONMENT\",\"c\":\"$COMMIT\"}" >/dev/null

# État du déploiement le plus récent de ce commit (la liste va du plus récent au plus ancien).
status() {
  railway deployment list --project "$PROJECT" --environment "$ENVIRONMENT" --service "$SERVICE" --json |
    python3 -c 'import json,sys
print(next((d["status"] for d in json.load(sys.stdin) if (d.get("meta") or {}).get("commitHash") == sys.argv[1]), "ATTENTE"))' "$COMMIT"
}
for _ in $(seq 1 90); do
  sleep 8
  STATE="$(status || echo ATTENTE)"
  case "$STATE" in
    SUCCESS) break ;;
    FAILED | CRASHED | REMOVED | SKIPPED | NEEDS_APPROVAL) echo "Échec du déploiement : $STATE (l'ancienne version reste en ligne)." >&2; exit 1 ;;
  esac
done
[[ "$STATE" == SUCCESS ]] || { echo "Toujours en cours après 12 minutes : $STATE" >&2; exit 1; }

for path in / /caisse.html /roulette.html /keno.html /luckysix.html /luckyx.html /api/v1/shop/state; do
  CODE="$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 --retry 3 --retry-all-errors "$SITE$path" || true)"
  [[ "$CODE" == 200 ]] || { echo "$SITE$path répond $CODE" >&2; exit 1; }
done
echo "✓ En ligne : $SITE"
