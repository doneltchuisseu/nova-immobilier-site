/* Version vitrine (sans serveur) : remplace les appels à l'API. */
(function () {
  "use strict";
  const WA = "https://wa.me/237681656221";
  function waOpen(text) { window.open(WA + "?text=" + encodeURIComponent(text), "_blank", "noopener"); }
  function find(id) { return window.NOVA_CATALOGUE.items.find((t) => t.id === Number(id)); }
  window.NovaStatic = async function (url, options) {
    const method = (options && options.method) || "GET";
    const body = options && options.body ? (typeof options.body === "string" ? JSON.parse(options.body) : options.body) : {};
    if (method === "GET" && url === "/api/config") return window.NOVA_CONFIG;
    if (method === "GET" && url === "/api/terrains") return window.NOVA_CATALOGUE;
    const m = url.match(/^\/api\/terrains\/(\d+)$/);
    if (method === "GET" && m) { const t = find(m[1]); if (!t) throw Object.assign(new Error("Terrain introuvable."), { status: 404 }); return t; }
    if (method === "POST" && url === "/api/interets") {
      const t = find(body.terrain_id);
      waOpen("Bonjour Nova Immobilier, je suis intéressé(e) par le terrain " + (t ? t.titre + ", " + t.quartier : "") + ". Nom : " + (body.nom || "") + ". Tél : " + (body.telephone || "") + (body.message ? ". " + body.message : "") + ".");
      return { ok: true, message: "Votre demande est prête dans WhatsApp : envoyez le message pour que notre équipe vous recontacte." };
    }
    if (method === "POST" && url === "/api/visites") {
      const t = find(body.terrain_id);
      waOpen("Bonjour Nova Immobilier, je souhaite visiter le terrain " + (t ? t.titre + ", " + t.quartier : "") + ". Nom : " + (body.nom || "") + ". Tél : " + (body.telephone || "") + (body.date_souhaitee ? ". Date souhaitée : " + body.date_souhaitee : "") + (body.message ? ". " + body.message : "") + ".");
      return { ok: true, message: "Votre demande de visite est prête dans WhatsApp : envoyez le message pour que nous organisions la visite." };
    }
    if (method === "POST" && url === "/api/contact") {
      waOpen("Bonjour Nova Immobilier. Nom : " + (body.nom || "") + (body.telephone ? ". Tél : " + body.telephone : "") + (body.email ? ". Email : " + body.email : "") + (body.sujet ? ". Sujet : " + body.sujet : "") + ". " + (body.message || ""));
      return { ok: true, message: "Votre message est prêt dans WhatsApp : envoyez-le pour que notre équipe vous réponde." };
    }
    throw Object.assign(new Error("Ressource introuvable."), { status: 404 });
  };
})();
