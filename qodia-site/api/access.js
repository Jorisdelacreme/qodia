// Qodia : validation et connexion de l'accès pro (agences et freelances référencés).
//   GET  ?action=approve&email&name&sig  → page de confirmation pour l'équipe Qodia (lien reçu par e-mail)
//   POST ?action=approve                 → envoie le lien personnel d'accès au demandeur
//   GET  ?action=login&email&exp&sig     → ouvre l'accès sur l'appareil (cookie d'un an) puis renvoie vers l'annuaire
//   GET  ?action=logout                  → ferme l'accès sur l'appareil
import { ACCESS_DAYS, check, isRevoked, normEmail, baseUrl, loginUrl } from "./_access.js";

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
function page(res, status, title, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  res.end(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} · Qodia</title>
<style>body{margin:0;background:#F3F2F6;font:16px/1.55 system-ui,-apple-system,Segoe UI,Arial,sans-serif;color:#1C0E3F}main{max-width:560px;margin:8vh auto;padding:32px;background:#fff;border-radius:20px}h1{color:#350085;font-size:26px;margin:0 0 12px}p{color:#5E5675}button,a.btn{display:inline-block;background:#350085;color:#fff;border:0;border-radius:12px;padding:12px 20px;font:600 16px system-ui,sans-serif;cursor:pointer;text-decoration:none}</style></head>
<body><main><h1>${esc(title)}</h1>${body}</main></body></html>`);
}
async function readForm(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") return Object.fromEntries(new URLSearchParams(req.body));
  const chunks = []; for await (const c of req) chunks.push(c);
  return Object.fromEntries(new URLSearchParams(Buffer.concat(chunks).toString("utf8")));
}
const query = (req) => Object.fromEntries(new URL(req.url, "http://x").searchParams);

async function sendAccessMail(base, email, name) {
  const exp = Date.now() + ACCESS_DAYS * 86400000;
  const link = loginUrl(base, email, exp);
  const first = String(name || "").split(" ")[0];
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.LEAD_FROM, to: [email], reply_to: (process.env.LEAD_TO || "hello@delacreme.pro").split(",")[0].trim(),
      subject: "Qodia : votre accès pro au cercle",
      text: `Bonjour ${first},\n\nVotre accès pro au cercle Qodia est ouvert. Ce lien personnel vous connecte et donne accès à tous les profils du cercle :\n${link}\n\nIl reste valable un an ; vous pouvez l'utiliser sur chacun de vos appareils. Merci de ne pas le transmettre.\n\nL'équipe Qodia, une initiative DeLaCrème`,
      html: `<p>Bonjour ${esc(first)},</p><p>Votre accès pro au cercle Qodia est ouvert. Ce lien personnel vous connecte et donne accès à tous les profils du cercle :</p><p><a href="${esc(link)}" style="display:inline-block;background:#350085;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:bold">Accéder au cercle</a></p><p style="color:#5E5675;font-size:13px">Il reste valable un an ; vous pouvez l'utiliser sur chacun de vos appareils. Merci de ne pas le transmettre.</p><p>L'équipe Qodia, une initiative DeLaCrème</p>`,
      tags: [{ name: "form", value: "acces_pro_valide" }]
    })
  });
  if (!r.ok) throw new Error(`resend_${r.status}`);
}

export default async function handler(req, res) {
  const q = query(req);
  const action = q.action;
  const cookieBase = `Path=/; Max-Age=${ACCESS_DAYS * 86400}; SameSite=Lax${/^https/.test(baseUrl(req)) ? "; Secure" : ""}`;

  if (action === "logout") {
    res.setHeader("Set-Cookie", ["qodia_pro=; Path=/; Max-Age=0", "qodia_pro_session=; Path=/; Max-Age=0; HttpOnly"]);
    return page(res, 200, "Accès fermé sur cet appareil", `<p>Vous êtes déconnecté. Votre lien personnel reste valable pour vous reconnecter.</p><p><a class="btn" href="/">Retour à l'accueil</a></p>`);
  }

  if (action === "login") {
    const email = normEmail(q.email), exp = Number(q.exp);
    if (!email || !exp || !check(q.sig, "login", email, exp)) return page(res, 400, "Lien invalide", `<p>Ce lien d'accès n'est pas valide. Vérifiez qu'il a été copié en entier, ou écrivez-nous à <a href="mailto:hello@delacreme.pro">hello@delacreme.pro</a>.</p>`);
    if (exp < Date.now()) return page(res, 410, "Lien expiré", `<p>Ce lien d'accès a expiré. <a href="/acces-pro">Demandez un nouvel accès</a> : l'équipe Qodia le valide rapidement.</p>`);
    if (isRevoked(email)) return page(res, 403, "Accès retiré", `<p>Cet accès a été retiré. Pour toute question : <a href="mailto:hello@delacreme.pro">hello@delacreme.pro</a>.</p>`);
    res.setHeader("Set-Cookie", [`qodia_pro=1; ${cookieBase}`, `qodia_pro_session=${encodeURIComponent(email)}.${exp}.${q.sig}; ${cookieBase}; HttpOnly`]);
    res.statusCode = 303; res.setHeader("Location", "/annuaire?acces=pro"); res.setHeader("Cache-Control", "no-store");
    return res.end();
  }

  if (action === "approve") {
    const email = normEmail(q.email), name = String(q.name || "").slice(0, 120);
    if (!email || !check(q.sig, "approve", email)) return page(res, 400, "Lien de validation invalide", "<p>Ce lien de validation n'est pas valide.</p>");
    if (req.method === "POST") {
      if (!process.env.RESEND_API_KEY || !process.env.LEAD_FROM) return page(res, 500, "Envoi non configuré", "<p>RESEND_API_KEY ou LEAD_FROM manquant.</p>");
      try { await sendAccessMail(baseUrl(req), email, name); }
      catch (e) { console.error(e.message); return page(res, 502, "Envoi impossible", "<p>Le service d'envoi ne répond pas. Réessayez dans quelques minutes.</p>"); }
      return page(res, 200, "Accès envoyé", `<p>${esc(name || email)} reçoit son lien personnel d'accès pro à l'adresse <strong>${esc(email)}</strong>. Il est valable un an.</p>`);
    }
    // GET : simple confirmation, pour que les antivirus de messagerie qui ouvrent les liens ne valident rien à votre place.
    return page(res, 200, "Valider cet accès pro ?", `<p>${esc(name || "Ce demandeur")} (<strong>${esc(email)}</strong>) recevra un lien personnel qui ouvre tous les profils du cercle pendant un an.</p><form method="post"><button type="submit">Valider et envoyer l'accès</button></form>`);
  }

  return page(res, 404, "Page introuvable", "<p>Ce lien n'existe pas.</p>");
}
