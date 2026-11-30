// Qodia : accès pro des agences et freelances référencés.
// Sans base de données : chaque lien est signé (HMAC SHA-256) avec ACCESS_SECRET,
// ou à défaut avec une clé dérivée de RESEND_API_KEY (secret déjà présent côté serveur).
// ACCESS_REVOKED : adresses séparées par des virgules dont les liens ne fonctionnent plus.
import crypto from "node:crypto";

export const ACCESS_DAYS = 365;
const secret = () => {
  if (process.env.ACCESS_SECRET) return process.env.ACCESS_SECRET;
  if (!process.env.RESEND_API_KEY) return "";
  return crypto.createHmac("sha256", process.env.RESEND_API_KEY).update("qodia-access-v1").digest("hex");
};
export function sign(...parts) {
  const k = secret();
  if (!k) throw new Error("clé de signature absente");
  return crypto.createHmac("sha256", k).update(parts.map(String).join("|")).digest("base64url");
}
export function check(sig, ...parts) {
  try {
    const a = Buffer.from(String(sig || "")), b = Buffer.from(sign(...parts));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch { return false; }
}
export const isRevoked = (email) => (process.env.ACCESS_REVOKED || "").toLowerCase().split(",").map((s) => s.trim()).filter(Boolean).includes(String(email).toLowerCase());
export const normEmail = (e) => String(e || "").trim().toLowerCase();
export function baseUrl(req) {
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "qodia.pro").split(",")[0].trim();
  const proto = /^(localhost|127\.)/.test(host) ? "http" : "https";
  return `${proto}://${host}`;
}
export function approveUrl(base, email, name) {
  return `${base}/api/access?action=approve&email=${encodeURIComponent(normEmail(email))}&name=${encodeURIComponent(name || "")}&sig=${sign("approve", normEmail(email))}`;
}
export function loginUrl(base, email, exp) {
  return `${base}/api/access?action=login&email=${encodeURIComponent(normEmail(email))}&exp=${exp}&sig=${sign("login", normEmail(email), exp)}`;
}

// Dossier des fiches réservées (salariés d'agence) : chemin dérivé de la clé, jamais publié.
export function privDir() {
  const k = secret() || "qodia-dev";
  return "_p/" + crypto.createHmac("sha256", k).update("private-pages-v1").digest("hex").slice(0, 32);
}
// Cookie de session de l'accès pro : « email.exp.signature ». Renvoie l'e-mail si l'accès est valide.
export function sessionEmail(cookieHeader) {
  const raw = String(cookieHeader || "").split(/;\s*/).find((c) => c.startsWith("qodia_pro_session="));
  if (!raw) return "";
  let v = "";
  try { v = decodeURIComponent(raw.slice("qodia_pro_session=".length)); } catch { return ""; }
  const i = v.lastIndexOf("."), j = v.lastIndexOf(".", i - 1);
  if (i < 0 || j < 0) return "";
  const email = normEmail(v.slice(0, j)), exp = Number(v.slice(j + 1, i)), sig = v.slice(i + 1);
  if (!email || !exp || exp < Date.now() || isRevoked(email) || !check(sig, "login", email, exp)) return "";
  return email;
}
