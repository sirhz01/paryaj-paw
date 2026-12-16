-- Roulette : la rotation d'avant (90 + 25 + 10, migration 033) s'applique le jour même, à la demande de l'exploitant.
-- `timings_effective_at` : instant à partir duquel les durées d'une version valent pour les tours du jour de sa création.
-- NULL (cas normal, réglages de l'administration) : à partir du lendemain seulement. Le code n'en tient compte que si la durée
-- totale du tour est inchangée : ni les numéros ni les débuts de tour ne bougent, les tickets déjà vendus restent valables.
-- Cinq minutes de délai : toutes les instances du serveur connaissent la bascule avant qu'elle ait lieu, au début d'un tour.
ALTER TABLE shop_settings ADD COLUMN timings_effective_at TIMESTAMPTZ;

INSERT INTO shop_settings (point_of_sale, issuer, terminals, stakes_cents, min_stake_cents, max_stake_cents,
                           max_ticket_cents, max_payout_cents, approval_threshold_cents, top_line_enabled, paytables, created_by,
                           timings, max_number_stake_cents, max_round_payout_cents, timings_effective_at)
SELECT point_of_sale, issuer, terminals, stakes_cents, min_stake_cents, max_stake_cents,
       max_ticket_cents, max_payout_cents, approval_threshold_cents, top_line_enabled, paytables, created_by,
       timings, max_number_stake_cents, max_round_payout_cents, now() + interval '5 minutes'
FROM (SELECT * FROM shop_settings ORDER BY version DESC LIMIT 1) cur
WHERE (timings->'roulette'->>'draw')::int = 25;
