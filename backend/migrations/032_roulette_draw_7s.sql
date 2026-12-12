-- Roulette : la roue tourne 4 à 5 s avant que la bille tombe dans sa case (tirage de 7 s au lieu de 25 s), à la demande
-- de l'exploitant. L'écran TV fait tomber la bille 4 s avant la fin du tirage et la pose 2,4 s avant : 3 s puis 4,6 s.
-- Le tour garde la même durée : les secondes retirées au tirage sont ajoutées aux mises (90 + 25 + 10 → 108 + 7 + 10 = 125 s),
-- les numéros de tour ne bougent pas. Comme tout changement de durées, s'applique à partir du prochain minuit (heure d'Haïti).
-- Nouvelle version des paramètres (table append-only) : copie de la version courante, toutes colonnes, seul « timings.roulette » change.
INSERT INTO shop_settings (point_of_sale, issuer, terminals, stakes_cents, min_stake_cents, max_stake_cents,
                           max_ticket_cents, max_payout_cents, approval_threshold_cents, top_line_enabled, paytables, created_by,
                           timings, max_number_stake_cents, max_round_payout_cents)
SELECT point_of_sale, issuer, terminals, stakes_cents, min_stake_cents, max_stake_cents,
       max_ticket_cents, max_payout_cents, approval_threshold_cents, top_line_enabled, paytables, created_by,
       jsonb_set(t, '{roulette}', jsonb_build_object(
         'bet', (t->'roulette'->>'bet')::int + GREATEST((t->'roulette'->>'draw')::int - 7, 0),
         'draw', 7,
         'result', (t->'roulette'->>'result')::int)),
       max_number_stake_cents, max_round_payout_cents
FROM (
  SELECT s.*, COALESCE(s.timings, '{"roulette":{"bet":25,"draw":11,"result":8},"keno":{"bet":20,"draw":30,"result":8},
    "luckysix":{"bet":30,"draw":32,"result":12},"luckyx":{"bet":20,"draw":24,"result":8}}'::jsonb) AS t
  FROM shop_settings s ORDER BY s.version DESC LIMIT 1
) cur;
