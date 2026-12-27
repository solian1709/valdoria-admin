// Valdoria Admin — connexion et navigation (tableau de bord privé des fondateurs).
// Données dans Supabase : seuls les comptes de la table « fondateurs » peuvent les lire (RLS).
const SUPABASE_URL = "https://shukwxhrzvhbzazysfxh.supabase.co";
const SUPABASE_ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNodWt3eGhyenZoYnphenlzZnhoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc4NzYyMjEsImV4cCI6MjExMzQ1MjIyMX0.8lPI3TPN2xr26HshUoMwNHoyI_55JqEVolZ1d69HrWk";

(() => {
  const { $ } = VA;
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
  document.querySelectorAll(".sortir").forEach((b) => b.addEventListener("click", async () => { await sb.auth.signOut(); location.reload(); }));

  // ---------- pages ----------
  const nomPage = () => (location.hash === "#boutique" ? "boutique" : "votes");
  function page() {
    const nom = nomPage();
    document.querySelectorAll(".cote a[data-page]").forEach((a) => {
      a.classList.toggle("actif", a.dataset.page === nom);
      if (a.dataset.page === nom) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    $("#page-votes").hidden = nom !== "votes";
    $("#page-boutique").hidden = nom !== "boutique";
    (nom === "votes" ? window.pageVotes : window.pageBoutique)(sb);
  }
  window.addEventListener("hashchange", () => { window.scrollTo(0, 0); if (!$("#vue-app").hidden) page(); });
  setInterval(() => { if (!$("#vue-app").hidden && !document.hidden) page(); }, 5 * 60000);

  // menu « Liens » de la barre du bas (téléphone et tablette)
  const boutonLiens = $("#bouton-liens"), liens = $("#liens");
  const ouvrirLiens = (oui) => { liens.classList.toggle("ouvert", oui); boutonLiens.setAttribute("aria-expanded", oui); };
  boutonLiens.addEventListener("click", () => ouvrirLiens(!liens.classList.contains("ouvert")));
  document.addEventListener("click", (e) => { if (!boutonLiens.contains(e.target) && !e.target.closest(".liens small")) ouvrirLiens(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") ouvrirLiens(false); });

  // ---------- session ----------
  let ouvert = null;
  async function demarrer() {
    const { data } = await sb.auth.getSession();
    const session = data.session;
    if (!session) { ouvert = null; vue("connexion"); return; }
    if (ouvert === session.user.id) return;   // le même compte : ne pas tout recharger au retour sur l'onglet
    const f = await sb.rpc("est_fondateur");
    if (f.error) { vue("connexion"); erreur.textContent = "Vérification du compte impossible. Recharge la page."; return; }
    if (f.data !== true) {
      await sb.auth.signOut();
      vue("connexion");
      erreur.textContent = "Ce compte n'a pas accès à l'administration.";
      return;
    }
    ouvert = session.user.id;
    $("#email").textContent = session.user.email;
    vue("app");
    page();
  }
  sb.auth.onAuthStateChange((ev) => { if (ev !== "TOKEN_REFRESHED") setTimeout(demarrer, 0); });
})();
