-- Roulette : retour aux cotes internationales de l'American Roulette, à la demande de l'exploitant. La mise en service sur
-- Railway (17 décembre 2026) avait enregistré un RTP visé de 94,7 % au lieu de 94,74 % : numéro plein 35,99 et cheval 17,99.
-- 94,74 % (= 36 / 38) redonne numéro plein 36 (35 contre 1), cheval 18, street et trios 12, carré 9, six lignes 6,
-- colonne et douzaine 3, chances simples 2 ; top line 7,2. Le tirage ne change pas (38 cases équiprobables).
-- S'applique aux nouveaux tickets ; un ticket déjà vendu garde sa cote. Sans effet si la roulette a déjà ces cotes.
INSERT INTO shop_settings (point_of_sale, issuer, terminals, stakes_cents, min_stake_cents, max_stake_cents,
                           max_ticket_cents, max_payout_cents, approval_threshold_cents, top_line_enabled, paytables, created_by,
                           timings, max_number_stake_cents, max_round_payout_cents)
SELECT point_of_sale, issuer, terminals, stakes_cents, min_stake_cents, max_stake_cents,
       max_ticket_cents, max_payout_cents, approval_threshold_cents, top_line_enabled,
       jsonb_set(paytables, '{roulette}', r.international), created_by,
       timings, max_number_stake_cents, max_round_payout_cents
FROM (SELECT * FROM shop_settings ORDER BY version DESC LIMIT 1) cur,
     (SELECT '{"targetRtp": 94.74, "odds": {"n": 36, "sp": 18, "st": 12, "co": 9, "six": 6, "col": 3, "doz": 3, "red": 2, "black": 2, "even": 2, "odd": 2, "low": 2, "high": 2, "basket": 7.2}}'::jsonb AS international) r
WHERE cur.paytables->'roulette' IS DISTINCT FROM r.international;
