// Qodia : pages réservées à l'accès pro (agences et freelances du cercle validés par Qodia).
//   GET /agences/disponibilites  (réécrit vers /api/fiche?page=disponibilites)
//   Sans accès valide : renvoi vers la demande d'accès pro.
import { baseUrl, privDir, sessionEmail } from "./_access.js";

const PAGES = { disponibilites: "agences/disponibilites" };

export default async function handler(req, res) {
  const q = new URL(req.url, "http://localhost").searchParams;
  const base = baseUrl(req);
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  if (q.get("check") === "1") {
    let ok = false;
    try { ok = (await fetch(`${base}/${privDir()}/ok.txt`)).ok; } catch {}
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    return res.end(JSON.stringify({ ok }));
  }
  const name = String((req.query && req.query.page) || q.get("page") || "");
  const target = Object.prototype.hasOwnProperty.call(PAGES, name) ? PAGES[name] : "";
  if (!target) { res.statusCode = 404; return res.end("Introuvable"); }
  if (!sessionEmail(req.headers.cookie)) {
    res.setHeader("Set-Cookie", "qodia_pro=; Path=/; Max-Age=0");
    res.statusCode = 303; res.setHeader("Location", `/acces-pro?requis=${name}`); return res.end();
  }
  let r;
  try { r = await fetch(`${base}/${privDir()}/${target}`); } catch { r = null; }
  if (!r || !r.ok) { res.statusCode = 503; res.setHeader("Content-Type", "text/plain; charset=utf-8"); return res.end("Page momentanément indisponible. Réessayez dans quelques minutes."); }
  res.statusCode = 200;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  return res.end(await r.text());
}
