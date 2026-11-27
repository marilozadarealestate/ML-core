"""Convierte la exportación de propiedades de Inmovilla (CSV ; en cp1252) al modelo de ML CORE.

Uso:
    python scripts/importar_inmovilla.py <listado.csv> [--sql salida.sql]

Genera:
  * src/demo/cartera-real.json  -> propiedades para el modo demo, SIN datos personales de
    propietarios (solo «Propietario» / «Colaborador»). Se puede versionar.
  * --sql salida.sql            -> INSERT para Supabase con los propietarios completos (nombre,
    teléfono, email). Contiene datos personales: NO versionar, guardar fuera del repositorio.

Las fotos no vienen en la exportación: las propiedades quedan sin imágenes («Fotografía
pendiente») y, si la ficha trae el enlace a la carpeta de Drive, se guarda en details.photosFolder.
"""
import csv, json, re, sys, uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

def load(path):
    rows = list(csv.reader(open(path, encoding="cp1252", newline=""), delimiter=";"))
    head, data = rows[0], rows[1:]
    out = []
    for r in data:
        rec = {}
        for i, k in enumerate(head):
            v = r[i].strip() if i < len(r) else ""
            # Columnas repetidas (Apellidos, Ascensor, Garaje…): la primera con valor gana.
            if k not in rec or (not rec[k] and v):
                rec[k] = v
            rec[f"#{i}"] = v
        out.append(rec)
    return out

def num(v):
    if v in ("", None):
        return None
    try:
        return float(str(v).replace(",", "."))
    except ValueError:
        return None

def intval(v):
    n = num(v)
    return int(n) if n is not None else None

def flag(r, *keys):
    return any(r.get(k, "") not in ("", "0", "0.00") for k in keys)

def date(v):
    if not v or v.startswith("0000"):
        return None
    return v.replace(" ", "T") + ("" if "T" in v else "") + ("+01:00" if len(v) > 10 else "")

SMALL = {"en", "de", "del", "la", "el", "los", "las", "y", "a", "al", "con", "por", "para"}
PLACES = {
    "cabañal", "cabanyal", "valencia", "valència", "jávea", "javea", "xàbia", "denia", "dénia", "malvarrosa",
    "ayora", "canet", "berenguer", "patraix", "bétera", "betera", "morvedre", "algiros", "algirós", "benicalap",
    "jesus", "jesús", "mestalla", "sueca", "burjassot", "patacona", "sant", "francesc", "ciutat", "vella",
    "creu", "grau", "nou", "torres", "serranos", "alcoceber", "angel", "guimera", "guimerà", "pererra",
    "perellonet", "beteró", "corts", "llum", "lelia", "l'eliana", "pobla", "vallbona", "almarda", "arenal", "carme",
}

def nice_title(t):
    t = re.sub(r"(^|\s)\?(?=\s|$)", r"\1", t).strip(" ?·-")
    if not t:
        return ""
    if sum(c.isupper() for c in t) < sum(c.islower() for c in t):  # ya viene en minúsculas normales
        return t[0].upper() + t[1:]
    words = t.lower().split()
    res = []
    for i, w in enumerate(words):
        if i == 0 or (w not in SMALL and w.strip(".,") in PLACES):
            w = w[0].upper() + w[1:]
            w = re.sub(r"(['-])(\w)", lambda m: m.group(1) + m.group(2).upper(), w) if w.startswith("l'") is False else w
        res.append(w)
    return " ".join(res)

def nice_text(t):
    """La exportación cambia los saltos de línea por puntos: «hogar!.Este» / «casa..Ubicado»."""
    if not t:
        return ""
    t = t.replace("\xa0", " ")
    t = re.sub(r"(^|\s)\?(?=\s|$)", r"\1", t)  # emojis perdidos en la exportación
    t = re.sub(r"(^|[\s.:])\?+(?=\s)", r"\1•", t)  # viñetas con emoji
    t = re.sub(r"\s*\.\.+\s*", ".\n", t)
    t = re.sub(r"\s+\.(?=[¡¿A-ZÁÉÍÓÚÑ•])", ".\n", t)
    t = re.sub(r"(?<=[a-záéíóúñ0-9][!?)a-záéíóúñ0-9])\.(?=[¡¿A-ZÁÉÍÓÚÑ•])", ".\n", t)
    t = re.sub(r":\.\s*(?=•)", ":\n", t)
    t = re.sub(r"\.\s*•", ".\n•", t)
    t = re.sub(r"([!?])\.(?=\s|$)", r"\1", t)
    t = re.sub(r"[ \t]+", " ", t)
    return "\n".join(line.strip() for line in t.split("\n")).strip().lstrip(". \n")

