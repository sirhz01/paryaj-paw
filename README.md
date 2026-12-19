# paryaj-paw

Système de la boutique Paryaj Paw : 4 jeux en HTG (roulette américaine, Keno 20/80, Lucky Six, Lucky X), caisse, écrans TV, administration et application Windows. Cahiers des charges : [Keno](Cahier_des_charges_Keno.pdf), [4 jeux](Cahier_des_charges_4_jeux.pdf).

**En ligne : https://paryajpaw.online**, hébergé entièrement sur Railway (un serveur qui sert l'API et les pages, une base PostgreSQL). Le nom de domaine est géré chez Cloudflare.

| Adresse | Page |
| --- | --- |
| `/` ou `/admin` | Administration (propriétaire) |
| `/caisse.html` | Caisse (caissiers) |
| `/roulette.html`, `/keno.html`, `/luckysix.html`, `/luckyx.html` | Écrans TV |
| `/telecharger.html` | Téléchargement de l'application Windows |

## Mettre une modification en ligne

```bash
git push                    # 1. envoyer le code sur GitHub (ne déploie pas)
bash deploy/railway.sh      # 2. déployer sur Railway, attendre la fin, vérifier que le site répond
```

Détails, réglages du serveur et première installation : [deploy/README.md](deploy/README.md).

## Contenu du dépôt

| Dossier | Contenu |
| --- | --- |
| [backend/](backend/) | API NestJS + PostgreSQL : tours, tickets, caisse, rapports, administration. Contient aussi les comptes joueurs et les jeux en ligne, qu'aucune page publiée n'utilise |
| Pages `.html`, [js/](js/), [css/](css/), [assets/](assets/) | Front de la boutique (HTML/JS pur) : administration, caisse, écrans TV |
| [web/](web/) | `scripts/copy-shop.mjs` prépare les pages mises en ligne (`web/dist`) ; `src/` est un site joueurs (React) non publié |
| [desktop/](desktop/) | Application Windows (caisse + écrans TV) |
| [deploy/](deploy/) | Déploiement Railway ; ancienne voie VPS |
| [docs/guides/](docs/guides/) | Guide technique de chaque jeu : règles, temps, gains, RTP |

## Fonctionnement des jeux

- Le serveur décide de tout (tirage, gains, paiements) ; les écrans et la caisse ne font qu'afficher.
- La **roulette** et le **Lucky Six** tournent en permanence. Le **Keno** et le **Lucky X** se mettent en pause quand aucun caissier n'est connecté.
- Temps, limites et taux de gain se règlent dans l'administration. Un changement de temps s'applique à minuit, heure d'Haïti.
- Taux de retour (RTP) depuis le 19 décembre 2026 : environ 10 % sur les quatre jeux (la maison garde 90 % en moyenne) ; roulette : numéro plein 3,8, jamais moins de 1,1 (six lignes 17,37 %, chances simples 52,11 %). Les cotes en vigueur sont dans l'administration.

## Caissiers

1. Administration → **Caissiers** : créer le compte (adresse e-mail et mot de passe), puis **Autoriser**. Un compte non autorisé ne peut pas se connecter.
2. Connexion refusée : comparer l'adresse lettre par lettre avec la liste des caissiers. Après 5 essais en une minute, le compte attend une minute ; après 10 échecs, il est bloqué 15 minutes. Les autres caisses ne sont pas touchées.

## Travailler en local

```bash
cd backend && npm install && npm run build
npm run demo        # sans PostgreSQL : base locale, comptes de démo affichés dans la console
```

Puis ouvrir http://localhost:3000/ (ou http://<adresse IP de la machine>:3000/ depuis un autre poste du réseau local).

**Sans serveur**, les pages passent en mode démo : tirages simulés dans le navigateur, tickets dans `localStorage`, bandeau « démo » sur la caisse.

Touche **F** = plein écran sur les écrans TV ; `?shift=30` décale l'horloge (démo) ; `?api=…` choisit une autre adresse d'API.

## Pages légales et référencement

- [cgu.html](cgu.html) et [rgpd.html](rgpd.html) : les champs jaunes `[...]` sont à compléter par l'exploitant et à faire valider par un juriste.
- Bannière cookies : `js/consent.js`. L'analytics (`ANALYTICS` en tête du fichier, vide par défaut) ne se charge qu'après « Accepter ».
- HTTP est redirigé vers HTTPS ; toute page inconnue renvoie `404.html`.
