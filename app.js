// Valdoria Admin — tableau de bord privé des fondateurs (votes et place sur chaque site de vote).
// Données dans Supabase (table stats_votes) : seuls les comptes de la table « fondateurs » peuvent les lire (RLS).
const SUPABASE_URL = "https://shukwxhrzvhbzazysfxh.supabase.co";
const SUPABASE_ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNodWt3eGhyenZoYnphenlzZnhoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc4NzYyMjEsImV4cCI6MjExMzQ1MjIyMX0.8lPI3TPN2xr26HshUoMwNHoyI_55JqEVolZ1d69HrWk";
// Noir et blanc : chaque site se distingue par son trait (plein, tirets, pointillés).
const TRAITS = [
  { couleur: "#1a1a1a", tirets: "" },
  { couleur: "#5c5c5c", tirets: "7 5" },
  { couleur: "#a3a3a3", tirets: "2 4" },
  { couleur: "#1a1a1a", tirets: "12 4 2 4" },
];

(() => {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const nb = (v) => (v == null ? "—" : Number(v).toLocaleString("fr-FR"));
  const ordinal = (n) => n + (n === 1 ? "er" : "e");
  const trait = (i, w) => '<svg width="' + (w || 22) + '" height="4"><line x1="1" y1="2" x2="' + ((w || 22) - 1) + '" y2="2" stroke="' + TRAITS[i % TRAITS.length].couleur
    + '" stroke-width="2" stroke-linecap="round" stroke-dasharray="' + TRAITS[i % TRAITS.length].tirets + '"/></svg>';
  const vue = (v) => { $("#vue-connexion").hidden = v !== "connexion"; $("#vue-app").hidden = v !== "app"; };

  if (!window.supabase) { document.body.innerHTML = '<p class="etat">Le service est injoignable. Réessaie dans un instant.</p>'; return; }
  const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON);

  // ---------- connexion ----------
  const form = $("#form"), erreur = $("#erreur"), bouton = $("#bouton");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    erreur.textContent = "";
    bouton.disabled = true;
    const r = await sb.auth.signInWithPassword({ email: form.email.value.trim(), password: form.mdp.value });
    bouton.disabled = false;
    if (r.error) {
      erreur.textContent = /invalid login/i.test(r.error.message) ? "E-mail ou mot de passe incorrect."
        : /rate|too many/i.test(r.error.message) ? "Trop d'essais : patiente quelques minutes." : r.error.message;
      return;
    }
    form.reset();
  });
  $("#deconnexion").addEventListener("click", () => sb.auth.signOut());

  // ---------- données ----------
  let jours = 30, lignes = [];
  document.querySelectorAll("#periode button").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll("#periode button").forEach((x) => x.setAttribute("aria-pressed", x === b));
    jours = Number(b.dataset.j);
    charger();
  }));

  async function lire(depuis) {
    const tout = [];
    for (let de = 0; ; de += 1000) {
      const r = await sb.from("stats_votes").select("site, releve, votes_jour, votes_mois, votes_total, place, details")
        .gte("releve", depuis).order("releve", { ascending: true }).range(de, de + 999);
      if (r.error) throw r.error;
      tout.push(...r.data);
      if (r.data.length < 1000) break;
    }
    return tout;
  }

  function vide(html) { $("#contenu").hidden = true; $("#vide").hidden = false; $("#vide").innerHTML = html; }

  async function charger() {
    // au moins 25 h pour pouvoir comparer la place à celle d'hier
    const depuis = new Date(Date.now() - Math.max(jours, 1.05) * 86400000).toISOString();
    try {
      lignes = await lire(depuis);
    } catch (e) {
      vide("Impossible de lire les statistiques : " + esc(e.message || e)); $("#maj").textContent = ""; return;
    }
    if (!lignes.length) {
      vide("Aucun relevé pour le moment. Le serveur envoie les chiffres toutes les 15 minutes.");
      $("#maj").textContent = ""; return;
    }
    $("#vide").hidden = true; $("#contenu").hidden = false;
    rendre();
  }

  function rendre() {
    const parSite = {};
    lignes.forEach((l) => { (parSite[l.site] = parSite[l.site] || []).push(l); });
    const noms = Object.keys(parSite).sort();
    const der = {}, hier = {};
    const il24h = Date.now() - 86400000;
    noms.forEach((n) => {
      const s = parSite[n];
      der[n] = s[s.length - 1];
      hier[n] = [...s].reverse().find((l) => new Date(l.releve).getTime() <= il24h && l.place != null) || null;
    });
    const derniere = new Date(lignes[lignes.length - 1].releve);
    $("#maj").textContent = "Dernier relevé " + derniere.toLocaleString("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

    // indicateurs
    const somme = (k) => noms.reduce((t, n) => t + (der[n][k] || 0), 0);
    const classes = noms.filter((n) => der[n].place != null);
    const meilleur = classes.sort((a, b) => der[a].place - der[b].place)[0];
    // total d'un site : celui qu'il donne, sinon ses votes du mois (Valdoria est sur les sites depuis le 21/12/2026)
    const total = (l) => (l.votes_total != null ? l.votes_total : l.votes_mois);
    const totalConnu = noms.reduce((t, n) => t + (total(der[n]) || 0), 0);
    $("#kpis").innerHTML = [
      ["Votes aujourd'hui", nb(somme("votes_jour")), "tous sites"],
      ["Votes ce mois", nb(somme("votes_mois")), "tous sites"],
      ["Meilleure place", meilleur ? ordinal(der[meilleur].place) : "—", meilleur ? esc(meilleur) : "aucun site classé"],
      ["Votes au total", nb(totalConnu), "tous sites"],
    ].map((k) => '<div class="kpi"><span class="nom">' + k[0] + '</span><div class="valeur">' + k[1] + '</div><div class="sous">' + k[2] + "</div></div>").join("");

    // tableau
    $("#lignes").innerHTML = noms.map((n, i) => {
      const d = der[n];
      let evol = '<span class="vide">—</span>';
      if (d.place != null && hier[n]) {
        const x = hier[n].place - d.place;
        evol = x > 0 ? '<span class="badge monte">▲ ' + x + "</span>" : x < 0 ? '<span class="badge baisse">▼ ' + -x + "</span>" : '<span class="badge">=</span>';
      }
      return "<tr><td><div class=\"site\">" + trait(i) + "<div>" + esc(n) + "</div></div></td>"
        + '<td class="n" data-l="Place">' + (d.place != null ? '<span class="place">' + ordinal(d.place) + "</span>" : '<span class="vide">non fournie</span>') + "</td>"
        + '<td class="n" data-l="Évolution 24 h">' + evol + "</td>"
        + '<td class="n" data-l="Aujourd\'hui">' + nb(d.votes_jour) + '</td><td class="n" data-l="Ce mois">' + nb(d.votes_mois) + '</td><td class="n" data-l="Total">' + nb(total(d)) + "</td></tr>";
    }).join("");

    const leg = noms.map((n, i) => "<span>" + trait(i) + esc(n) + "</span>").join("");
    $("#leg1").innerHTML = leg; $("#leg2").innerHTML = leg;
    $("#g-votes-total").textContent = nb(somme("votes_mois")) + " ce mois";
    const debut = Date.now() - jours * 86400000;
    const visibles = lignes.filter((l) => new Date(l.releve).getTime() >= debut);
    graphe("#g-place", noms, visibles, "place", true, (v) => ordinal(v));
    graphe("#g-votes", noms, visibles, "votes_mois", false, (v) => nb(v));
  }

  // téléphone : graphiques redessinés plus étroits, pour que les textes restent lisibles
  const petit = window.matchMedia("(max-width: 720px)");
  petit.addEventListener("change", () => { if (lignes.length) rendre(); });
  // au doigt, l'info-bulle reste affichée jusqu'à ce qu'on touche ailleurs
  document.addEventListener("pointerdown", (ev) => {
    document.querySelectorAll(".graphe .zone").forEach((z) => {
      if (z.contains(ev.target)) return;
      const b = z.querySelector(".infobulle"), c = z.querySelector(".curseur");
      if (b) b.hidden = true;
      if (c) c.setAttribute("visibility", "hidden");
    });
  });

  // ---------- graphique (SVG, noir et blanc, info-bulle au survol) ----------
  function graphe(cible, noms, data, champ, inverse, fmt) {
    const zone = $(cible);
    const W = petit.matches ? 340 : 480, H = 230, G = 38, D = 8, Hh = 10, B = 26;
    const pts = data.filter((l) => l[champ] != null);
    if (!pts.length) { zone.innerHTML = '<p class="etat">Pas encore de données.</p>'; return; }
    const t0 = new Date(data[0].releve).getTime(), t1 = Math.max(t0 + 60000, new Date(data[data.length - 1].releve).getTime());
    let vmin = Math.min(...pts.map((l) => l[champ])), vmax = Math.max(...pts.map((l) => l[champ]));
    if (vmin === vmax) { vmin = Math.max(0, vmin - 2); vmax += 2; }
    const x = (t) => G + (W - G - D) * (t - t0) / (t1 - t0);
    const y = (v) => inverse ? Hh + (H - Hh - B) * (v - vmin) / (vmax - vmin) : H - B - (H - Hh - B) * (v - vmin) / (vmax - vmin);
    let s = '<svg viewBox="0 0 ' + W + " " + H + '" role="img">';
    for (let i = 0; i <= 4; i++) {
      const v = vmin + (vmax - vmin) * i / 4, yy = y(v);
      s += '<line x1="' + G + '" x2="' + (W - D) + '" y1="' + yy + '" y2="' + yy + '" stroke="#ebebeb"/>'
        + '<text x="' + (G - 8) + '" y="' + (yy + 4) + '" fill="#8a8a8a" font-size="12" text-anchor="end">' + Math.round(v) + "</text>";
    }
    const court = (t1 - t0) < 2 * 86400000;
    const reperes = petit.matches ? 2 : 4; // moins de dates sur téléphone, pour qu'elles ne se touchent pas
    for (let i = 0; i <= reperes; i++) {
      const t = t0 + (t1 - t0) * i / reperes;
      s += '<text x="' + x(t) + '" y="' + (H - 6) + '" fill="#8a8a8a" font-size="12" text-anchor="' + (i === 0 ? "start" : i === reperes ? "end" : "middle") + '">'
        + (court ? new Date(t).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })) + "</text>";
    }
    noms.forEach((n, i) => {
      const serie = pts.filter((l) => l.site === n);
      if (!serie.length) return;
      const tr = TRAITS[i % TRAITS.length];
      const d = serie.map((l, k) => (k ? "L" : "M") + x(new Date(l.releve).getTime()).toFixed(1) + " " + y(l[champ]).toFixed(1)).join(" ");
      s += '<path d="' + d + '" fill="none" stroke="' + tr.couleur + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" stroke-dasharray="' + tr.tirets + '"/>';
      if (serie.length === 1) s += '<circle cx="' + x(new Date(serie[0].releve).getTime()) + '" cy="' + y(serie[0][champ]) + '" r="3.5" fill="' + tr.couleur + '"/>';
    });
    s += '<line class="curseur" x1="0" x2="0" y1="' + Hh + '" y2="' + (H - B) + '" stroke="#1a1a1a" stroke-width="1" visibility="hidden"/>';
    s += '<rect x="' + G + '" y="0" width="' + (W - G - D) + '" height="' + (H - B) + '" fill="transparent"/></svg>';
    zone.innerHTML = s + '<div class="infobulle" hidden></div>';

    const svg = zone.querySelector("svg"), bulle = zone.querySelector(".infobulle"), curseur = zone.querySelector(".curseur");
    const montrer = (ev) => {
      const r = svg.getBoundingClientRect();
      const t = t0 + ((ev.clientX - r.left) * W / r.width - G) / (W - G - D) * (t1 - t0);
      let html = "", proche = null;
      noms.forEach((n, i) => {
        const serie = pts.filter((l) => l.site === n);
        if (!serie.length) return;
        const p = serie.reduce((a, b) => Math.abs(new Date(b.releve) - t) < Math.abs(new Date(a.releve) - t) ? b : a);
        if (!proche || Math.abs(new Date(p.releve) - t) < Math.abs(new Date(proche.releve) - t)) proche = p;
        html += "<div><span>" + trait(i, 16) + esc(n) + "</span><b>" + fmt(p[champ]) + "</b></div>";
      });
      if (!proche) return;
      const px = x(new Date(proche.releve).getTime());
      curseur.setAttribute("x1", px); curseur.setAttribute("x2", px); curseur.setAttribute("visibility", "visible");
      bulle.innerHTML = "<b>" + new Date(proche.releve).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) + "</b>" + html;
      bulle.hidden = false;
      const large = zone.clientWidth, demi = bulle.offsetWidth / 2 + 4;
      const lx = r.left - zone.getBoundingClientRect().left + px * r.width / W;
      bulle.style.left = Math.max(demi, Math.min(lx, large - demi)) + "px";
      bulle.style.top = "14px";
    };
    svg.addEventListener("pointermove", montrer);
    svg.addEventListener("pointerdown", montrer);
    svg.addEventListener("pointerleave", (ev) => {
      if (ev.pointerType !== "mouse") return; bulle.hidden = true; curseur.setAttribute("visibility", "hidden"); });
  }

  // ---------- session ----------
  async function demarrer() {
    const { data } = await sb.auth.getSession();
    const session = data.session;
    if (!session) { vue("connexion"); return; }
    const f = await sb.rpc("est_fondateur");
    if (f.error || f.data !== true) {
      await sb.auth.signOut();
      vue("connexion");
      erreur.textContent = "Ce compte n'a pas accès à l'administration.";
      return;
    }
    $("#email").textContent = session.user.email;
    $("#initiale").textContent = (session.user.email || "?")[0].toUpperCase();
    vue("app");
    page();
    charger();
  }
  // ---------- pages (menu de gauche) ----------
  let boutiqueOuverte = false;
  function page() {
    const nom = location.hash === "#boutique" ? "boutique" : "votes";
    document.querySelectorAll(".cote a[data-page]").forEach((a) => a.classList.toggle("actif", a.dataset.page === nom));
    $("#page-votes").hidden = nom !== "votes";
    $("#page-boutique").hidden = nom !== "boutique";
    if (nom === "boutique" && window.pageBoutique) { window.pageBoutique(sb, !boutiqueOuverte); boutiqueOuverte = true; }
  }
  // menu « Liens » de la barre du bas (téléphone et tablette)
  const boutonLiens = $("#bouton-liens"), liens = $("#liens");
  const ouvrirLiens = (oui) => { liens.classList.toggle("ouvert", oui); boutonLiens.setAttribute("aria-expanded", oui); };
  boutonLiens.addEventListener("click", () => ouvrirLiens(!liens.classList.contains("ouvert")));
  document.addEventListener("click", (ev) => { if (!boutonLiens.contains(ev.target) && !ev.target.closest(".liens small")) ouvrirLiens(false); });
  document.addEventListener("keydown", (ev) => { if (ev.key === "Escape") ouvrirLiens(false); });

  window.addEventListener("hashchange", () => { window.scrollTo(0, 0); if (!$("#vue-app").hidden) page(); });

  sb.auth.onAuthStateChange((ev) => { if (ev !== "TOKEN_REFRESHED") demarrer(); });
  setInterval(() => { if (!$("#vue-app").hidden) charger(); }, 5 * 60000);
})();