def title_case_words(t):
    def cap(w):
        w = w.lower()
        if w in SMALL:
            return w
        w = w[:1].upper() + w[1:]
        return re.sub(r"^([LD]')(\w)", lambda m: m.group(1) + m.group(2).upper(), w)
    return " ".join(cap(w) for w in t.split())

PROVINCES = {"VALENCIA": "Valencia", "ALICANTE": "Alicante", "CASTELLON": "Castellón"}
OPERATION = {"Alquilar": "Alquiler", "Vender": "Venta", "Alquiler de Temporada": "Alquiler temporal"}

FEATURES = [
    ("Ascensor", "Ascensor"), ("Amueblado", "Amueblado"), ("Aire acondicionado central", "Aire acondicionado"),
    ("Aire acondicionado por splits", "Aire acondicionado"), ("Bomba frío y calor", "Bomba de frío y calor"),
    ("Calefacción", "Calefacción"), ("Calefacción central", "Calefacción central"), ("Terraza", "Terraza"),
    ("Balcón", "Balcón"), ("Galería", "Galería"), ("Patio", "Patio"), ("Jardín", "Jardín"),
    ("Piscina comunitaria", "Piscina comunitaria"), ("Piscina propia", "Piscina propia"), ("Trastero", "Trastero"),
    ("Armario Empotrado", "Armarios empotrados"), ("Baño en Suite", "Baño en suite"), ("Barbacoa", "Barbacoa"),
    ("Solarium", "Solárium"), ("Lavandería", "Lavadero"), ("Buhardilla", "Buhardilla"), ("Caja fuerte", "Caja fuerte"),
    ("Urbanización", "Urbanización"), ("Vigilancia 24h", "Vigilancia 24 h"), ("Zonas infantiles", "Zona infantil"),
    ("Luminoso", "Luminoso"), ("Céntrico", "Céntrico"), ("Costa", "Cerca de la playa"), ("Metro", "Metro cerca"),
    ("Tranvía", "Tranvía cerca"), ("Tren", "Tren cerca"), ("Autobuses", "Autobús cerca"),
    ("Cerca de Universidad", "Cerca de la universidad"), ("Golf", "Golf cerca"),
]

def owner_of(r):
    name = " ".join(x for x in (r.get("Nombre Cliente", ""), r.get("#78", "")) if x).strip()
    phone = r.get("Telf. Movil Cliente") or r.get("Teléfono Cliente") or r.get("Telf. Trab. Cliente") or ""
    if re.fullmatch(r"\+34 ?5555", phone or ""):
        phone = ""
    kind = "Colaborador" if name.upper() == "COLABORADOR" else "Pendiente" if "falta propietario" in name.lower() else "Propietario"
    return kind, name, phone, r.get("Email Cliente", "")

