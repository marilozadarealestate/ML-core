"""Descarga las fotos de Inmovilla (enlaces del listado.xml) y las guarda optimizadas en WebP.

Uso:
    python scripts/descargar_fotos_inmovilla.py <listado.xml> <listado.csv> <carpeta_salida>

Guarda <carpeta_salida>/<referencia>/NN.webp (máx. 1280 px, calidad 72) en el orden de Inmovilla.
Se puede relanzar: salta lo ya descargado. Los fallos quedan en <carpeta_salida>/fallos.txt.
"""
import csv, io, os, re, sys, time, urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageOps

xml_path, csv_path, out = sys.argv[1:4]
os.makedirs(out, exist_ok=True)
rows = list(csv.reader(open(csv_path, encoding="cp1252", newline=""), delimiter=";"))
h = rows[0]
ix = {k: i for i, k in enumerate(h)}
ref_of = {r[ix["Codigo"]]: r[ix["Referencia"]].strip() for r in rows[1:]}

jobs = []
for p in ET.parse(xml_path).getroot().findall("propiedad"):
    pid = p.findtext("datos/id")
    ref = re.sub(r"[^\w.-]", "_", ref_of.get(pid, pid))
    urls = re.findall(r"https://fotos15\.apinmo\.com/[^<\s]+\.jpg", ET.tostring(p, encoding="unicode"))
    for n, u in enumerate(urls, 1):
        jobs.append((u, os.path.join(out, ref, f"{n:02d}.webp")))
print(len(jobs), "fotos", flush=True)

def work(job):
    url, dest = job
    if os.path.exists(dest):
        return "skip"
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    for intento in range(4):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            data = urllib.request.urlopen(req, timeout=40).read()
            im = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("RGB")
            im.thumbnail((1280, 1280))
            tmp = dest + ".tmp"
            im.save(tmp, "WEBP", quality=72, method=4)
            os.replace(tmp, dest)
            return "ok"
        except Exception as e:  # noqa: BLE001
            err = str(e)
            time.sleep(2 * (intento + 1))
    with open(os.path.join(out, "fallos.txt"), "a", encoding="utf8") as f:
        f.write(f"{url}\t{dest}\t{err}\n")
    return "fail"

done = {"ok": 0, "skip": 0, "fail": 0}
with ThreadPoolExecutor(max_workers=16) as ex:
    for i, r in enumerate(ex.map(work, jobs), 1):
        done[r] += 1
        if i % 500 == 0:
            print(i, done, flush=True)
print("FIN", done, flush=True)
