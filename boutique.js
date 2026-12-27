// Valdoria Admin — page Boutique : paiements Tebex (argent réel) et achats en points boutique (PB).
// Tables boutique_paiements et boutique_achats de Supabase, lisibles seulement par les fondateurs (RLS).
(() => {
  const { $, esc, nb } = VA;
  const euros = (v) => Number(v || 0).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
  const rond = (v) => Number(v).toLocaleString("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: v % 1 ? 1 : 0, minimumFractionDigits: 0 });
  const quand = (t) => VA.date(t, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const s = (n) => (n > 1 ? "s" : "");
  const STATUTS = { "Complete": "Payé", "Refund": "Remboursé", "Chargeback": "Contesté", "Declined": "Refusé", "Pending Checkout": "En cours", "Payment Processing": "En cours" };
  const paye = (p) => p.statut === "Complete";
  const total = (l) => l.reduce((t, p) => t + Number(p.montant || 0), 0);

  let sb = null, paiements = [], achats = [], pret = false;

  const table = (nom) => VA.tout(() => sb.from(nom).select("*", { count: "exact" }).order("date", { ascending: false }));

  async function charger() {
    try {
      [paiements, achats] = await Promise.all([table("boutique_paiements"), table("boutique_achats")]);
    } catch (e) {
      if (!pret) vide("Impossible de lire la boutique : " + (e.message || e));
      return;
    }
    if (!paiements.length && !achats.length) { vide("Aucune vente pour le moment. Le serveur envoie les paiements toutes les 15 minutes, et chaque achat en points dès qu'il a lieu."); return; }
    [...paiements, ...achats].forEach((x) => { x.t = Date.parse(x.date); });
    pret = true;
    $("#b-vide").hidden = true; $("#b-contenu").hidden = false;
    rendre();
  }

  function rendre() {
    if (!pret || $("#page-boutique").hidden) return;
    const premier = Math.min(...[...paiements, ...achats].map((x) => x.t)), p = VA.periode(premier, true);
    const maj = paiements.reduce((m, x) => (x.maj > m ? x.maj : m), "");
    $("#b-maj").textContent = maj ? "Paiements relevés " + VA.date(maj, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) : "";
    const pay = paiements.filter((x) => p.dans(x.t)), ok = pay.filter(paye), ach = achats.filter((x) => p.dans(x.t)), okTout = paiements.filter(paye);
    const mois = VA.minuit(VA.cle(Date.now()).slice(0, 8) + "01"), okMois = okTout.filter((x) => x.t >= mois);
    const v = total(ok), pb = ach.reduce((t, a) => t + (a.prix || 0), 0);
    const avant = total(okTout.filter((x) => p.avantDe(x.t)));
    $("#b-kpis").innerHTML = VA.kpis([
      ["Ventes, " + p.nom, euros(v), VA.delta(v, avant, p) || ok.length + " paiement" + s(ok.length)],
      ["Panier moyen", ok.length ? euros(v / ok.length) : "—", ok.length + " paiement" + s(ok.length)],
      ["PB dépensés", nb(pb), ach.length + " achat" + s(ach.length)],
      ["Ce mois-ci", euros(total(okMois)), euros(total(okTout)) + " depuis l'ouverture"],
    ]);

    const vals = p.tranches.map(() => 0);
    ok.forEach((x) => { vals[p.tranche(x.t)] += Number(x.montant || 0); });
    const o = { tranches: p.tranches, series: [{ nom: "Ventes", couleur: "#bf9233", vals }], fmt: euros, axe: rond, marge: 56, sans: 0, unite: p.unite, nom: "Ventes par " + p.unite, rien: "Aucune vente sur cette période." };
    $("#b-g-titre").textContent = "Ventes par " + p.unite;
    VA.colonnes("#b-graphe", o); VA.detail("#b-detail", o);

    $("#b-pay-total").textContent = pay.length + " paiement" + s(pay.length) + ", " + p.nom;
    $("#b-paiements").innerHTML = pay.length ? pay.map((x) => {
      const st = STATUTS[x.statut] || x.statut || "—";
      return "<tr><td>" + quand(x.t) + "</td><td><b>" + esc(x.joueur || "—") + "</b></td><td>" + esc(x.paquets || "—") + "</td>"
        + '<td class="n' + (paye(x) || /En cours/.test(st) ? "" : " barre") + '">' + euros(x.montant) + '</td><td class="n"><span class="badge ' + (paye(x) ? "ok" : /En cours/.test(st) ? "" : "non") + '">' + esc(st) + "</span></td></tr>";
    }).join("") : '<tr><td colspan="5" class="vide">Aucun paiement sur la période.</td></tr>';

    $("#b-achats-total").textContent = nb(pb) + " PB" + (ach.length > 200 ? " (200 derniers achats)" : "");
    $("#b-achats").innerHTML = ach.length ? ach.slice(0, 200).map((a) =>
      "<tr><td>" + quand(a.t) + "</td><td><b>" + esc(a.joueur) + "</b></td><td>" + esc(a.article) + '</td><td class="n">' + nb(a.prix) + " PB</td></tr>"
    ).join("") : '<tr><td colspan="4" class="vide">Aucun achat sur la période.</td></tr>';

    const top = new Map(), de = (k) => { if (!top.has(k)) top.set(k, { e: 0, pb: 0 }); return top.get(k); };
    ok.forEach((x) => { de(x.joueur || "—").e += Number(x.montant || 0); });
    ach.forEach((a) => { de(a.joueur || "—").pb += a.prix || 0; });
    const l = [...top].sort((a, b) => b[1].e - a[1].e || b[1].pb - a[1].pb).slice(0, 15), rien = '<span class="vide">—</span>';
    $("#b-top").innerHTML = l.length ? l.map(([n, x]) =>
      "<tr><td><b>" + esc(n) + '</b></td><td class="n">' + (x.e ? euros(x.e) : rien) + '</td><td class="n">' + (x.pb ? nb(x.pb) + " PB" : rien) + "</td></tr>"
    ).join("") : '<tr><td colspan="3" class="vide">Personne sur la période.</td></tr>';
  }

  function vide(t) { $("#b-contenu").hidden = true; $("#b-vide").hidden = false; $("#b-vide").textContent = t; $("#b-maj").textContent = ""; }

  VA.surPeriode(rendre);
  window.pageBoutique = (client) => { sb = client; rendre(); return charger(); };
})();