def convert(r):
    ref = r["Referencia"]
    raw_op = r["tipo operacion"]
    # Operaciones mixtas de Inmovilla («Vender o Alquilar», «Traspasar y Alquilar»…): la venta manda;
    # el texto original queda en details.originalOperation.
    op = OPERATION.get(raw_op) or ("Venta" if "Vend" in raw_op else "Alquiler" if "Alquil" in raw_op else "")
    raw_title = r.get("Titulo Castellano", "")
    if op == "Alquiler" and "TEMPORADA" in raw_title.upper():
        op = "Alquiler temporal"
    price = num(r["Precio Inmobiliaria"]) if op == "Venta" else num(r["Precio Alquiler"])
    closed = date(r["Fecha Cierre Operación"])
    status = ("Vendida" if op == "Venta" else "Alquilada") if closed else "Disponible"
    typology = r["Tipo"]
    zone = r["Zona"] or r["Ciudad"]
    nice_zone = title_case_words(zone) if zone.isupper() else zone
    title = nice_title(raw_title) or f"{typology} en {nice_zone}"
    street = title_case_words(r["Calle Prop"])
    via = r["Tipo Via"]
    address = " ".join(x for x in (via if via and not street.lower().startswith(via.lower()) else "", street) if x)
    address = address[:1].upper() + address[1:]
    number = r["Calle Prop Num"]
    if number and number != "0" and not re.search(rf"\b{re.escape(number)}$", address):
        address += f", {r['Calle Prop Num']}"
    general = r.get("Descrip. General", "")
    drive = re.search(r"https://drive\.google\.com/\S+?(?=\.\.|\s|$)", general)
    internal = nice_text(re.sub(r"(?i)link d\w+\s*\.?\s*https://drive\.google\.com/\S+?(?=\.\.|\s|$)", "", general))
    # «COMENTARIOS CAMPOS FICHA» repite casillas ya importadas («Muebles: true»): se quitan.
    obs = r.get("Observación Prop", "").replace("COMENTARIOS CAMPOS FICHA PROPIEDAD:", "").replace(". URL:", "")
    obs = re.sub(r"\.?[A-Za-zÁ-úñ ]+: true", "", obs)
    obs = re.sub(r"\.?--Campo agregado ([^.]+)", r". Campo añadido en Inmovilla: \1", obs)
    obs = nice_text(obs.replace("I.B.I.", "IBI").strip(" .-"))
    lat, lng = num(r["Latitud"]), num(r["#199"])
    floor = r["Calle prop Planta"]
    garage = r["Garaje"]
    details = {
        "province": PROVINCES.get(r["Provincia"], r["Provincia"].title()),
        "postalCode": r["CP"],
        "floor": "Bajo" if floor == "0" and typology in ("Planta baja",) else (f"{floor}ª" if floor and floor != "0" else None),
        "door": r.get("Puerta") or None,
        "lift": flag(r, "Ascensor"),
        "constructionYear": intval(r["Antiguedad"]) or None,
        "usefulArea": num(r["Mt Utiles"]) or None,
        "plotArea": num(r["Mt Parcela"]) or None,
        "toilets": intval(r["Aseos"]) or None,
        "kitchen": ", ".join(x for x in (r.get("Cocina"), r.get("Tipo cocina")) if x) or None,
        "furnished": flag(r, "Amueblado", "Muebles"),
        "airConditioning": flag(r, "Aire acondicionado central", "Aire acondicionado por splits", "Bomba frío y calor"),
        "heating": r.get("Tipo calefaccion") or ("Sí" if flag(r, "Calefacción", "Calefacción central") else None),
        "orientation": r.get("Orientación") or None,
        "views": r.get("Vistas") or None,
        "exterior": "Exterior" if flag(r, "Todo exterior") else None,
        "terrace": flag(r, "Terraza"),
        "gallery": flag(r, "Galería"),
        "garage": garage == "Garaje Incluido" or r.get("Parking") == "Parking incluido",
        "storage": flag(r, "Trastero"),
        "pool": flag(r, "Piscina comunitaria", "Piscina propia"),
        "garden": flag(r, "Jardín"),
        "condition": None if r["Estado Propiedad"] in ("", "Ninguno") else r["Estado Propiedad"],
        "energyCertificate": "En trámite" if r["Certificado Energetico"] == "Pendiente" else r["Certificado Energetico"] or None,
        "cadastralReference": r.get("Referencia catastral") or None,
        "rentalDuration": "Temporada" if op == "Alquiler temporal" else None,
        "fees": num(r["Comisión"]) or None,
        "photosFolder": drive.group(0).rstrip(".") if drive else None,
        "photosExpected": intval(r["Nº fotos"]) or None,
        "inmovillaCode": r["Codigo"],
        "originalOperation": r["tipo operacion"],
    }
    if garage == "Garaje opcional":
        details["conditions"] = "Garaje opcional"
    if r.get("Regimen") == "VPO" or r.get("Régimen") == "VPO":
        details["conditions"] = ((details.get("conditions") or "") + " · VPO").strip(" ·")
    details = {k: v for k, v in details.items() if v not in (None, "", False) or k in ("lift",)}
    feats = []
    for key, label in FEATURES:
        if flag(r, key) and label not in feats:
            feats.append(label)
    if details.get("garage"):
        feats.append("Garaje")
    notes_parts = []
    if r.get("Aviso Importante"):
        notes_parts.append("⚠ " + r["Aviso Importante"])
    if internal:
        notes_parts.append(internal)
    if obs:
        notes_parts.append(obs)
    captador = r.get("Nombre Captador", "").capitalize()
    gestor = r.get("Gestionado por", "").capitalize()
    if captador:
        details["capturedBy"] = captador
    if gestor:
        details["managedBy"] = gestor
    created = date(r["Fecha Alta Propiedad"]) or "2025-01-01T00:00:00+01:00"
    updated = date(r["Fecha Act Propiedad"]) or created
    on_web = r["En Internet"] not in ("", "0") and status == "Disponible"
    history = [{"id": f"h-imp-{ref}", "at": updated, "by": "Importación", "action": "Importada de Inmovilla",
                "detail": f"Código {r['Codigo']} · alta original {created[:10]}"}]
    if closed:
        history.insert(0, {"id": f"h-cierre-{ref}", "at": closed, "by": r.get("Cerrado por", "").strip(" .") or "Inmovilla",
                           "action": "Operación cerrada", "detail": f"Cierre registrado en Inmovilla el {closed[:10]}"})
    prop = {
        "id": f"p-{ref}",
        "reference": f"ML-{ref}",
        "title": title,
        "description": nice_text(r.get("Descripcion Castellano", "")),
        "address": address,
        "zone": zone,
        "municipality": r["Ciudad"],
        "typology": typology,
        "operation": op,
        "status": status,
        "price": price or None,
        "priceStatus": "Vigente" if price else "Pendiente",
        "bedrooms": intval(r["Habitaciones Total"]),
        "bathrooms": intval(r["Baños"]),
        "area": num(r["Mt Construidos"]) or None,
        "availability": "",
        "availabilityStatus": "No disponible" if closed else "Pendiente de confirmar",
        "availabilityPolicyDays": 15,
        "approvedForMarketing": on_web,
        "isOwnConfirmed": True,
        "details": details,
        "fieldStatus": {},
        "features": feats,
        "rentalMode": "Completo",
        "units": [],
        "documents": [],
        "publishOnWeb": on_web,
        "publishAddress": False,
        "collaboratorIds": [],
        "notes": "\n\n".join(notes_parts),
        "media": [],
        "history": history,
        "source": "import",
        "portfolio": "inmovilla",
        "externalUrl": r.get("URL Anuncio") or None,
        "mapPoint": {"lat": lat, "lng": lng} if lat and lng else None,
        "archivedAt": None,
        "createdAt": created,
        "updatedAt": updated,
    }
    kind, name, phone, email = owner_of(r)
    return prop, (kind, name, phone, email)

