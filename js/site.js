{
  const H = Horaires, $ = s => document.querySelector(s), ns = 'http://www.w3.org/2000/svg';
  const VILLES = [['Paris', 'FR', 48.8534, 2.3488, 'Europe/Paris'], ['Lyon', 'FR', 45.7485, 4.8467, 'Europe/Paris'], ['Marseille', 'FR', 43.297, 5.3811, 'Europe/Paris'], ['Bruxelles', 'BE', 50.8505, 4.3488, 'Europe/Brussels'], ['Genève', 'CH', 46.2022, 6.1457, 'Europe/Zurich'], ['Montréal', 'CA', 45.5088, -73.5878, 'America/Toronto'], ['Alger', 'DZ', 36.7323, 3.0875, 'Africa/Algiers'], ['Casablanca', 'MA', 33.5883, -7.6114, 'Africa/Casablanca'], ['Tunis', 'TN', 36.819, 10.1658, 'Africa/Tunis'], ['Dakar', 'SN', 14.6937, -17.4441, 'Africa/Dakar'], ['Istanbul', 'TR', 41.0138, 28.9497, 'Europe/Istanbul'], ['La Mecque', 'SA', 21.4266, 39.8256, 'Asia/Riyadh']];
  const sel = $('#ville'); VILLES.forEach((v, i) => sel.add(new Option(v[0], i)));
  // Ville de départ devinée avec le fuseau horaire du navigateur, sans demander la position.
  sel.value = Math.max(0, VILLES.findIndex(v => v[4] === Intl.DateTimeFormat().resolvedOptions().timeZone));
  let R, vu = '';
  const choisir = () => { const [nom, pays, lat, lon, tz] = VILLES[sel.value]; R = H.normaliser({ ville: { nom, pays, lat, lon, tz } }); vu = ''; tic(); };
  const h = d => H.heure(d, R.ville.tz), nom = k => k === 'limiteAsr' ? 'Délai Asr' : k === 'minuit' ? 'Minuit' : k === 'tiers' ? 'Dernier tiers' : H.NOMS[k][0];

  function courbe(now, e) {
    const svg = $('#courbe'), L = svg.clientWidth, T = svg.clientHeight, { lat, lon } = R.ville; if (!L) return;
    const midi = +e.jour.dhuhr, t0 = midi - 43200000, alt = t => H.hauteurSoleil(new Date(t), lat, lon), max = alt(midi), min = alt(t0);
    const x = t => (t - t0) / 86400000 * L, y = a => 32 + (max - a) / (max - min) * (T - 62);
    const boucle = t => t > t0 + 86400000 ? t - 86400000 : t < t0 ? t + 86400000 : t;
    const mk = (t, a) => { const n = document.createElementNS(ns, t); for (const k in a) n.setAttribute(k, a[k]); return n; };
    let d = ''; for (let i = 0; i <= 96; i++) { const t = t0 + i * 900000; d += (i ? 'L' : 'M') + x(t).toFixed(1) + ' ' + y(alt(t)).toFixed(1); }
    const t = boucle(+now), a = alt(t), jour = a > -0.8;
    svg.replaceChildren(mk('path', { class: 'hz', d: `M0 ${y(-0.8)}H${L}` }), mk('path', { class: 'arc', d }),
      ...H.PRIERES.map(p => { const z = boucle(+e.jour[p]); return mk('circle', { cx: x(z), cy: y(alt(z)), r: 4 }); }),
      ...(jour ? [mk('circle', { cx: x(t), cy: y(a), r: 24, class: 'halo' })] : []), mk('circle', { cx: x(t), cy: y(a), r: 11, class: jour ? 'jour' : 'nuit' }));
  }
  function phrase(e) {
    const c = e.enCours; if (!c) return `Chourouk est passé à ${h(e.jour.chourouk)}.`;
    if (c.id === 'asr') return c.tard ? 'Le dernier délai de Asr est atteint. Maghrib est à ' + h(c.fin) + '.' : `Asr en cours, à prier avant ${h(c.conseil)}.`;
    return `${nom(c.id)} en cours, jusqu'à ${h(c.fin)}.`;
  }
  function tic() {
    const now = new Date(), e = H.etat(R, now), s = Math.max(0, Math.ceil((e.prochaine.debut - now) / 1000)), d = n => String(n).padStart(2, '0');
    $('#rebours').replaceChildren(...[...`${Math.floor(s / 3600)}:${d(Math.floor(s / 60) % 60)}:${d(s % 60)}`].map(c => { const n = document.createElement('span'); n.textContent = c; if (c === ':') n.className = 'sep'; return n; }));
    const cle = Math.floor(now / 60000) + '|' + innerWidth + e.prochaine.id; if (cle === vu) return; vu = cle;
    $('#prochaine').textContent = `${nom(e.prochaine.id)} à ${h(e.prochaine.debut)}, dans`; $('#phrase').textContent = phrase(e); courbe(now, e);
    $('#heures').replaceChildren(...['fajr', 'chourouk', 'dhuhr', 'asr', 'limiteAsr', 'maghrib', 'isha', 'minuit', 'tiers'].map(k => {
      const li = document.createElement('li'), t = document.createElement('time'); t.textContent = h(e.prochaine.id === k ? e.prochaine.debut : e.jour[k]);
      if (k === 'limiteAsr') li.className = 'limite'; if (k === e.prochaine.id) li.className = 'proch'; li.append(nom(k), t); return li;
    }));
  }
  sel.onchange = choisir; choisir(); setInterval(tic, 1000); addEventListener('resize', tic);

  const tabs = [...document.querySelectorAll('[role=tab]')];
  const ouvrir = t => tabs.forEach(b => { const on = b === t; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; document.getElementById(b.getAttribute('aria-controls')).hidden = !on; });
  tabs.forEach((b, i) => { b.onclick = () => ouvrir(b); b.onkeydown = e => { const n = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (n) { const t = tabs[(i + n + tabs.length) % tabs.length]; ouvrir(t); t.focus(); } }; });
}
