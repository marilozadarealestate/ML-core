"""Sube a Supabase las fotos descargadas y las fichas de la cartera de Inmovilla.

Uso:
    IMPORT_TOKEN=... python scripts/subir_cartera_inmovilla.py <carpeta_fotos> <cartera.json> [--solo-fotos | --solo-fichas]

- Fotos: <carpeta_fotos>/<ref>/NN.webp -> bucket «media», ruta inmovilla/<ref>/NN.webp (reanudable).
- Fichas: cartera.json (salida de importar_inmovilla.py --json). Las nuevas se crean sin publicar en
  la web; las que ya existen solo reciben sus fotos. La primera foto queda como portada.
Usa la función temporal «import-tmp» (clave en IMPORT_TOKEN; nunca se guarda en el repositorio).
"""
import json, os, re, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor

BASE = "https://sskkhexbmlwvmgeqjzhm.supabase.co"
FN = f"{BASE}/functions/v1/import-tmp"
PUBLIC = f"{BASE}/storage/v1/object/public/media"
TOKEN = os.environ["IMPORT_TOKEN"]
fotos_dir, cartera = sys.argv[1], sys.argv[2]
args = sys.argv[3:]
done_log = os.path.join(fotos_dir, "subidas.txt")

def post(url, data, ctype):
    req = urllib.request.Request(url, data=data, method="POST", headers={"x-import-token": TOKEN, "Content-Type": ctype})
    return json.loads(urllib.request.urlopen(req, timeout=120).read())

def folder(ref):
    return re.sub(r"[^\w.-]", "_", ref)

if "--solo-fichas" not in args:
    done = set(open(done_log, encoding="utf8").read().split()) if os.path.exists(done_log) else set()
    files = [f"{d}/{f}" for d in sorted(os.listdir(fotos_dir)) if os.path.isdir(os.path.join(fotos_dir, d))
             for f in sorted(os.listdir(os.path.join(fotos_dir, d))) if f.endswith(".webp")]
    todo = [f for f in files if f not in done]
    print(len(files), "fotos;", len(todo), "por subir", flush=True)

    def up(rel):
        for intento in range(4):
            try:
                with open(os.path.join(fotos_dir, rel), "rb") as fh:
                    post(f"{FN}/upload?path=inmovilla/{rel}", fh.read(), "image/webp")
                return rel
            except Exception as e:  # noqa: BLE001
                err = e
                time.sleep(2 * (intento + 1))
        print("FALLO", rel, err, flush=True)
        return None

    with ThreadPoolExecutor(max_workers=12) as ex, open(done_log, "a", encoding="utf8") as log:
        for i, r in enumerate(ex.map(up, todo), 1):
            if r:
                log.write(r + "\n")
            if i % 500 == 0:
                log.flush()
                print("subidas", i, flush=True)

if "--solo-fotos" not in args:
    rows = json.load(open(cartera, encoding="utf8"))
    for r in rows:
        ref = r["reference"][3:] if r["reference"].startswith("ML-") else r["reference"]
        d = os.path.join(fotos_dir, folder(ref))
        names = sorted(f for f in os.listdir(d) if f.endswith(".webp")) if os.path.isdir(d) else []
        r["media"] = [{"id": f"inm-{folder(ref)}-{n[:-5]}", "url": f"{PUBLIC}/inmovilla/{folder(ref)}/{n}", "type": "image/webp",
                       "name": f"{ref}-{n}", **({"cover": True} if i == 0 else {})} for i, n in enumerate(names)]
        r.setdefault("details", {})["photosExpected"] = len(names)
    tot = {"inserted": 0, "updated": 0}
    for i in range(0, len(rows), 40):
        res = post(f"{FN}/rows", json.dumps({"rows": rows[i:i + 40]}, ensure_ascii=False).encode("utf8"), "application/json")
        if "error" in res:
            sys.exit(f"Error en el lote {i}: {res['error']}")
        tot["inserted"] += res["inserted"]
        tot["updated"] += res["updated"]
    print("FICHAS", tot, "· con fotos:", sum(1 for r in rows if r["media"]), flush=True)
