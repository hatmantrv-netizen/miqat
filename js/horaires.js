// Calcul des horaires. Aucun accès réseau : tout vient de la position du soleil.
(function (racine, fabrique) {
  if (typeof module === 'object' && module.exports) module.exports = fabrique(require('./vendor/adhan.js'));
  else racine.Horaires = fabrique(racine.adhan);
})(typeof self !== 'undefined' ? self : this, function (A) {
  const MIN = 60000;
  const PRIERES = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
  const NOMS = {
    fajr: ['Fajr', 'الفجر'], chourouk: ['Chourouk', 'الشروق'], dhuhr: ['Dhuhr', 'الظهر'], asr: ['Asr', 'العصر'],
    limiteAsr: ['Asr : dernier délai', 'الاصفرار'], maghrib: ['Maghrib', 'المغرب'], isha: ['Isha', 'العشاء'],
    minuit: ['Minuit islamique', 'نصف الليل'], tiers: ['Dernier tiers de la nuit', 'الثلث الأخير']
  };

  // [libellé, angle Fajr, angle Isha, minutes Isha après Maghrib (si fixe)]
  const METHODES = {
    france12: ['France, 12° (Musulmans de France, ex-UOIF)', 12, 12],
    france15: ['France, 15°', 15, 15],
    paris18: ['France, 18° (Grande Mosquée de Paris)', 18, 18],
    mwl: ['Ligue islamique mondiale (18° / 17°)', 18, 17],
    maroc: ['Maroc (19° / 17°)', 19, 17],
    algerie: ['Algérie (18° / 17°)', 18, 17],
    tunisie: ['Tunisie (18° / 18°)', 18, 18],
    egypte: ['Égypte (19,5° / 17,5°)', 'Egyptian'],
    makkah: ["Umm al-Qura, La Mecque (18,5° / 90 min)", 'UmmAlQura'],
    dubai: ['Dubaï', 'Dubai'], koweit: ['Koweït', 'Kuwait'], qatar: ['Qatar', 'Qatar'],
    turquie: ['Turquie (Diyanet)', 'Turkey'],
    karachi: ['Karachi (18° / 18°)', 'Karachi'],
    isna: ['Amérique du Nord, ISNA (15° / 15°)', 'NorthAmerica'],
    moonsighting: ['Moonsighting Committee', 'MoonsightingCommittee'],
    singapour: ['Singapour, Malaisie, Indonésie (20° / 18°)', 'Singapore'],
    perso: ['Angles personnalisés', null]
  };
  const PAR_PAYS = {
    FR: 'france12', RE: 'france12', YT: 'france12', GP: 'france12', MQ: 'france12', GF: 'france12',
    MA: 'maroc', EH: 'maroc', DZ: 'algerie', TN: 'tunisie', EG: 'egypte', LY: 'egypte', SD: 'egypte', SY: 'egypte', LB: 'egypte',
    SA: 'makkah', YE: 'makkah', AE: 'dubai', KW: 'koweit', QA: 'qatar', TR: 'turquie', PK: 'karachi', IN: 'karachi', BD: 'karachi', AF: 'karachi',
    US: 'isna', CA: 'isna', GB: 'moonsighting', SG: 'singapour', MY: 'singapour', ID: 'singapour', BN: 'singapour'
  };
  const methodePour = pays => PAR_PAYS[pays] || 'mwl';

  const DEFAUTS = {
    ville: null, methode: 'auto', angleFajr: 15, angleIsha: 15, asr: 'standard', latitudes: 'milieu',
    ajust: { fajr: 0, chourouk: 0, dhuhr: 0, asr: 0, maghrib: 0, isha: 0 },
    limiteAsrMin: 20, hijri: 0,
    notif: true, rappelMin: 10, alerteAsr: true, alerteFajr: true, alerteFajrMin: 20,
    son: 'carillon', sonFajr: true, volume: 70, fichier: '', reduire: true
  };

  const fmts = {};
  function morceaux(date, tz) {
    const f = fmts[tz] || (fmts[tz] = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }));
    const o = {}; for (const p of f.formatToParts(date)) if (p.type !== 'literal') o[p.type] = +p.value;
    return o;
  }
  const jourLocal = (date, tz) => { const p = morceaux(date, tz); return { a: p.year, m: p.month, j: p.day }; };
  const plusJours = (j, n) => { const d = new Date(Date.UTC(j.a, j.m - 1, j.j + n)); return { a: d.getUTCFullYear(), m: d.getUTCMonth() + 1, j: d.getUTCDate() }; };
  const memeJour = (x, y) => x.a === y.a && x.m === y.m && x.j === y.j;
  const midiUTC = j => new Date(Date.UTC(j.a, j.m - 1, j.j, 12));
  const heure = (d, tz) => { if (!d || isNaN(d)) return '--:--'; const p = morceaux(d, tz); return String(p.hour).padStart(2, '0') + ':' + String(p.minute).padStart(2, '0'); };

  function hijri(j, decalage) {
    const d = new Date(midiUTC(j).getTime() + (decalage || 0) * 86400000), o = {};
    for (const p of new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { timeZone: 'UTC', day: 'numeric', month: 'numeric', year: 'numeric' }).formatToParts(d)) o[p.type] = p.value;
    const mois = ['Mouharram', 'Safar', "Rabi' al-awwal", "Rabi' ath-thani", 'Joumada al-oula', 'Joumada ath-thania', 'Rajab', "Cha'ban", 'Ramadan', 'Chawwal', "Dhou al-qi'da", 'Dhou al-hijja'];
    return { jour: +o.day, mois: +o.month, annee: parseInt(o.year, 10), texte: `${o.day} ${mois[o.month - 1]} ${parseInt(o.year, 10)}` };
  }

  function parametres(r, j) {
    const cle = r.methode === 'auto' ? methodePour(r.ville.pays) : r.methode;
    const m = METHODES[cle] || METHODES.mwl;
    let p;
    if (cle === 'perso') p = new A.CalculationParameters('Other', +r.angleFajr, +r.angleIsha);
    else if (typeof m[1] === 'string') p = A.CalculationMethod[m[1]]();
    else p = new A.CalculationParameters('Other', m[1], m[2]);
    if (cle === 'makkah' && hijri(j, r.hijri).mois === 9) p.ishaInterval = 120;
    p.madhab = r.asr === 'hanafi' ? A.Madhab.Hanafi : A.Madhab.Shafi;
    p.highLatitudeRule = { milieu: A.HighLatitudeRule.MiddleOfTheNight, septieme: A.HighLatitudeRule.SeventhOfTheNight, angle: A.HighLatitudeRule.TwilightAngle }[r.latitudes];
    p.polarCircleResolution = A.PolarCircleResolution.AqrabYaum;
    const a = r.ajust;
    p.adjustments = { fajr: a.fajr, sunrise: a.chourouk, dhuhr: a.dhuhr, asr: a.asr, maghrib: a.maghrib, isha: a.isha };
    return p;
  }

  function brut(r, j) {
    const t = new A.PrayerTimes(new A.Coordinates(r.ville.lat, r.ville.lon), new Date(j.a, j.m - 1, j.j, 12), parametres(r, j));
    return { fajr: t.fajr, chourouk: t.sunrise, dhuhr: t.dhuhr, asr: t.asr, maghrib: t.maghrib, isha: t.isha };
  }

  // Journée complète ; la nuit va du Maghrib du jour au Fajr du lendemain.
  function jour(r, j) {
    const t = brut(r, j), demain = brut(r, plusJours(j, 1));
    const nuit = demain.fajr - t.maghrib, arr = x => new Date(Math.round(x / MIN) * MIN);
    // Le dernier délai ne peut jamais précéder l'entrée de l'Asr.
    t.limiteAsr = new Date(Math.max(+t.asr, t.maghrib - r.limiteAsrMin * MIN));
    t.minuit = arr(+t.maghrib + nuit / 2);
    t.tiers = arr(+t.maghrib + nuit * 2 / 3);
    t.fajrDemain = demain.fajr;
    t.date = j;
    return t;
  }

  let cache = {}, cacheCle = '';
  function jourCache(r, j) {
    const cle = JSON.stringify([r.ville, r.methode, r.angleFajr, r.angleIsha, r.asr, r.latitudes, r.ajust, r.limiteAsrMin, r.hijri]);
    if (cle !== cacheCle) { cache = {}; cacheCle = cle; }
    const k = `${j.a}-${j.m}-${j.j}`;
    return cache[k] || (cache[k] = jour(r, j));
  }

  // Où en est-on à l'instant « maintenant » ?
  function etat(r, maintenant) {
    const auj = jourLocal(maintenant, r.ville.tz);
    const jours = [-1, 0, 1].map(n => jourCache(r, plusJours(auj, n)));
    const suite = [];
    for (const d of jours) for (const p of PRIERES) suite.push({ id: p, debut: d[p], jour: d });
    suite.sort((x, y) => x.debut - y.debut);
    const i = suite.findIndex(e => e.debut > maintenant);
    const prochaine = suite[i], precedente = suite[i - 1];
    let enCours = null;
    if (precedente) {
      const { id, jour: d } = precedente;
      const fin = { fajr: d.chourouk, dhuhr: d.asr, asr: d.maghrib, maghrib: d.isha, isha: d.fajrDemain }[id];
      if (maintenant < fin) {
        const conseil = id === 'asr' ? d.limiteAsr : id === 'isha' ? d.minuit : null;
        enCours = { id, debut: precedente.debut, fin, conseil, tard: !!conseil && maintenant >= conseil };
      }
    }
    return { auj, jour: jours[1], jours, prochaine, precedente, enCours };
  }

  // Tout ce qui mérite une alerte entre deux instants (avant exclu, apres inclus).
  function alertes(r, avant, apres) {
    const out = [], dans = t => t > avant && t <= apres;
    for (const d of etat(r, apres).jours) {
      for (const p of PRIERES) {
        if (dans(+d[p])) out.push({ type: 'adhan', id: p, quand: d[p] });
        if (r.rappelMin > 0 && dans(d[p] - r.rappelMin * MIN)) out.push({ type: 'rappel', id: p, quand: d[p] });
      }
      if (r.alerteAsr && d.limiteAsr > d.asr && dans(+d.limiteAsr)) out.push({ type: 'finAsr', id: 'asr', quand: d.maghrib });
      if (r.alerteFajr && dans(d.chourouk - r.alerteFajrMin * MIN)) out.push({ type: 'finFajr', id: 'fajr', quand: d.chourouk });
    }
    return out;
  }

  // Hauteur du soleil en degrés (précision ~0,1°, suffisante pour le dessin du ciel).
  function hauteurSoleil(date, lat, lon) {
    const R = Math.PI / 180, n = date / 86400000 + 2440587.5 - 2451545;
    const L = (280.46 + 0.9856474 * n) % 360, g = (357.528 + 0.9856003 * n) * R;
    const l = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * R, e = 23.439 * R;
    const dec = Math.asin(Math.sin(e) * Math.sin(l)), ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l));
    const H = ((280.46061837 + 360.98564736629 * n + lon) % 360) * R - ra;
    return Math.asin(Math.sin(lat * R) * Math.sin(dec) + Math.cos(lat * R) * Math.cos(dec) * Math.cos(H)) / R;
  }

  // Lecture tolérante d'un fichier de réglages (absent, ancien ou abîmé).
  function normaliser(x) {
    x = x && typeof x === 'object' ? x : {};
    const r = { ...DEFAUTS, ajust: { ...DEFAUTS.ajust } };
    const num = (v, d, min, max) => { v = parseFloat(v); return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d; };
    const v = x.ville;
    if (v && Number.isFinite(v.lat) && Math.abs(v.lat) <= 90 && Number.isFinite(v.lon) && Math.abs(v.lon) <= 180 && typeof v.tz === 'string') {
      try { new Intl.DateTimeFormat('fr', { timeZone: v.tz }); r.ville = { nom: String(v.nom || ''), pays: String(v.pays || ''), lat: v.lat, lon: v.lon, tz: v.tz }; } catch { /* fuseau inconnu */ }
    }
    if (x.methode in METHODES) r.methode = x.methode;
    if (x.asr === 'hanafi') r.asr = 'hanafi';
    if (['septieme', 'angle'].includes(x.latitudes)) r.latitudes = x.latitudes;
    if (['fichier', 'aucun'].includes(x.son)) r.son = x.son;
    for (const [k, a, b] of [['angleFajr', 8, 22], ['angleIsha', 8, 22], ['limiteAsrMin', 5, 60], ['hijri', -2, 2], ['rappelMin', 0, 60], ['alerteFajrMin', 5, 60], ['volume', 0, 100]]) r[k] = num(x[k], r[k], a, b);
    for (const k in r.ajust) r.ajust[k] = Math.round(num(x.ajust && x.ajust[k], 0, -60, 60));
    for (const k of ['notif', 'alerteAsr', 'alerteFajr', 'sonFajr', 'reduire']) if (typeof x[k] === 'boolean') r[k] = x[k];
    if (typeof x.fichier === 'string') r.fichier = x.fichier;
    return r;
  }

  const qibla = v => A.Qibla(new A.Coordinates(v.lat, v.lon));
  return { MIN, PRIERES, NOMS, METHODES, DEFAUTS, methodePour, jour, jourCache, etat, alertes, hauteurSoleil, heure, morceaux, jourLocal, plusJours, memeJour, midiUTC, hijri, qibla, normaliser };
});
