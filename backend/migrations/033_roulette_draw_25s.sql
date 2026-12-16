-- Roulette : retour à la rotation d'avant la migration 032 (tirage de 25 s au lieu de 7 s), à la demande de l'exploitant.
-- Le tour garde ses 125 s : les 18 s rendues au tirage sont reprises aux mises (108 + 7 + 10 → 90 + 25 + 10), les numéros
-- de tour ne bougent pas. Comme tout changement de durées, s'applique à partir du prochain minuit (heure d'Haïti).
-- Nouvelle version des paramètres (table append-only) : copie de la version courante, toutes colonnes, seul « timings.roulette » change.
-- Sans effet si la roulette n'est plus aux durées posées par la 032 (réglage modifié entre-temps dans l'administration).
INSERT INTO shop_settings (point_of_sale, issuer, terminals, stakes_cents, min_stake_cents, max_stake_cents,
                           max_ticket_cents, max_payout_cents, approval_threshold_cents, top_line_enabled, paytables, created_by,
                           timings, max_number_stake_cents, max_round_payout_cents)
SELECT point_of_sale, issuer, terminals, stakes_cents, min_stake_cents, max_stake_cents,
       max_ticket_cents, max_payout_cents, approval_threshold_cents, top_line_enabled, paytables, created_by,
       jsonb_set(timings, '{roulette}', jsonb_build_object(
         'bet', (timings->'roulette'->>'bet')::int - 18,
         'draw', 25,
         'result', (timings->'roulette'->>'result')::int)),
       max_number_stake_cents, max_round_payout_cents
FROM (SELECT * FROM shop_settings ORDER BY version DESC LIMIT 1) cur
WHERE (timings->'roulette'->>'draw')::int = 7 AND (timings->'roulette'->>'bet')::int >= 38;