def anon_owner(ref, kind):
    label = {"Colaborador": "Colaborador (agencia)", "Pendiente": "Propietario pendiente de identificar"}.get(kind, "Propietario")
    return [{"id": f"o-{ref}", "name": label, "notes": "Datos de contacto en la base real (no se incluyen en la demo)."}]

def sql_lit(v):
    if v is None:
        return "null"
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, (int, float)):
        return repr(v)
    return "'" + str(v).replace("'", "''") + "'"

def to_sql(items):
    cols = ["reference", "slug", "title", "description", "address", "zone", "municipality", "province", "postal_code",
            "typology", "operation", "status", "price", "price_status", "bedrooms", "bathrooms", "area", "availability",
            "availability_status", "availability_policy_days", "approved_for_marketing", "publish_on_web", "publish_address",
            "details", "field_status", "features", "portfolio", "source", "notes", "rental_mode", "owners", "media",
            "documents", "history", "map_point", "is_own_confirmed", "external_url", "created_at", "updated_at"]
    lines = ["-- Cartera importada de Inmovilla. Contiene datos personales: no versionar.",
             "insert into properties (" + ", ".join(cols) + ") values"]
    vals = []
    for p, (kind, name, phone, email) in items:
        owners = [] if kind == "Pendiente" else [{"id": str(uuid.uuid4()), "name": name or kind, "phone": phone or None,
                                                   "email": email or None, "notes": "Colaborador" if kind == "Colaborador" else None}]
        owners = [{k: v for k, v in o.items() if v} for o in owners]
        slug = re.sub(r"[^a-z0-9]+", "-", (p["title"] + " " + p["reference"]).lower()
                      .translate(str.maketrans("áéíóúàèìòùñç", "aeiouaeiounc"))).strip("-")
        row = [p["reference"], slug, p["title"], p["description"], p["address"], p["zone"], p["municipality"],
               p["details"].get("province"), p["details"].get("postalCode"), p["typology"], p["operation"] or None,
               p["status"], p["price"], p["priceStatus"], p["bedrooms"], p["bathrooms"], p["area"], p["availability"],
               p["availabilityStatus"], p["availabilityPolicyDays"], p["approvedForMarketing"], p["publishOnWeb"],
               p["publishAddress"]]
        sql = [sql_lit(v) for v in row]
        sql += [sql_lit(json.dumps(p["details"], ensure_ascii=False)) + "::jsonb", "'{}'::jsonb",
                sql_lit("{" + ",".join('"' + f.replace('"', '\\"') + '"' for f in p["features"]) + "}") + "::text[]",
                sql_lit(p["portfolio"]), sql_lit(p["source"]), sql_lit(p["notes"]), sql_lit(p["rentalMode"]),
                sql_lit(json.dumps(owners, ensure_ascii=False)) + "::jsonb", "'[]'::jsonb", "'[]'::jsonb",
                sql_lit(json.dumps(p["history"], ensure_ascii=False)) + "::jsonb",
                (sql_lit(json.dumps(p["mapPoint"])) + "::jsonb") if p["mapPoint"] else "null",
                "true", sql_lit(p["externalUrl"]), sql_lit(p["createdAt"]), sql_lit(p["updatedAt"])]
        vals.append("(" + ", ".join(sql) + ")")
    lines.append(",\n".join(vals))
    lines.append("on conflict (reference) do nothing;")
    return "\n".join(lines) + "\n"

