// Valdoria Admin — outils partagés : périodes (heure de Paris), textes et graphiques SVG.
window.VA = (() => {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const nb = (v) => (v == null ? "—" : Number(v).toLocaleString("fr-FR"));
  const JOUR = 86400000, TZ = "Europe/Paris";

  // ---------- dates : tout est compté en jours de Paris, comme le serveur ----------
  const fCle = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
  const fHeure = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", hourCycle: "h23" });
  const cle = (t) => fCle.format(t);
  const heure = (t) => Number(fHeure.format(t));
  const plus = (k, n) => new Date(Date.parse(k + "T12:00:00Z") + n * JOUR).toISOString().slice(0, 10);
  const minuit = (k) => { const t = Date.parse(k + "T00:00:00+01:00"); return cle(t) === k && heure(t) === 0 ? t : Date.parse(k + "T00:00:00+02:00"); };
  const date = (t, o) => new Date(t).toLocaleString("fr-FR", { timeZone: TZ, ...o });
  const jourCourt = (k) => date(k + "T12:00:00Z", { day: "numeric", month: "short" });
  const jourLong = (k) => date(k + "T12:00:00Z", { weekday: "long", day: "numeric", month: "long" });

  // ---------- période choisie (la même sur les deux pages, gardée d'une visite à l'autre) ----------
  const PERIODES = [
    { id: "jour", long: "Aujourd'hui", court: "Auj.", nom: "aujourd'hui", avant: "à hier à la même heure" },
    { id: "hier", long: "Hier", court: "Hier", nom: "hier", avant: "à avant-hier" },
    { id: "7", long: "7 jours", court: "7 j", nom: "7 derniers jours", avant: "aux 7 jours d'avant" },
    { id: "30", long: "30 jours", court: "30 j", nom: "30 derniers jours", avant: "aux 30 jours d'avant" },
    { id: "max", long: "90 jours", court: "90 j", nom: "90 derniers jours", avant: null },
  ];
  // la boutique charge tout son historique : son dernier bouton montre tout depuis l'ouverture
  const TOUT = { id: "max", long: "Tout", court: "Tout", nom: "depuis l'ouverture", avant: null };
  const liste = (boutique) => (boutique ? PERIODES.map((p) => (p.id === "max" ? TOUT : p)) : PERIODES);
  let choix = "7";
  try { const g = localStorage.getItem("periode"); if (PERIODES.some((p) => p.id === g)) choix = g; } catch (e) { /* stockage bloqué */ }
  const ecoute = [];
  document.querySelectorAll(".segments").forEach((z) => {
    z.innerHTML = liste(z.closest("#page-boutique")).map((p) => '<button type="button" data-p="' + p.id + '" aria-label="' + p.long + '"><span class="long">' + p.long + '</span><span class="court">' + p.court + "</span></button>").join("");
    z.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      choix = b.dataset.p;
      try { localStorage.setItem("periode", choix); } catch (e2) { /* stockage bloqué */ }
      marquer();
      ecoute.forEach((f) => f());
    });
  });
  const marquer = () => document.querySelectorAll(".segments button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.p === choix));
  marquer();

  /** Bornes de la période, tranches du graphique (heures, jours ou semaines) et même période juste avant. */
  function periode(premier, boutique) {
    const p = liste(boutique).find((x) => x.id === choix), auj = cle(Date.now());
    const fin = choix === "hier" ? minuit(auj) : Date.now() + 1;
    const k0 = choix === "jour" ? auj : choix === "hier" ? plus(auj, -1) : p.id === "max" && boutique ? cle(premier) : plus(auj, 1 - (choix === "max" ? 90 : Number(choix)));
    const debut = minuit(k0), tranches = [], index = {};
    let n = 1;
    const unJour = choix === "jour" || choix === "hier";
    if (unJour) {
      for (let h = 0; h < 24; h++) tranches.push({ court: h + " h", titre: h + " h – " + (h + 1) + " h" });
    } else {
      const jours = [];
      for (let k = k0; k <= auj; k = plus(k, 1)) jours.push(k);
      n = jours.length;
      const pas = n > 62 ? 7 : 1;
      jours.forEach((k, i) => {
        const j = Math.floor((i + (pas - n % pas) % pas) / pas);  // la dernière semaine est toujours complète
        if (!tranches[j]) tranches[j] = { court: jourCourt(k), titre: pas === 1 ? jourLong(k) : "Semaine du " + jourCourt(k) };
        index[k] = j;
      });
    }
    return {
      ...p, debut, fin, n, unJour, tranches, unite: unJour ? "heure" : n > 62 ? "semaine" : "jour",
      dans: (t) => t >= debut && t < fin,
      // décalage en jours de calendrier : juste aussi aux changements d'heure
      avantDe: (t) => t >= minuit(plus(k0, -n)) && t < (choix === "hier" ? debut : Date.now() - n * JOUR),
      avantConnu: p.avant != null && minuit(plus(k0, -n)) >= minuit(cle(premier)),
      tranche: (t) => (unJour ? heure(t) : index[cle(t)]),
    };
  }

  function delta(v, avant, p) {
    if (!p.avantConnu) return "";
    if (!avant) return v ? '<span class="delta monte">▲</span> contre 0 juste avant' : "rien juste avant non plus";
    const x = Math.round((v - avant) / avant * 100);
    return '<span class="delta ' + (x > 0 ? "monte" : x < 0 ? "baisse" : "") + '">' + (x > 0 ? "▲ +" : x < 0 ? "▼ " : "") + nb(x) + " %</span> par rapport " + p.avant;
  }

  const kpis = (l) => l.map((k) => '<div class="kpi"><span class="nom">' + k[0] + '</span><div class="valeur">' + k[1] + '</div><div class="sous">' + k[2] + "</div></div>").join("");

  // ---------- graphiques ----------
  const dessins = new Map();
  let attente = 0;
  window.addEventListener("resize", () => { cancelAnimationFrame(attente); attente = requestAnimationFrame(() => dessins.forEach((f) => f())); });
  document.addEventListener("pointerdown", (e) => document.querySelectorAll(".zone").forEach((z) => { if (!z.contains(e.target) && z.cacher) z.cacher(); }));

  function graduations(min, max, entier) {
    const brut = (max - min) / 4 || 1, m = 10 ** Math.floor(Math.log10(brut));
    let pas = [1, 2, 5, 10].map((x) => x * m).find((x) => x >= brut);
    if (entier) pas = Math.max(1, Math.round(pas));
    const l = [];
    for (let v = Math.floor(min / pas) * pas; v < max + pas; v += pas) l.push(v);
    return l;
  }

  /** Repères du bas : autant qu'il en tient, sans se toucher. */
  function repere(n, largeur) { return Math.max(1, Math.ceil(n / Math.max(2, Math.floor(largeur / 62)))); }

  function survol(zone, svg, G, D, W, n, x, html) {
    const bulle = document.createElement("div"), trait = svg.querySelector(".curseur");
    bulle.className = "bulle"; bulle.hidden = true; zone.append(bulle);
    let i = -1;
    const montrer = (j) => {
      i = Math.max(0, Math.min(n - 1, j));
      const h = html(i);
      if (!h) { zone.cacher(); return; }
      bulle.innerHTML = h; bulle.hidden = false;
      trait.setAttribute("x1", x(i)); trait.setAttribute("x2", x(i)); trait.setAttribute("visibility", "visible");
      const px = x(i), l = bulle.offsetWidth, bord = parseFloat(getComputedStyle(zone).paddingLeft);
      const droite = bord + px + 14;
      bulle.style.left = Math.max(4, droite + l < zone.clientWidth ? droite : bord + px - l - 14) + "px";
    };
    zone.cacher = () => { bulle.hidden = true; trait.setAttribute("visibility", "hidden"); };
    const viser = (e) => { const r = svg.getBoundingClientRect(), px = (e.clientX - r.left) * W / r.width; let b = 0; for (let j = 1; j < n; j++) if (Math.abs(x(j) - px) < Math.abs(x(b) - px)) b = j; montrer(b); };
    svg.addEventListener("pointermove", viser);
    svg.addEventListener("pointerdown", viser);
    svg.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") zone.cacher(); });
    svg.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight") montrer(i + 1); else if (e.key === "ArrowLeft") montrer(i - 1); else if (e.key === "Escape") zone.cacher(); else return;
      e.preventDefault();
    });
    svg.addEventListener("blur", () => zone.cacher());
  }

  const lignes = (graines, y, G, W, D, fmt) => graines.map((v) => '<line x1="' + G + '" x2="' + (W - D) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="var(--grille)"/><text x="' + (G - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + fmt(v) + "</text>").join("");

  /** Colonnes empilées. o : tranches, series [{nom, couleur, vals}], fmt, axe, nom, sans (nombre de tranches sans relevé au début). */
  function colonnes(id, o) {
    const f = () => {
      const zone = $(id), W = Math.round(zone.clientWidth - 2 * parseFloat(getComputedStyle(zone).paddingLeft));
      if (W < 50) return;
      const n = o.tranches.length, H = 250, G = o.marge || 40, D = 6, T = 22, B = 28;
      const tot = o.tranches.map((_, i) => o.series.reduce((s, r) => s + r.vals[i], 0)), max = Math.max(...tot);
      if (!max) { zone.innerHTML = '<p class="etat">' + o.rien + "</p>"; return; }
      const gr = graduations(0, max, o.entier).filter((v, i, l) => !i || l[i - 1] < max), haut = gr[gr.length - 1];
      const pas = (W - G - D) / n, larg = Math.min(24, Math.max(2, pas * .68)), x = (i) => G + pas * (i + .5), y = (v) => T + (H - T - B) * (1 - v / haut);
      let s = '<svg viewBox="0 0 ' + W + " " + H + '" height="' + H + '" tabindex="0" role="img" aria-label="' + esc(o.nom) + '">' + lignes(gr, y, G, W, D, o.axe || nb);
      if (o.sans > 0 && pas * o.sans > 110) s += '<text x="' + (G + pas * o.sans / 2) + '" y="' + (H - B - 12) + '" text-anchor="middle">Pas encore de relevé</text>';
      s += '<line class="curseur" y1="' + T + '" y2="' + (H - B) + '" stroke="var(--doux)" visibility="hidden"/>';
      const sommet = tot.indexOf(max), r = repere(n, W - G);
      o.tranches.forEach((t, i) => {
        let bas = 0;
        const pleins = o.series.filter((q) => q.vals[i] > 0);
        pleins.forEach((q, j) => {
          const y1 = y(bas), y0 = y(bas += q.vals[i]), fin = j === pleins.length - 1, h = Math.max(1, y1 - y0 - (fin ? 0 : 2)), a = fin ? Math.min(4, h, larg / 2) : 0, x0 = x(i) - larg / 2;
          s += '<path fill="' + q.couleur + '" d="M' + x0 + " " + y1 + "v" + (a - h) + "q0 " + -a + " " + a + " " + -a + "h" + (larg - 2 * a) + "q" + a + " 0 " + a + " " + a + "v" + (h - a) + 'z"/>';
        });
        if ((n - 1 - i) % r === 0) s += '<text x="' + Math.min(W - 20, Math.max(G + 12, x(i))) + '" y="' + (H - 7) + '" text-anchor="middle">' + t.court + "</text>";
      });
      s += '<text class="fort" x="' + Math.min(W - 26, Math.max(G + 20, x(sommet))) + '" y="' + (y(max) - 7) + '" text-anchor="middle">' + o.fmt(max) + "</text>";
      zone.innerHTML = s + "</svg>";
      survol(zone, zone.firstChild, G, D, W, n, x, (i) => "<b>" + o.tranches[i].titre + "</b>" + (i < o.sans ? "<div>Pas encore de relevé</div>"
        : o.series.map((q) => '<div><span class="cle"><i style="background:' + q.couleur + '"></i>' + esc(q.nom) + "</span><b>" + o.fmt(q.vals[i]) + "</b></div>").join("")
        + (o.series.length > 1 ? "<div><span>Total</span><b>" + o.fmt(tot[i]) + "</b></div>" : "")));
    };
    dessins.set(id, f); f();
  }

  /** Courbes de place (1 en haut). o : debut, fin, series [{nom, couleur, pts: [[temps, place]]}]. */
  function places(id, o) {
    const f = () => {
      const zone = $(id), W = Math.round(zone.clientWidth - 2 * parseFloat(getComputedStyle(zone).paddingLeft));
      if (W < 50) return;
      const H = 250, G = 40, D = 12, T = 14, B = 28, tous = o.series.flatMap((q) => q.pts);
      if (!tous.length) { zone.innerHTML = '<p class="etat">Aucune place relevée sur cette période.</p>'; return; }
      let a = Math.min(...tous.map((p) => p[1])), b = Math.max(...tous.map((p) => p[1]));
      const gr = graduations(Math.max(1, a - 1), b + 1, true).map((v) => Math.max(1, v));
      a = gr[0]; b = gr[gr.length - 1];
      const x = (t) => G + (W - G - D) * (t - o.debut) / (o.fin - o.debut), y = (v) => T + (H - T - B) * (v - a) / (b - a);
      let s = '<svg viewBox="0 0 ' + W + " " + H + '" height="' + H + '" tabindex="0" role="img" aria-label="Place au classement de chaque site">' + lignes([...new Set(gr)], y, G, W, D, nb);
      const nt = Math.max(2, Math.min(o.unJour ? 6 : Math.max(2, o.n), Math.floor((W - G) / 80)));
      for (let i = 0; i < nt; i++) {
        const t = o.debut + (o.fin - 1 - o.debut) * i / (nt - 1);
        s += '<text x="' + x(t) + '" y="' + (H - 7) + '" text-anchor="' + (i ? (i === nt - 1 ? "end" : "middle") : "start") + '">' + (o.unJour ? date(t, { hour: "2-digit", minute: "2-digit" }) : jourCourt(cle(t))) + "</text>";
      }
      s += '<line class="curseur" y1="' + T + '" y2="' + (H - B) + '" stroke="var(--doux)" visibility="hidden"/>';
      o.series.forEach((q) => {
        if (!q.pts.length) return;
        const d = q.pts[q.pts.length - 1];
        s += '<path fill="none" stroke="' + q.couleur + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" d="' + q.pts.map((p, i) => (i ? "L" : "M") + x(p[0]).toFixed(1) + " " + y(p[1]).toFixed(1)).join("") + '"/>'
          + '<circle cx="' + x(d[0]) + '" cy="' + y(d[1]) + '" r="5" fill="' + q.couleur + '" stroke="var(--carte)" stroke-width="2"/>';
      });
      zone.innerHTML = s + "</svg>";
      const temps = [...new Set(tous.map((p) => p[0]))].sort((m, n) => m - n);
      survol(zone, zone.firstChild, G, D, W, temps.length, (i) => x(temps[i]), (i) => "<b>" + date(temps[i], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) + "</b>"
        + o.series.filter((q) => q.pts.length).map((q) => {
          const p = q.pts.reduce((m, c) => (Math.abs(c[0] - temps[i]) < Math.abs(m[0] - temps[i]) ? c : m));
          return '<div><span class="cle"><i style="background:' + q.couleur + '"></i>' + esc(q.nom) + "</span><b>" + ordinal(p[1]) + "</b></div>";
        }).join(""));
    };
    dessins.set(id, f); f();
  }
  const ordinal = (n) => nb(n) + (n === 1 ? "er" : "e");

  const detail = (id, o) => {
    $(id).innerHTML = "<table><thead><tr><th>" + (o.unite[0].toUpperCase() + o.unite.slice(1)) + "</th>" + o.series.map((q) => '<th class="n">' + esc(q.nom) + "</th>").join("") + "</tr></thead><tbody>"
      + o.tranches.map((t, i) => (i < o.sans ? "" : "<tr><td>" + t.titre + "</td>" + o.series.map((q) => '<td class="n">' + o.fmt(q.vals[i]) + "</td>").join("") + "</tr>")).reverse().join("") + "</tbody></table>";
  };

  /** Lit toute une table : la 1re page donne le nombre de lignes, les suivantes partent ensemble. */
  async function tout(requete) {
    const page = async (de) => { const r = await requete().range(de, de + 999); if (r.error) throw r.error; return r; };
    const un = await page(0), out = [...un.data], reste = [];
    for (let de = 1000; de < (un.count || 0); de += 1000) reste.push(page(de));
    (await Promise.all(reste)).forEach((r) => out.push(...r.data));
    return out;
  }

  return { $, esc, nb, JOUR, cle, plus, minuit, date, jourCourt, periode, delta, kpis, colonnes, places, detail, ordinal, tout, surPeriode: (f) => ecoute.push(f) };
})();
