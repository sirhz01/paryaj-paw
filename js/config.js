/* Configuration partagée : boutique, jeux, tables de gains.
   Tout ce qui est marqué DEMO doit être remplacé par les valeurs certifiées. */
window.PP = window.PP || {};

PP.SHOP = {
  pointDeVente: 'PRONO Limonade, Rue Prison, Roucou',
  emetteur: 'Limo prono by Mme Jean Gilles',
  peripherique: 'CAISSE #1',
};

/* Durées en secondes. Un cycle = bet + draw + result. */
PP.GAMES = {
  roulette: { name: 'American Roulette', ticket: 'Roulette',         bet: 25, draw: 11, result: 8  },
  keno:     { name: 'Keno 20/80',        ticket: 'Keno',             bet: 20, draw: 30, result: 8  },
  luckysix: { name: 'Lucky Six',         ticket: 'LUCKY SIX',        bet: 30, draw: 32, result: 12 },
  luckyx:   { name: 'Lucky X',           ticket: 'Lucky X',          bet: 20, draw: 24, result: 8  },
};

/* Lucky Six : 8 couleurs, dans l'ordre 1 rouge, 2 vert, 3 bleu, 4 violet, 5 marron, 6 jaune, 7 orange, 8 noir.
   La boule n prend la couleur (n − 1) mod 8 : 1, 9, 17, 25, 33, 41 rouges … 8, 16, 24, 32, 40, 48 noires (6 boules par couleur),
   comme BALL_COLORS côté serveur. Teintes foncées, bien lisibles sur l'écran TV. */
PP.COLORS = ['#b71c1c', '#0b7a33', '#0369a1', '#6a1b9a', '#6d4019', '#c79a00', '#d84f00', '#0d0f11'];
PP.COLOR_NAMES = ['Rouge', 'Vert', 'Bleu', 'Violet', 'Marron', 'Jaune', 'Orange', 'Noir'];

/* Lucky Six : 35 boules tirées sur 48. La boule n°6..35 qui complète les 6 numéros du joueur
   paie LADDER[position - 6] × la mise. Barème de 4 500 à 1, RTP ≈ 40 % ; le serveur
   fournit la table en vigueur (api.js) et fait foi. */
PP.LUCKY_LADDER = [4500, 3500, 2300, 1100, 450, 230, 140, 90, 70, 45,
  35, 27, 18, 14, 12, 9, 8, 7, 6, 5, 5, 4, 4, 3, 3, 2, 2, 1, 1, 1];

/* Lucky X : 36 boules sur 50, tirées dans un ordre aléatoire. On choisit N numéros (1 à 10) : ils doivent tous sortir, et le gain
   dépend du rang de la boule qui complète la sélection. LUCKYX_LADDERS[N][i] = coefficient × la mise quand la dernière boule
   choisie sort au rang N + i (aucun gain au-delà). RTP ≈ 40 % ; le serveur fournit la table en vigueur. */
PP.LUCKYX_LADDERS = {
  1: [5, 4, 3, 2, 2, 1, 1, 1, 1],
  2: [45, 17, 7, 6, 6, 5, 5, 4, 4, 3, 3, 3, 2, 2, 1, 1, 1],
  3: [85, 45, 35, 30, 22, 17, 13, 9, 7, 6, 6, 5, 5, 4, 4, 3, 3, 3, 2, 2, 1, 1, 1],
  4: [450, 85, 35, 26, 22, 17, 13, 11, 9, 8, 8, 8, 7, 6, 6, 6, 5, 5, 4, 4, 3, 3, 3, 2, 2, 1, 1, 1],
  5: [2200, 450, 220, 170, 130, 85, 45, 40, 30, 22, 19, 17, 15, 13, 9, 6, 6, 6, 5, 5, 4, 4, 3, 3, 3, 2, 2, 1, 1, 1],
  6: [4000, 2100, 1100, 650, 400, 300, 210, 110, 85, 40, 40, 35, 30, 26, 21, 17, 13, 11, 6, 6, 6, 4, 4, 3, 3, 3, 2, 2, 1, 1, 1],
  7: [8500, 4500, 2200, 1100, 850, 450, 300, 220, 170, 130, 85, 45, 40, 35, 30, 26, 22, 20, 17, 15, 11, 9, 7, 5, 4, 4, 3, 2, 1, 1],
  8: [13000, 4500, 2200, 1800, 1300, 900, 450, 400, 350, 300, 270, 220, 45, 40, 35, 30, 27, 22, 20, 18, 16, 13, 11, 9, 7, 4, 4, 4, 1],
  9: [22000, 9000, 4500, 2200, 1300, 900, 450, 400, 350, 300, 270, 180, 130, 110, 90, 65, 45, 40, 35, 30, 27, 22, 18, 13, 9, 4, 4, 2],
  10: [45000, 22000, 18000, 9000, 4500, 2200, 1400, 1100, 700, 450, 270, 220, 180, 140, 110, 90, 70, 45, 40, 35, 30, 27, 22, 18, 14, 9, 4],
};
/** Coefficient du Lucky X pour N numéros dont le dernier sort au rang x (0 si aucun gain). */
PP.luckyxPay = (n, x) => (PP.LUCKYX_LADDERS[n] && PP.LUCKYX_LADDERS[n][x - n]) || 0;
/** Dernier rang qui paie encore pour N numéros. */
PP.luckyxLast = (n) => (PP.LUCKYX_LADDERS[n] ? n + PP.LUCKYX_LADDERS[n].length - 1 : 0);

/* Keno : KENO_PAY[numéros choisis][numéros trouvés] = coefficient × la mise.
   Valeur par défaut, RTP ≈ 40 % par ligne ; le serveur fournit la table en vigueur (api.js) et fait foi. */
PP.KENO_PAY = {
  1:  { 1: 1.6 },
  2:  { 1: 0.43, 2: 3.93 },
  3:  { 2: 1.29, 3: 15.9 },
  4:  { 2: 0.6, 3: 2.93, 4: 47.4 },
  5:  { 2: 0.26, 3: 1.42, 4: 7.32, 5: 190 },
  6:  { 3: 0.87, 4: 3.42, 5: 34.2, 6: 650 },
  7:  { 3: 0.47, 4: 1.94, 5: 9.91, 6: 96.9, 7: 2430 },
  8:  { 3: 0.22, 4: 0.96, 5: 4.8, 6: 38.4, 7: 480, 8: 4370 },
  9:  { 3: 0.22, 4: 0.69, 5: 2.33, 6: 14.3, 7: 117, 8: 1170, 9: 4320 },
  10: { 0: 0.48, 4: 0.48, 5: 1.43, 6: 6.91, 7: 47.5, 8: 475, 9: 2330, 10: 4320 },
};

PP.STAKES = [25, 50, 100, 250, 500, 1000];
