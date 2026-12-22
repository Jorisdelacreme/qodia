"""Éditeur Qodia -> fichiers du site.
Usage : python3 -I scripts/publish_from_editor.py <export_dir> <site_dir> [assets_map.json]
export_dir contient members/*.json, posts/*.json, home/{content,brands}.json (export de la base de l'Éditeur).
assets_map.json : {"<id asset>": "<fichier local téléchargé>"} pour les images ajoutées dans l'Éditeur (facultatif).
Les images données en https://… sont copiées sur qodia.pro par scripts/build.mjs au moment du build.
"""
import json, os, re, shutil, sys

exp, site = sys.argv[1], sys.argv[2]
amap_path = sys.argv[3] if len(sys.argv) > 3 else ""
amap = json.load(open(amap_path, encoding="utf8")) if amap_path and os.path.exists(amap_path) else {}

KEEP = ["slug", "visible", "featured", "featuredOrder", "status", "sponsored", "name", "kind", "employer", "employerName",
        "family", "headline", "city", "bio", "skills", "tools", "sectors", "references", "referenceLogos", "referencesNote",
        "rookie", "rookieLevel", "school", "mentor", "availability", "website", "portfolio", "logo", "photo", "cover",
        "color", "projects", "team", "budget", "qodiaNote", "reviews"]


def load_dir(d):
    out = {}
    p = os.path.join(exp, d)
    if not os.path.isdir(p):
        return out
    for f in sorted(os.listdir(p)):
        if f.endswith(".json"):
            doc = json.load(open(os.path.join(p, f), encoding="utf8"))
            out[f[:-5]] = doc.get("data", doc) if isinstance(doc, dict) and "data" in doc and len(doc) <= 3 else doc
    return out


def resolve(v, dest_dir, name):
    if not isinstance(v, str) or not v.startswith("asset:"):
        return v
    aid = v[6:]
    src = amap.get(aid)
    if not src or not os.path.exists(src):
        raise SystemExit(f"Image manquante pour l'asset {aid} ({name})")
    ext = os.path.splitext(src)[1] or ".png"
    rel = f"/assets/{dest_dir}/{name}{ext}"
    dst = os.path.join(site, "static", rel.lstrip("/"))
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    shutil.copyfile(src, dst)
    return rel


def dump(obj, path, keep_comment=True):
    if keep_comment and os.path.exists(path):
        old = json.load(open(path, encoding="utf8"))
        if isinstance(old, dict) and "_comment" in old:
            obj = {"_comment": old["_comment"], **obj}
    with open(path, "w", encoding="utf8") as fh:
        json.dump(obj, fh, ensure_ascii=False, indent=2)
        fh.write("\n")


# Membres (et rookies)
members = []
for slug, d in load_dir("members").items():
    if d.get("deleted"):
        continue
    m = {"slug": slug}
    m.update({k: d[k] for k in KEEP if k in d and k != "slug" and d[k] is not None})
    m["visible"] = d.get("visible", True) is not False
    m["featured"] = bool(d.get("featured"))
    m["status"] = "membre" if d.get("status") == "membre" else "recommande"
    m["sponsored"] = bool(d.get("sponsored"))
    if not m["featured"]:
        m.pop("featuredOrder", None)
    if m.get("kind") == "agence" or not m.get("employer"):
        m.pop("employer", None)
    if m.get("kind") != "employe":
        m.pop("employerName", None)
    for f in ("logo", "photo", "cover"):
        if f in m:
            m[f] = resolve(m[f], "membres", f"{slug}-{f}")
    for i, p in enumerate(m.get("projects", [])):
        if p.get("image"):
            p["image"] = resolve(p["image"], "membres", f"{slug}-projet-{i + 1}")
    members.append(m)
members.sort(key=lambda m: (0 if m["featured"] else 1, m.get("featuredOrder", 99), m.get("name", "").lower()))
dump({"members": members}, os.path.join(site, "data/members.json"))

# Articles
blog = os.path.join(site, "src/blog")
posts = load_dir("posts")
for slug, d in posts.items():
    path = os.path.join(blog, slug + ".md")
    old_html = os.path.join(blog, slug + ".html")
    if os.path.exists(old_html):
        os.remove(old_html)
    if d.get("deleted"):
        if os.path.exists(path):
            os.remove(path)
        continue
    meta = {k: d[k] for k in ("title", "excerpt", "category", "date", "readingTime", "color") if d.get(k)}
    if d.get("draft"):
        meta["draft"] = True
    open(path, "w", encoding="utf8").write("<!--meta " + json.dumps(meta, ensure_ascii=False) + " -->\n" + d.get("body", "").rstrip() + "\n")

# Accueil
home = load_dir("home")
if "content" in home and home["content"].get("content"):
    dump(home["content"]["content"], os.path.join(site, "data/home.json"))
if "brands" in home and home["brands"].get("items") is not None:
    sp = os.path.join(site, "data/site.json")
    s = json.load(open(sp, encoding="utf8"))
    items = []
    for b in home["brands"]["items"]:
        bslug = re.sub(r"[^a-z0-9]+", "-", b["name"].lower()).strip("-")
        items.append({"name": b["name"], "logo": resolve(b["logo"], "logos/clients", bslug)})
    s["brands"] = items
    dump(s, sp, keep_comment=False)
print(f"{len(members)} fiches, {len(posts)} articles, accueil {'oui' if home else 'non'}")
