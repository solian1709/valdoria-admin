// Valdoria Admin — page Votes. Le serveur envoie un relevé par site toutes les 15 minutes (table stats_votes) :
// les votes d'une période se calculent avec l'écart entre deux relevés.
(() => {
  const { $, esc, nb, JOUR, cle, date, jourCourt, ordinal } = VA;
  const GARDE = 121;                    // jours de relevés chargés : 90 affichés + 30 pour le compteur glissant
  const INSCRIPTION = "2026-12-22";     // Valdoria est sur les sites depuis le 21/12 : le 1er relevé compte alors comme des votes
  // une couleur par site, toujours la même
  const COULEURS = { "Top-Serveurs.net": "#bf9233", "Serveur-Prive.net": "#5b86ee", "Serveurs-Minecraft.org": "#d0607a" };
  const couleur = (n) => COULEURS[n] || "#8a8fa3";

  let sb = null, lignes = [], gains = [], noms = [], enCours = null;

  const requete = (depuis, strict) => () => {
    const q = sb.from("stats_votes").select("site, releve, votes_jour, votes_mois, votes_total, place", { count: "exact" });
    return (strict ? q.gt("releve", depuis) : q.gte("releve", depuis)).order("releve", { ascending: true }).order("site", { ascending: true });
  };

  async function lire() {
    const nouveau = lignes.length ? await VA.tout(requete(lignes[lignes.length - 1].releve, true))
      : await VA.tout(requete(new Date(Date.now() - GARDE * JOUR).toISOString(), false));
    nouveau.forEach((l) => { l.t = Date.parse(l.releve); l.j = cle(l.t); });
    lignes = lignes.concat(nouveau);
    noms = [...new Set(lignes.map((l) => l.site))].sort((a, b) => Object.keys(COULEURS).indexOf(a) - Object.keys(COULEURS).indexOf(b));
    gains = noms.flatMap((n) => ecarts(lignes.filter((l) => l.site === n)));
  }

  /** Votes gagnés entre deux relevés d'un site : avec « votes du jour » s'il le donne, sinon avec son compteur
   *  des 30 derniers jours, auquel on rajoute les votes qui en sont sortis. */
  function ecarts(s) {
    const out = [], parJour = s.some((l) => l.votes_jour != null), champ = parJour ? "votes_jour" : "votes_mois";
    let avant = null, jour = null, sortis = 0, k = 0;
    s.forEach((l) => {
      const v = l[champ];
      if (v == null) return;
      let g;
      if (parJour) {
        if (l.j !== jour) { jour = l.j; avant = 0; }   // le compteur repart de 0 chaque jour
        g = v - avant; avant = Math.max(avant, v);
      } else {
        while (k < out.length && out[k].t <= l.t - 30 * JOUR) sortis += out[k++].n;
        const cumul = v + sortis;
        g = avant == null ? (l.j <= INSCRIPTION ? v : 0) : cumul - avant; avant = Math.max(avant ?? 0, cumul);
      }
      if (g > 0) out.push({ site: l.site, t: l.t, n: g });
    });
    return out;
  }

  const somme = (l) => l.reduce((t, g) => t + g.n, 0);

  function rendre() {
    if (!lignes.length || $("#page-votes").hidden) return;
    const premier = lignes[0].t, p = VA.periode(premier), dedans = gains.filter((g) => p.dans(g.t)), n = somme(dedans);
    const debut = Math.max(p.debut, VA.minuit(cle(premier)));
    $("#maj").textContent = "Dernier relevé " + date(lignes[lignes.length - 1].t, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

    // relevés plus récents que la période : le dire, sinon 30 et 90 jours paraissent en panne
    const manque = p.debut < VA.minuit(cle(premier)), info = $("#v-info");
    info.hidden = !manque;
    if (manque) info.innerHTML = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="10" cy="10" r="7.5"/><path d="M10 9.5v4M10 6.5v.1"/></svg><span>Les relevés ont commencé le ' + jourCourt(cle(premier)) + " : cette période affiche tout ce qu'on a pour l'instant.</span>";

    // série par site
    const series = noms.map((s) => { const vals = p.tranches.map(() => 0); dedans.forEach((g) => { if (g.site === s) vals[p.tranche(g.t)] += g.n; }); return { nom: s, couleur: couleur(s), vals }; });
    const sans = manque ? p.tranche(premier) : 0;

    // place : relevés de la période, et le dernier d'avant pour l'évolution
    const infos = noms.map((s) => {
      const l = lignes.filter((x) => x.site === s && x.place != null), ici = l.filter((x) => p.dans(x.t)), av = l.filter((x) => x.t < p.debut).pop();
      const fin = ici[ici.length - 1], dep = av || ici[0], toutes = lignes.filter((x) => x.site === s), der = toutes[toutes.length - 1];
      const gagnes = somme(gains.filter((g) => g.site === s));
      return { s, ici, fin, evol: fin && dep && dep !== fin ? dep.place - fin.place : null, votes: somme(dedans.filter((g) => g.site === s)),
        total: der.votes_total != null ? der.votes_total : Math.max(der.votes_mois || 0, gagnes) };
    });
    const classes = infos.filter((i) => i.fin).sort((a, b) => a.fin.place - b.fin.place);

    // indicateurs
    const tot = p.tranches.map((_, i) => series.reduce((t, q) => t + q.vals[i], 0)), mieux = tot.indexOf(Math.max(...tot));
    const jours = Math.max(1, Math.round((VA.minuit(cle(p.fin - 1)) - debut) / JOUR) + 1);
    const avant = somme(gains.filter((g) => p.avantDe(g.t)));
    $("#kpis").innerHTML = VA.kpis([
      ["Votes, " + p.nom, nb(n), VA.delta(n, avant, p) || "tous sites confondus"],
      p.unJour ? ["Meilleure heure", n ? p.tranches[mieux].court : "—", n ? nb(tot[mieux]) + " vote" + (tot[mieux] > 1 ? "s" : "") : "aucun vote"]
        : ["Votes par jour", nb(Math.round(n / jours)), "sur " + jours + " jour" + (jours > 1 ? "s" : "")],
      ["Meilleure place", classes.length ? ordinal(classes[0].fin.place) : "—", classes.length ? esc(classes[0].s) : "aucun site classé"],
      ["Total des votes", nb(infos.reduce((t, i) => t + i.total, 0)), "toutes périodes"],
    ]);

    // graphiques
    const o = { tranches: p.tranches, series, fmt: nb, entier: true, sans, unite: p.unite, nom: "Votes par " + p.unite, rien: "Aucun vote sur cette période." };
    $("#g-votes-titre").textContent = "Votes par " + p.unite;
    $("#g-votes-total").textContent = nb(n) + " vote" + (n > 1 ? "s" : "") + ", " + p.nom;
    VA.colonnes("#g-votes", o); VA.detail("#v-detail", o);
    const leg = (l) => l.map((s) => '<span class="cle"><i style="background:' + couleur(s) + '"></i>' + esc(s) + "</span>").join("");
    $("#leg-votes").innerHTML = leg(noms);
    $("#leg-place").innerHTML = leg(infos.filter((i) => i.ici.length).map((i) => i.s));
    const pas = Math.max(1, (p.fin - debut) / 300);   // 300 points au plus par courbe
    VA.places("#g-place", { debut, fin: p.fin, n: jours, unJour: p.unJour || jours === 1, series: infos.map((i) => ({ nom: i.s, couleur: couleur(i.s),
      pts: i.ici.filter((l, k, a) => k === a.length - 1 || Math.floor(l.t / pas) !== Math.floor(a[k + 1].t / pas)).map((l) => [l.t, l.place]) })) });

    // tableau
    $("#s-periode").textContent = p.nom[0].toUpperCase() + p.nom.slice(1);
    $("#lignes").innerHTML = infos.map((i) => '<tr><td><div class="site"><i style="background:' + couleur(i.s) + '"></i>' + esc(i.s) + "</div></td>"
      + '<td class="n" data-l="Place">' + (i.fin ? '<span class="gros">' + ordinal(i.fin.place) + "</span>" : '<span class="vide">non classé</span>') + "</td>"
      + '<td class="n" data-l="Évolution">' + (i.evol == null ? '<span class="vide">—</span>' : i.evol > 0 ? '<span class="delta monte">▲ ' + i.evol + "</span>" : i.evol < 0 ? '<span class="delta baisse">▼ ' + -i.evol + "</span>" : '<span class="vide">stable</span>') + "</td>"
      + '<td class="n" data-l="Votes"><span class="gros">' + nb(i.votes) + "</span></td>"
      + '<td class="n" data-l="Part">' + (n ? Math.round(i.votes / n * 100) + " %" : "—") + "</td>"
      + '<td class="n" data-l="Total">' + nb(i.total) + "</td></tr>").join("");
  }

  function vide(t) { $("#contenu").hidden = true; $("#vide").hidden = false; $("#vide").textContent = t; $("#maj").textContent = ""; }

  async function charger() {
    try {
      enCours = enCours || lire();
      await enCours;
    } catch (e) {
      if (!lignes.length) vide("Impossible de lire les statistiques : " + (e.message || e));
      return;
    } finally { enCours = null; }
    if (!lignes.length) { vide("Aucun relevé pour le moment. Le serveur envoie les chiffres toutes les 15 minutes."); return; }
    $("#vide").hidden = true; $("#contenu").hidden = false;
    rendre();
  }

  VA.surPeriode(rendre);
  window.pageVotes = (client) => { sb = client; rendre(); return charger(); };
})();
