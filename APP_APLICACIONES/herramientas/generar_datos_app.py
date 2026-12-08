# Lee los 3 Excel (hojas ROTACIONES, OT_CAMPAÑA, INSUMOS_OT) y arma datos_app.json para importar en la app del celular.
# Solo lee: no modifica ningún Excel.
import json, os, sys, datetime as dt
from openpyxl import load_workbook

AQUI = os.path.dirname(os.path.abspath(__file__))
cfg = json.load(open(os.environ.get("APLIC_CONFIG") or os.path.join(AQUI, "config.json"), encoding="utf-8"))
silencioso = "-s" in sys.argv

def fecha(v):
    if isinstance(v, (dt.datetime, dt.date)): return v.strftime("%Y-%m-%d")
    if v in (None, ""): return None
    return str(v)
def num(v):
    if isinstance(v, (int, float)) and not isinstance(v, bool): return float(v)
    try: return float(str(v).replace(",", "."))
    except Exception: return None
def txt(v):
    if v is None: return None
    s = str(v).strip()
    return None if s == "" or s.startswith("#") and s.endswith(("?", "!", "A")) else s

def filas(ws, n):
    for i, r in enumerate(ws.iter_rows(min_row=2, max_col=n, values_only=True), start=2):
        r = list(r) + [None] * (n - len(r))
        if any(c not in (None, "") for c in r): yield i, r

procesados = []
pf = os.path.join(cfg["carpeta_app"], "herramientas", "procesados.json")
if os.path.exists(pf): procesados = json.load(open(pf, encoding="utf-8"))

out = {"generado": dt.datetime.now().strftime("%Y-%m-%dT%H:%M:%S"), "version": 1, "procesados": procesados, "clientes": []}
for c in cfg["clientes"]:
    if not os.path.exists(c["archivo"]):
        print("No encuentro", c["archivo"]); continue
    wb = load_workbook(c["archivo"], data_only=True, read_only=True)
    lotes = {}
    if "ROTACIONES" in wb.sheetnames:
        for _, v in filas(wb["ROTACIONES"], 7):
            campo, lote = txt(v[0]), txt(v[1])
            if not campo: continue
            lid = txt(v[2]) or f"{campo}{lote or ''}"
            if lid.startswith("#"): lid = f"{campo}{lote or ''}"
            lotes.setdefault(lid, {"id": lid, "campo": campo, "lote": lote, "sup": num(v[3]), "cultivo": txt(v[6]), "cultivo_inv": txt(v[5])})
    ots = []
    for i, v in filas(wb["OT_CAMPAÑA"], 15):
        idot, idl = txt(v[3]), txt(v[0])
        if not idot and not idl: continue
        ots.append({"fila": i, "id_ot": idot, "id_lote": idl, "fecha": fecha(v[1]), "labor": txt(v[2]), "sup_lote": num(v[4]), "sup_ot": num(v[5]),
                    "estado": txt(v[6]), "fecha_real": fecha(v[11]), "obs": txt(v[12]), "caudal": num(v[13]), "pastilla": txt(v[14]), "insumos": []})
    por_id = {}
    for o in ots:
        if o["id_ot"]: por_id.setdefault(o["id_ot"], []).append(o)
    productos = {}
    ws = wb["INSUMOS_OT"]
    pa_col = str(next(ws.iter_rows(min_row=1, max_row=1, values_only=True))[9:10][0] if ws.max_column >= 10 else "") == "Principio activo"
    for i, v in filas(ws, 10):
        idot, prod = txt(v[0]), txt(v[3])
        if not idot or not prod: continue
        ins = {"fila": i, "producto": prod, "dosis": num(v[4]), "unidad": txt(v[5]), "total": num(v[6]), "pa": txt(v[9]) if pa_col else None}
        productos[prod] = ins["unidad"]
        cands = por_id.get(idot)
        if not cands: continue
        dest = next((o for o in cands if o["id_lote"] == txt(v[2])), cands[0])
        dest["insumos"].append(ins)
    for o in ots:  # lotes que aparecen en OT pero no en ROTACIONES (lotes combinados no)
        l = o["id_lote"]
        if l and l not in lotes and not any(s in l.lower() for s in (",", "+", " y ")):
            lotes[l] = {"id": l, "campo": l, "lote": None, "sup": o["sup_lote"], "cultivo": None, "cultivo_inv": None}
    out["clientes"].append({"id": c["id"], "nombre": c["nombre"], "prefijo": c["prefijo"], "lotes": list(lotes.values()), "ots": ots,
                            "productos": [{"nombre": k, "unidad": productos[k]} for k in sorted(productos, key=str.lower)]})
    wb.close()
    if not silencioso: print(f"{c['nombre']}: {len(lotes)} lotes, {len(ots)} OT")

dest = os.path.join(cfg["carpeta_app"], "datos_app.json")
with open(dest, "w", encoding="utf-8") as f: json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
if not silencioso: print("Listo:", dest)
