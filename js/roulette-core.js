/* Roulette américaine : roue, table, mises, cotes. Partagé entre l'écran TV et la caisse. */
(function () {
  const R = PP.R = {};

  R.ORDER = ['0', '28', '9', '26', '30', '11', '7', '20', '32', '17', '5', '22', '34', '15', '3', '24', '36', '13', '1',
    '00', '27', '10', '25', '29', '12', '8', '19', '31', '18', '6', '21', '33', '16', '4', '23', '35', '14', '2'];
  const REDS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);

  R.color = (n) => (n === '0' || n === '00') ? 'green' : REDS.has(+n) ? 'red' : 'black';

  const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => String(a + i));

  /* Chevaux valides (deux cases voisines), 0 et 00 compris. Clé canonique « a-b ». */
  R.SPLITS = (function () {
    const s = new Set(['0-1', '0-2', '0-00', '2-00', '3-00']);
    for (let a = 1; a <= 35; a++) for (const b of [a + 1, a + 3]) if (b <= 36 && (b === a + 3 || a % 3 !== 0)) s.add(a + '-' + b);
    return s;
  })();

  /* Clé de cheval à partir de deux cases ('0','00','17'…), ou null si elles ne sont pas voisines. */
  R.splitKey = function (a, b) {
    for (const [x, y] of [[a, b], [b, a]]) if (R.SPLITS.has(x + '-' + y)) return 'sp:' + x + '-' + y;
    return null;
  };

  /* Clé de carré à partir de deux numéros en diagonale (pas de 0/00), ou null. */
  R.cornerKey = function (a, b) {
    if (/\D/.test(String(a)) || /\D/.test(String(b))) return null;
    const lo = Math.min(+a, +b), hi = Math.max(+a, +b), d = hi - lo;
    const m = d === 4 ? lo : d === 2 ? lo - 1 : 0;        // diagonale (m,m+4) ou (m+1,m+3)
    return m >= 1 && m <= 32 && m % 3 !== 0 ? 'co:' + m : null;
  };

  /* Clés de mise : n:17  sp:17-20  st:19 (st:0 = 0-1-2, st:00 = 00-2-3)  co:17  six:31  col:1-3  doz:1-3  red black even odd low high
     basket (top line : 0, 00, 1, 2, 3) */
  R.keyNumbers = function (key) {
    const [k, v] = key.split(':'), x = +v;
    const all = range(1, 36);
    switch (k) {
      case 'n': return [v];
      case 'sp': return R.SPLITS.has(v) ? v.split('-') : [];
      case 'co': return x >= 1 && x <= 32 && x % 3 !== 0 && String(x) === v ? [x, x + 1, x + 3, x + 4].map(String) : [];
      case 'st': return v === '0' ? ['0', '1', '2'] : v === '00' ? ['00', '2', '3'] : range(x, x + 2);
      case 'six': return range(x, x + 5);
      case 'col': return all.filter((n) => n % 3 === x % 3);
      case 'doz': return range((x - 1) * 12 + 1, x * 12);
      case 'red': return all.filter((n) => R.color(n) === 'red');
      case 'black': return all.filter((n) => R.color(n) === 'black');
      case 'even': return all.filter((n) => n % 2 === 0);
      case 'odd': return all.filter((n) => n % 2 === 1);
      case 'low': return range(1, 18);
      case 'high': return range(19, 36);
      case 'basket': return ['0', '00', '1', '2', '3'];
    }
    return [];
  };

  /* Cote totale (mise comprise), comme sur les tickets de la boutique. */
  R.odds = (key) => { const k = key.split(':')[0], set = PP.ROULETTE_ODDS; return set && set[k] !== undefined ? set[k] : ({ n: 15.2, sp: 7.6, st: 5.07, co: 3.8, six: 2.53, col: 1.27, doz: 1.27, red: 1.1, black: 1.1, even: 1.1, odd: 1.1, low: 1.1, high: 1.1, basket: 3.04 })[k]; };

  R.label = function (key) {
    const [k, v] = key.split(':');
    if (k === 'st' && (v === '0' || v === '00')) return 'Trio';
    return ({ n: 'Pari simple', sp: 'Cheval', st: 'Street', co: 'Carré', six: 'Six lignes', col: 'Colonne ' + v, doz: 'Douzaine ' + v,
      red: 'Rouge', black: 'Noir', even: 'Pair', odd: 'Impair', low: 'Manque 1-18', high: 'Passe 19-36', basket: 'Top line' })[k];
  };

  /* Codes des mises, ceux de l'écran TV de référence : le joueur les recopie, la caisse les saisit.
     17 (pari simple) · 1S4 et 00S0 (cheval) · S36 (street : plus grand numéro) · T1 = 0-1-2, T3 = 00-2-3 (trios) ·
     C33 (carré : plus grand numéro) · SL3 (six lignes : 3 = haut de la 1re street, donc 1 à 6) · B1 (top line) ·
     H1-H3 (colonnes) · D1-D3 (douzaines) · R B O E L H (rouge, noir, impair, pair, 1-18, 19-36). */
  const EVEN_CODES = { red: 'R', black: 'B', odd: 'O', even: 'E', low: 'L', high: 'H' };
  R.code = function (key) {
    const [k, v] = key.split(':'), x = +v;
    switch (k) {
      case 'n': return v;
      case 'sp': { const [a, b] = v.split('-'); return b === '00' ? '00S' + a : a + 'S' + b; }
      case 'st': return v === '0' ? 'T1' : v === '00' ? 'T3' : 'S' + (x + 2);
      case 'co': return 'C' + (x + 4);
      case 'six': return 'SL' + (x + 2);
      case 'col': return 'H' + v;
      case 'doz': return 'D' + v;
      case 'basket': return 'B1';
    }
    return EVEN_CODES[k] || key;
  };
  /* Code saisi (majuscules ou minuscules, espaces ignorés) → clé de mise, ou null s'il n'existe pas sur le tapis. */
  R.fromCode = function (code) {
    const c = String(code).toUpperCase().replace(/\s+/g, '');
    const valid = (key) => (key && R.keyNumbers(key).length ? key : null);
    const num = (t) => (t === '0' || t === '00' || (/^[1-9]\d?$/.test(t) && +t <= 36) ? t : null);
    let m;
    if (num(c)) return 'n:' + c;
    if ((m = /^(00|\d{1,2})S(00|\d{1,2})$/.exec(c)) && num(m[1]) && num(m[2])) return R.splitKey(m[1], m[2]);
    if (c === 'T1') return 'st:0';
    if (c === 'T3') return 'st:00';
    if (c === 'B1') return PP.TOP_LINE === false ? null : 'basket';
    if ((m = /^S(\d{1,2})$/.exec(c))) return +m[1] % 3 === 0 && +m[1] >= 3 && +m[1] <= 36 ? 'st:' + (+m[1] - 2) : null;
    if ((m = /^SL(\d{1,2})$/.exec(c))) return +m[1] % 3 === 0 && +m[1] >= 3 && +m[1] <= 33 ? 'six:' + (+m[1] - 2) : null;
    if ((m = /^C(\d{1,2})$/.exec(c))) return valid('co:' + (+m[1] - 4));
    if ((m = /^([HD])([123])$/.exec(c))) return (m[1] === 'H' ? 'col:' : 'doz:') + m[2];
    const even = Object.keys(EVEN_CODES).find((k) => EVEN_CODES[k] === c);
    return even || null;
  };

  R.winKeys = function (n) {
    const keys = ['n:' + n];
    if (n === '0' || n === '00') return keys;
    const x = +n;
    keys.push('col:' + (x % 3 === 0 ? 3 : x % 3), 'doz:' + Math.ceil(x / 12), R.color(n), x % 2 ? 'odd' : 'even', x <= 18 ? 'low' : 'high');
    return keys;
  };

  R.wins = (key, n) => R.keyNumbers(key).includes(n);

  /* Table de mise : 00 / 0, 12 colonnes de 3, colonnes, douzaines, chances simples. */
  R.buildTable = function (root, onCell) {
    root.innerHTML = '';
    root.classList.add('rt');
    const add = (cls, text, key, col, row, cs = 1, rs = 1) => {
      const d = document.createElement('div');
      d.className = 'rc ' + cls;
      d.textContent = text;
      d.dataset.key = key;
      d.style.gridColumn = `${col} / span ${cs}`;
      d.style.gridRow = `${row} / span ${rs}`;
      if (onCell) d.addEventListener('click', () => onCell(key, d));
      root.appendChild(d);
    };
    add('zero', '00', 'n:00', 1, 1, 1, 3);
    add('zero', '0', 'n:0', 1, 4, 1, 3);
    for (let c = 0; c < 12; c++) for (let r = 0; r < 3; r++) {
      const n = 3 * c + 3 - r;
      add('num ' + R.color(String(n)), n, 'n:' + n, c + 2, r * 2 + 1, 1, 2);
    }
    add('side', '3rd col.', 'col:3', 14, 1, 1, 2);
    add('side', '2nd col.', 'col:2', 14, 3, 1, 2);
    add('side', '1st col.', 'col:1', 14, 5, 1, 2);
    ['1st 12', '2nd 12', '3rd 12'].forEach((t, i) => add('side', t, 'doz:' + (i + 1), 2 + i * 4, 7, 4));
    [['LOW', 'low', ''], ['EVEN', 'even', ''], ['RED', 'red', 'is-red'], ['BLACK', 'black', 'is-black'], ['ODD', 'odd', ''], ['HIGH', 'high', '']]
      .forEach(([t, k, c], i) => add('side ' + c, t, k, 2 + i * 2, 8, 2));
  };

  /* Roue SVG (viewBox -100..100). Retourne { rotor, ball } pour l'animation. */
  R.buildWheel = function (svg) {
    const NS = 'http://www.w3.org/2000/svg', th = 360 / 38;
    const el = (n, a, p) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); (p || svg).appendChild(e); return e; };
    const pt = (r, a) => [(r * Math.sin(a * Math.PI / 180)).toFixed(2), (-r * Math.cos(a * Math.PI / 180)).toFixed(2)];

    /* Roue d'après la photo de référence : cuvette sombre avec la piste de la bille (et deux butées dorées à gauche et à droite),
       anneau des numéros, anneau des cases, puis un cœur en bois verni avec un cône en laiton. */
    const defs = el('defs', {});
    const grad = (id, attrs, stops) => { const g = el('radialGradient', Object.assign({ id }, attrs), defs); stops.forEach(([o, c]) => el('stop', { offset: o, 'stop-color': c }, g)); };
    grad('gBowl', { cx: '50%', cy: '50%', r: '50%' }, [['.88', '#101315'], ['.94', '#2b3033'], ['1', '#171a1c']]);
    grad('gHub', { cx: '38%', cy: '32%', r: '80%' }, [['0', '#9a4a22'], ['.5', '#6a2c13'], ['1', '#2e0f06']]);
    grad('gBrass', { cx: '40%', cy: '35%', r: '70%' }, [['0', '#fff1b0'], ['.45', '#d9b44a'], ['1', '#7d5a14']]);
    el('circle', { r: 99.2, fill: 'url(#gBowl)', stroke: '#c9a24a', 'stroke-width': 1.4 });
    el('circle', { r: 91.3, fill: 'none', stroke: 'rgba(255,255,255,.07)', 'stroke-width': 15 });   // piste de la bille : large, loin des numéros
    el('circle', { r: 83.6, fill: 'none', stroke: '#c9a24a', 'stroke-width': .7 });
    [90, 270].forEach((deg) => {            /* butées en losange : la bille y rebondit */
      const [cx, cy] = pt(87.6, deg);
      el('path', { d: 'M0 -5.2L3.4 0L0 5.2L-3.4 0Z', transform: 'translate(' + cx + ' ' + cy + ') rotate(' + (deg - 90) + ')', fill: 'url(#gBrass)', stroke: '#4a3408', 'stroke-width': .4 });
    });

    /* La roue est réduite à 90 % pour laisser une piste large à la bille entre les numéros et le bord. */
    const rotorBox = el('g', { transform: 'scale(.9)' });
    const rotor = el('g', { id: 'rotor' }, rotorBox);
    const sector = (r0, r1, a0, a1) => {
      const [x0, y0] = pt(r1, a0), [x1, y1] = pt(r1, a1), [x2, y2] = pt(r0, a1), [x3, y3] = pt(r0, a0);
      return `M${x0} ${y0}A${r1} ${r1} 0 0 1 ${x1} ${y1}L${x2} ${y2}A${r0} ${r0} 0 0 0 ${x3} ${y3}Z`;
    };
    const FILL = { green: '#37b34a', red: '#d9573b', black: '#14171a' };
    R.ORDER.forEach((n, i) => {
      const a0 = (i - .5) * th, a1 = (i + .5) * th, fill = FILL[R.color(n)];
      el('path', { d: sector(77, 90, a0, a1), fill, stroke: '#d9c27a', 'stroke-width': .3 }, rotor);   // anneau des numéros
      el('path', { d: sector(58, 75.5, a0 + .25, a1 - .25), fill, stroke: 'rgba(0,0,0,.35)', 'stroke-width': .3 }, rotor);   // case
      const t = el('text', { x: 0, y: -80.2, 'text-anchor': 'middle', 'font-size': n.length > 1 ? 5.4 : 6.4, fill: '#fff', 'font-weight': 700, transform: `rotate(${i * th})` }, rotor);
      t.textContent = n;
    });
    el('circle', { r: 76.2, fill: 'none', stroke: '#d9b44a', 'stroke-width': 1.1 }, rotor);
    el('circle', { r: 57.6, fill: 'url(#gHub)', stroke: '#d9b44a', 'stroke-width': 1.2 }, rotor);
    /* veines du bois / marbre */
    [['M-48 -18C-30 -40 -8 -4 18 -26S50 -8 44 18', 'rgba(255,214,150,.22)', 1.6], ['M-44 26C-20 6 8 40 34 14', 'rgba(255,190,120,.18)', 1.2],
     ['M-30 -44C-10 -30 -18 -6 6 4S30 30 14 46', 'rgba(20,6,0,.35)', 1.8], ['M-52 4C-34 14 -22 -10 -2 -2S34 -34 50 -14', 'rgba(255,224,170,.14)', 1]]
      .forEach(([d, stroke, w]) => el('path', { d, fill: 'none', stroke, 'stroke-width': w, 'stroke-linecap': 'round' }, rotor));
    el('circle', { r: 11, fill: 'url(#gBrass)', stroke: '#6b4a0c', 'stroke-width': .6 }, rotor);   // cône en laiton
    el('circle', { r: 3.2, fill: '#f6e3a0', stroke: '#7d5a14', 'stroke-width': .4 }, rotor);

    const ball = el('g', { id: 'ballRot' });
    const b = el('circle', { id: 'ball', cx: 0, cy: -95.3, r: 3, fill: '#f6f6f2', stroke: '#9a9a90', 'stroke-width': .4 }, ball);
    /* reflet vitré fixe sur le cœur (ne tourne pas avec la roue) */
    el('ellipse', { cx: -17, cy: -26, rx: 30, ry: 13, fill: 'rgba(255,255,255,.17)', transform: 'rotate(-28 -17 -26)', 'pointer-events': 'none' });
    /* Statistiques des 400 derniers tirages (visibles pendant les mises, la roue est alors sur le côté), comme la
       roulette de référence ; elles cachent le bois du moyeu, qui revient pour le tirage :
       - anneau de chiffres sous les cases : combien de fois chaque numéro est sorti ;
       - une barre par case, du disque central vers les chiffres : sa longueur suit ce nombre (la plus longue = le
         numéro le plus sorti) et sa couleur son rang : rouge = le plus sorti, orange = chauds, jaune = moyens,
         vert = froids, bleu = le moins sorti ;
       - anneau extérieur : part de ces tirages par catégorie (zéro, douzaines, manque/passe, rouge/noir, impair/pair). */
    const statsG = el('g', { id: 'statsG' }, rotor);
    const ringG = el('g', { id: 'ringG' });
    const CATS = [
      ['ZERO', (n) => n === '0' || n === '00', '#13803f'], ['1ST 12', (n) => +n >= 1 && +n <= 12, '#1d4a36'], ['2ND 12', (n) => +n >= 13 && +n <= 24, '#1d4a36'],
      ['3RD 12', (n) => +n >= 25 && +n <= 36, '#1d4a36'], ['LOW', (n) => +n >= 1 && +n <= 18, '#1d4a36'], ['HIGH', (n) => +n >= 19 && +n <= 36, '#1d4a36'],
      ['RED', (n) => R.color(n) === 'red', '#b3201c'], ['BLACK', (n) => R.color(n) === 'black', '#15181b'],
      ['ODD', (n) => +n >= 1 && +n % 2 === 1, '#1d4a36'], ['EVEN', (n) => +n >= 1 && +n % 2 === 0, '#1d4a36'],
    ];
    const R0 = 25, R1 = 50;   // barres : du disque central (R0, il reçoit le compte à rebours des 20 dernières secondes) jusqu'à l'anneau des chiffres (R1)
    const setStats = (counts, draws = 0) => {
      statsG.innerHTML = ''; ringG.innerHTML = '';
      const vals = R.ORDER.map((n) => counts[n] || 0), max = Math.max(...vals), min = Math.min(...vals);
      const sorted = [...vals].sort((a, b) => b - a), hot = sorted[6], cold = sorted[29];
      const heat = (v) => (max === min ? '#e8d63a' : v === max ? '#e2342d' : v === min ? '#2f9be0' : v >= hot ? '#f08a24' : v <= cold ? '#35c34a' : '#e8d63a');
      el('circle', { r: 57.4, fill: '#151a3c' }, statsG);
      el('circle', { r: R1 + .6, fill: 'none', stroke: 'rgba(255,255,255,.16)', 'stroke-width': .5 }, statsG);
      R.ORDER.forEach((n, i) => {
        const v = vals[i], a0 = (i - .5) * th + .3, a1 = (i + .5) * th - .3;
        if (v > 0) el('path', { d: sector(R0, R0 + (R1 - R0) * Math.max(v / max, .04), a0, a1), fill: heat(v) }, statsG);
        const t = el('text', { x: 0, y: -52.6, 'text-anchor': 'middle', 'font-size': v > 99 ? 4.2 : 5, fill: '#ffffff', 'font-weight': 700, transform: `rotate(${i * th})` }, statsG);
        t.textContent = v;
      });
      el('circle', { r: R0 - .4, fill: '#0c1024', stroke: 'rgba(255,255,255,.14)', 'stroke-width': .6 }, statsG);
      CATS.forEach(([label, test, fill], k) => {
        const a0 = k * 36 + .8, a1 = (k + 1) * 36 - .8, id = 'ringArc' + k;
        const hits = R.ORDER.reduce((sum, n) => sum + (test(n) ? counts[n] || 0 : 0), 0);
        const share = draws ? (100 * hits / draws).toFixed(1) + '%' : '–';
        const [x0, y0] = pt(106.5, a0), [x1, y1] = pt(106.5, a1);
        el('path', { d: `M${x0} ${y0}A106.5 106.5 0 0 1 ${x1} ${y1}`, fill: 'none', stroke: fill, 'stroke-width': 11 }, ringG);
        const [u0, v0] = pt(104.6, a0), [u1, v1] = pt(104.6, a1);
        el('path', { id, d: `M${u0} ${v0}A104.6 104.6 0 0 1 ${u1} ${v1}`, fill: 'none' }, ringG);
        const t = el('text', { 'font-size': 4.2, fill: '#ffffff', 'font-weight': 700 }, ringG);
        const tp = el('textPath', { href: '#' + id, startOffset: '50%', 'text-anchor': 'middle' }, t);
        tp.textContent = label + ' ' + share;
      });
    };
    setStats({});
    return { rotor, ball, ballDot: b, step: th, setStats };
  };
})();
