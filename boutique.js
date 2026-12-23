// Valdoria Admin — page Boutique : paiements Tebex (argent réel) et achats en points boutique (PB).
// Tables boutique_paiements et boutique_achats de Supabase, lisibles seulement par les fondateurs (RLS).
(() => {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const euros = (v) => Number(v || 0).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
  const nb = (v) => Number(v || 0).toLocaleString("fr-FR");
  const date = (d) => new Date(d).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const STATUTS = { "Complete": "Payé", "Refund": "Remboursé", "Chargeback": "Contesté", "Declined": "Refusé", "Pending Checkout": "En cours", "Payment Processing": "En cours" };
  const paye = (p) => p.statut === "Complete";

  let sb = null, jours = 30;

  async function tout(table, colonneDate, depuis) {
    const out = [];
    for (let de = 0; ; de += 1000) {
      let q = sb.from(table).select("*");
      if (depuis) q = q.gte(colonneDate, depuis);
      const r = await q.order(colonneDate, { ascending: false }).range(de, de + 999);
      if (r.error) throw r.error;
      out.push(...r.data);
      if (r.data.length < 1000) break;
    }
    return out;
  }

  async function charger() {
    const depuis = jours ? new Date(Date.now() - jours * 86400000).toISOString() : null;
    let paiements, achats, tousPaiements;
    try {
      [paiements, achats, tousPaiements] = await Promise.all([
        tout("boutique_paiements", "date", depuis),
        tout("boutique_achats", "date", depuis),
        tout("boutique_paiements", "date", null),
      ]);
    } catch (e) {
      vide("Impossible de lire la boutique : " + esc(e.message || e)); return;
    }
    if (!tousPaiements.length && !achats.length) {
      vide("Aucune vente pour le moment. Le serveur envoie les paiements toutes les 15 minutes, et chaque achat en points dès qu'il a lieu.");
      return;
    }
    $("#b-vide").hidden = true; $("#b-contenu").hidden = false;
    const maj = tousPaiements.reduce((m, p) => (p.maj > m ? p.maj : m), "");
    $("#b-maj").textContent = maj ? "Paiements relevés " + new Date(maj).toLocaleString("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) : "";

    // indicateurs
    const debutMois = new Date(); debutMois.setDate(1); debutMois.setHours(0, 0, 0, 0);
    const okPeriode = paiements.filter(paye);
    const okMois = tousPaiements.filter((p) => paye(p) && new Date(p.date) >= debutMois);
    const okTout = tousPaiements.filter(paye);
    const somme = (l) => l.reduce((t, p) => t + Number(p.montant || 0), 0);
    const pb = achats.reduce((t, a) => t + (a.prix || 0), 0);
    const acheteurs = new Set(okPeriode.map((p) => (p.joueur || "").toLowerCase())).size;
    const label = jours ? jours + " derniers jours" : "depuis l'ouverture";
    $("#b-kpis").innerHTML = [
      ["Ventes", euros(somme(okPeriode)), okPeriode.length + " paiement" + (okPeriode.length > 1 ? "s" : "") + " · " + label],
      ["Ce mois-ci", euros(somme(okMois)), okMois.length + " paiement" + (okMois.length > 1 ? "s" : "")],
      ["Depuis l'ouverture", euros(somme(okTout)), "panier moyen " + euros(okTout.length ? somme(okTout) / okTout.length : 0)],
      ["PB dépensés", nb(pb), achats.length + " achat" + (achats.length > 1 ? "s" : "") + " · " + acheteurs + " acheteur" + (acheteurs > 1 ? "s" : "") + " payant" + (acheteurs > 1 ? "s" : "")],
    ].map((k) => '<div class="kpi"><span class="nom">' + k[0] + '</span><div class="valeur">' + k[1] + '</div><div class="sous">' + k[2] + "</div></div>").join("");

    // paiements
    $("#b-paiements").innerHTML = paiements.length ? paiements.map((p) => {
      const st = STATUTS[p.statut] || p.statut || "—";
      const badge = paye(p) ? '<span class="badge monte">' + esc(st) + "</span>" : '<span class="badge">' + esc(st) + "</span>";
      return "<tr><td>" + date(p.date) + "</td><td><b>" + esc(p.joueur || "—") + "</b></td><td>" + esc(p.paquets || "—") + "</td>"
        + '<td class="n' + (paye(p) ? "" : " barre-txt") + '">' + euros(p.montant) + '</td><td class="n">' + badge + "</td></tr>";
    }).join("") : '<tr><td colspan="5" class="vide">Aucun paiement sur la période.</td></tr>';

    // achats en points
    $("#b-achats-total").textContent = nb(pb) + " PB";
    $("#b-achats").innerHTML = achats.length ? achats.slice(0, 200).map((a) =>
      "<tr><td>" + date(a.date) + "</td><td><b>" + esc(a.joueur) + "</b></td><td>" + esc(a.article) + '</td><td class="n">' + nb(a.prix) + " PB</td></tr>"
    ).join("") : '<tr><td colspan="4" class="vide">Aucun achat sur la période.</td></tr>';

    // meilleurs acheteurs
    const top = {};
    okPeriode.forEach((p) => { const k = p.joueur || "—"; (top[k] = top[k] || { e: 0, pb: 0 }).e += Number(p.montant || 0); });
    achats.forEach((a) => { const k = a.joueur || "—"; (top[k] = top[k] || { e: 0, pb: 0 }).pb += a.prix || 0; });
    const lignes = Object.entries(top).sort((a, b) => b[1].e - a[1].e || b[1].pb - a[1].pb).slice(0, 15);
    $("#b-top").innerHTML = lignes.length ? lignes.map(([n, v]) =>
      "<tr><td><b>" + esc(n) + '</b></td><td class="n">' + (v.e ? euros(v.e) : '<span class="vide">—</span>') + '</td><td class="n">' + (v.pb ? nb(v.pb) + " PB" : '<span class="vide">—</span>') + "</td></tr>"
    ).join("") : '<tr><td colspan="3" class="vide">Personne sur la période.</td></tr>';
  }

  function vide(html) { $("#b-contenu").hidden = true; $("#b-vide").hidden = false; $("#b-vide").innerHTML = html; $("#b-maj").textContent = ""; }

  document.querySelectorAll("#b-periode button").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll("#b-periode button").forEach((x) => x.setAttribute("aria-pressed", x === b));
    jours = Number(b.dataset.j);
    charger();
  }));

  window.pageBoutique = (client, premiere) => {
    sb = client;
    charger();
    if (premiere) setInterval(() => { if (!$("#page-boutique").hidden && !$("#vue-app").hidden) charger(); }, 5 * 60000);
  };
})();