def owners_of(kind, name, phone, email):
    owners = [] if kind == "Pendiente" else [{"id": str(uuid.uuid4()), "name": name or kind, "phone": phone or None,
                                               "email": email or None, "notes": "Colaborador" if kind == "Colaborador" else None}]
    return [{k: v for k, v in o.items() if v} for o in owners]

def to_rows(items):
    """Filas de la tabla properties (snake_case) para cargarlas por la API. Sin publicar en la web."""
    out = []
    for p, (kind, name, phone, email) in items:
        slug = re.sub(r"[^a-z0-9]+", "-", (p["title"] + " " + p["reference"]).lower()
                      .translate(str.maketrans("áéíóúàèìòùñç", "aeiouaeiounc"))).strip("-")
        out.append({
            "reference": p["reference"], "slug": slug, "title": p["title"], "description": p["description"],
            "address": p["address"], "zone": p["zone"], "municipality": p["municipality"],
            "province": p["details"].get("province"), "postal_code": p["details"].get("postalCode"),
            "typology": p["typology"] or None, "operation": p["operation"] or None, "status": p["status"],
            "price": p["price"], "price_status": p["priceStatus"], "bedrooms": p["bedrooms"], "bathrooms": p["bathrooms"],
            "area": p["area"], "availability": p["availability"], "availability_status": p["availabilityStatus"],
            "availability_policy_days": p["availabilityPolicyDays"], "approved_for_marketing": p["approvedForMarketing"],
            # Listas para publicar, pero sin publicar: se activan desde el CRM («Activar en la web»).
            "publish_on_web": False, "publish_address": False,
            "details": p["details"], "field_status": {}, "features": p["features"], "portfolio": p["portfolio"],
            "source": p["source"], "notes": p["notes"], "rental_mode": p["rentalMode"], "owners": owners_of(kind, name, phone, email),
            "documents": [], "history": p["history"], "map_point": p["mapPoint"], "is_own_confirmed": True,
            "external_url": p["externalUrl"], "created_at": p["createdAt"], "updated_at": p["updatedAt"],
        })
    return out

def main():
    args = sys.argv[1:]
    if not args:
        sys.exit(__doc__)
    items = [convert(r) for r in load(args[0])]
    if "--json" in args:
        dest = Path(args[args.index("--json") + 1])
        dest.write_text(json.dumps(to_rows(items), ensure_ascii=False), encoding="utf8")
        print(f"{len(items)} filas con propietarios -> {dest}")
        return
    demo = []
    for p, (kind, *_rest) in items:
        d = dict(p)
        d["owners"] = anon_owner(p["reference"][3:], kind)
        demo.append(d)
    out = ROOT / "src" / "demo" / "cartera-real.json"
    out.write_text(json.dumps(demo, ensure_ascii=False, indent=1) + "\n", encoding="utf8")
    print(f"{len(demo)} propiedades -> {out.relative_to(ROOT)}")
    if "--sql" in args:
        dest = Path(args[args.index("--sql") + 1])
        dest.write_text(to_sql(items), encoding="utf8")
        print(f"SQL con propietarios -> {dest}")

if __name__ == "__main__":
    main()
