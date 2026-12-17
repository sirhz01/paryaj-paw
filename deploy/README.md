# Déploiement

La production est sur **Railway** depuis le 17 décembre 2026. La voie VPS, plus bas, n'est pas utilisée aujourd'hui.

## Railway (production)

| Élément | Valeur |
| --- | --- |
| Site | https://paryajpaw.online (adresse de secours : https://paryaj-paw-production.up.railway.app) |
| Serveur | Construit par le [Dockerfile](../Dockerfile) à la racine : API et pages sur la même adresse |
| Base | PostgreSQL de Railway, sauvegardes automatiques chaque jour et chaque semaine |
| DNS | Cloudflare |

### Mettre à jour

```bash
git push
bash deploy/railway.sh
```

Un `git push` seul ne déploie pas, car l'application GitHub de Railway n'a pas accès au dépôt. Le script déploie le dernier commit de `main`, attend la fin et vérifie les pages. Si le déploiement échoue, l'ancienne version reste en ligne. Les migrations de la base s'appliquent au démarrage du serveur.

Prérequis : la CLI Railway, connectée avec `railway login`.

### Réglages du serveur (variables Railway)

| Variable | Rôle |
| --- | --- |
| `DATABASE_URL` | Base PostgreSQL de Railway |
| `JWT_SECRET`, `STAFF_JWT_SECRET`, `AGENT_JWT_SECRET`, `OTP_PEPPER` | Secrets, 32 caractères au moins. Les changer déconnecte tout le monde |
| `TRUST_PROXY=2` | Deux relais devant le serveur. Sans cette valeur exacte, tous les clients partagent la même limite de requêtes |

Les autres variables sont décrites dans [backend/.env.example](../backend/.env.example). Sans passerelle e-mail, le serveur démarre, mais l'envoi de codes par e-mail est refusé (`EMAIL_UNAVAILABLE`).

### Première installation sur une base neuve

`node dist/scripts/init-shop.js réglages.json` (dans `backend/`, avec `DATABASE_URL`, `OWNER_EMAIL` et `OWNER_PASSWORD`) crée les réglages et le compte du propriétaire. Le script refuse une base déjà en service. Le propriétaire crée ensuite ses caissiers et les **autorise** un par un.

### En cas de problème

- Page ou API en panne : `railway logs --service <service>` ou le tableau de bord Railway.
- Revenir en arrière : dans Railway, menu du déploiement précédent → **Rollback**. Les migrations déjà appliquées restent en place.

Vercel n'est plus utilisé. [vercel.json](../vercel.json) ne sert qu'à lui interdire de déployer ce dépôt tant que l'ancien compte reste relié à GitHub.

[neon-to-railway.sh](neon-to-railway.sh) sert seulement si l'ancienne base Neon doit un jour être récupérée : il la copie dans une base séparée, sans toucher à la production.

## VPS (non utilisé)

1. Louer un VPS Ubuntu 22.04/24.04 (1 Go de RAM suffit pour commencer) et un nom de domaine ; créer un enregistrement DNS **A** vers l'IP du VPS.
2. Se connecter en SSH, puis :
   ```bash
   git clone https://github.com/sirhz01/paryaj-paw && cd paryaj-paw/deploy
   sudo DOMAIN=jeu.exemple.com bash setup-vps.sh
   ```
   Le script installe Node 22, PostgreSQL et Caddy (certificat HTTPS automatique), génère les secrets dans `backend/.env`, applique le schéma et lance le service `paryaj-paw`.
3. Créer le compte de la caisse : `cd /opt/paryaj-paw/backend && sudo -u paryaj npm run staff:create -- --email vous@exemple.com --role cashier`
4. Mises à jour depuis GitHub : `sudo bash /opt/paryaj-paw/deploy/update.sh`

### Plusieurs exploitants sur le même serveur

Chaque exploitant (une entreprise indépendante, avec ses points de vente) reçoit **sa propre instance** : sa base PostgreSQL `pp_<nom>`, son service `paryaj-paw@<nom>`, son sous-domaine `<nom>.<domaine>` et ses secrets dans `/etc/paryaj-paw/tenants/<nom>.env`. Le code est partagé ; aucune donnée ne l'est.

Prérequis : l'étape 2 ci-dessus a tourné, et un enregistrement DNS **A** générique `*.<domaine>` pointe vers le VPS.

| Besoin | Commande (dans `/opt/paryaj-paw/deploy`) |
|---|---|
| Créer un exploitant (la 1ʳᵉ fois, avec le domaine et votre adresse) | `sudo BASE_DOMAIN=paryajpaw.online PLATFORM_EMAIL=vous@exemple.com bash add-tenant.sh bank1 patron@bank1.ht` |
| Créer les suivants | `sudo bash add-tenant.sh bank2 patron@bank2.ht` |
| Voir l'état de chacun | `sudo bash tenant-access.sh list` |
| Suspendre / rétablir (données conservées) | `sudo bash tenant-access.sh bank1 off` / `on` |
| Mettre à jour tout le monde | `sudo bash update-all.sh` |
| Sauvegarder toutes les bases | `sudo bash backup-all.sh` |

`add-tenant.sh` affiche une seule fois deux comptes `super_admin` : celui du **propriétaire**, à lui transmettre, et **le vôtre** (éditeur). Le vôtre est désigné par `PLATFORM_ADMIN_EMAIL` : il n'apparaît pas dans la liste des administrateurs de l'exploitant, qui ne peut ni le bloquer, ni changer son mot de passe, ni le supprimer. Le propriétaire crée ensuite lui-même ses caissiers (un par PC) depuis `https://<nom>.<domaine>/admin.html`.

Compter environ 150 Mo de mémoire par instance (ordre de grandeur, non mesuré) : prévoir 2 Go de RAM pour 5 exploitants.

Notes : `PAYMENTS_FAKE=false` (le faux fournisseur est refusé en production) ; un vrai fournisseur de paiement reste à brancher avant d'accepter des dépôts réels. Les journaux : `journalctl -u paryaj-paw -f`.
