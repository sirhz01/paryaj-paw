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
   paie LADDER[position - 6] × la mise. Barème de 1 100 à 1 (0 = pas de gain), RTP ≈ 10 % ; le serveur
   fournit la table en vigueur (api.js) et fait foi. */
PP.LUCKY_LADDER = [1100, 900, 600, 280, 110, 60, 35, 22, 18, 12,
  9, 7, 5, 4, 3, 3, 3, 2, 2, 2, 2, 1, 1, 1, 1, 1, 0, 0, 0, 0];

/* Lucky X : 36 boules sur 50, tirées dans un ordre aléatoire. On choisit N numéros (1 à 10) : ils doivent tous sortir, et le gain
   dépend du rang de la boule qui complète la sélection. LUCKYX_LADDERS[N][i] = coefficient × la mise quand la dernière boule
   choisie sort au rang N + i (aucun gain au-delà). RTP ≈ 10 % ; le serveur fournit la table en vigueur. */
PP.LUCKYX_LADDERS = {
  1: [2, 1, 1, 1],
  2: [11, 4, 3, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1],
  3: [21, 11, 9, 8, 6, 4, 4, 3, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1],
  4: [110, 21, 9, 6, 6, 5, 4, 3, 3, 3, 3, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1],
  5: [550, 110, 55, 40, 30, 21, 11, 10, 9, 6, 5, 4, 4, 4, 3, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1],
  6: [1000, 500, 280, 160, 100, 75, 50, 28, 21, 10, 10, 9, 8, 6, 5, 5, 3, 3, 2, 2, 2, 2, 1, 1, 1, 1, 1],
  7: [2100, 1100, 550, 280, 210, 110, 75, 55, 40, 30, 21, 11, 11, 9, 8, 6, 6, 5, 4, 4, 3, 2, 2, 2, 2, 1, 1],
  8: [3500, 1200, 600, 500, 350, 240, 120, 110, 95, 80, 75, 60, 13, 11, 9, 8, 8, 6, 5, 5, 4, 3, 3, 2, 2, 1, 1, 1],
  9: [5500, 2200, 1100, 550, 300, 220, 110, 100, 90, 75, 70, 45, 30, 28, 22, 16, 11, 10, 9, 9, 7, 6, 4, 3, 2, 2, 1],
  10: [11000, 5500, 4500, 2200, 1100, 550, 350, 270, 170, 110, 65, 55, 45, 35, 27, 22, 17, 11, 10, 10, 7, 7, 5, 4, 3, 3, 1],
};
/** Coefficient du Lucky X pour N numéros dont le dernier sort au rang x (0 si aucun gain). */
PP.luckyxPay = (n, x) => (PP.LUCKYX_LADDERS[n] && PP.LUCKYX_LADDERS[n][x - n]) || 0;
/** Dernier rang qui paie encore pour N numéros. */
PP.luckyxLast = (n) => (PP.LUCKYX_LADDERS[n] ? n + PP.LUCKYX_LADDERS[n].length - 1 : 0);

/* Keno : KENO_PAY[numéros choisis][numéros trouvés] = coefficient × la mise.
   Valeur par défaut, RTP ≈ 10 % par ligne ; le serveur fournit la table en vigueur (api.js) et fait foi. */
PP.KENO_PAY = {
  1:  { 1: 1.1 },
  2:  { 2: 1.6 },
  3:  { 3: 7.2 },
  4:  { 3: 1.6, 4: 9.9 },
  5:  { 4: 4, 5: 80 },
  6:  { 4: 1.5, 5: 10, 6: 200 },
  7:  { 5: 1.5, 6: 65, 7: 1600 },
  8:  { 5: 1.8, 6: 14, 7: 170, 8: 1500 },
  9:  { 5: 1.5, 6: 3.9, 7: 30, 8: 300, 9: 1200 },
  10: { 6: 1.6, 7: 25, 8: 250, 9: 1200, 10: 2200 },
};

PP.STAKES = [25, 50, 100, 250, 500, 1000];
