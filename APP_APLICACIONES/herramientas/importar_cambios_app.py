# Pasa a los Excel los cambios exportados desde la app del celular.
# 1) Lee los cambios_*.json de APP_APLICACIONES\cambios
# 2) Hace copia de respaldo de cada Excel que va a tocar (carpeta _respaldos al lado del Excel)
# 3) Escribe: OT nuevas (OT_CAMPAÑA + INSUMOS_OT) y OT pendientes marcadas como realizadas/canceladas
# 4) Mueve los archivos a cambios\procesados y regenera datos_app.json
import json, os, re, sys, glob, shutil, datetime as dt
AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, AQUI)
from xlsx_xml import Book

cfg = json.load(open(os.environ.get("APLIC_CONFIG") or os.path.join(AQUI, "config.json"), encoding="utf-8"))
dir_c = os.path.join(cfg["carpeta_app"], "cambios"); dir_p = os.path.join(dir_c, "procesados")
os.makedirs(dir_p, exist_ok=True)
pf = os.path.join(cfg["carpeta_app"], "herramientas", "procesados.json")
procesados = set(json.load(open(pf, encoding="utf-8"))) if os.path.exists(pf) else set()

def abierto(path):
    n = os.path.basename(path)
    for lock in ("~$" + n, "~$" + n[2:]):
        if os.path.exists(os.path.join(os.path.dirname(path), lock)): return True
    try: open(path, "r+b").close(); return False
    except OSError: return True

archivos = sorted(glob.glob(os.path.join(dir_c, "*.json")))
if not archivos:
    print("No hay archivos de cambios en", dir_c); sys.exit(0)

por_cliente = {}
for a in archivos:
    j = json.load(open(a, encoding="utf-8-sig"))
    for ch in j.get("cambios", []):
        if ch["uid"] in procesados: continue
        if any(x["uid"] == ch["uid"] for x in por_cliente.get(ch["cliente"], [])): continue
        por_cliente.setdefault(ch["cliente"], []).append(ch)

log = []
for cid, lista in por_cliente.items():
    c = next((x for x in cfg["clientes"] if x["id"] == cid), None)
    if not c: log.append(f"Cliente desconocido: {cid}"); continue
    if abierto(c["archivo"]):
        print(f"\n*** El Excel de {c['nombre']} está abierto. Cerralo y volvé a correr esto. ***\n"); sys.exit(1)
    os.makedirs(os.path.join(os.path.dirname(c["archivo"]), "_respaldos"), exist_ok=True)
    base, ext = os.path.splitext(os.path.basename(c["archivo"]))
    bk = os.path.join(os.path.dirname(c["archivo"]), "_respaldos", f"{base}_{dt.datetime.now():%Y-%m-%d_%H%M%S}{ext}")
    shutil.copy2(c["archivo"], bk); log.append(f"Respaldo: {bk}")

    b = Book(c["archivo"]); wo = b.sheet("OT_CAMPAÑA"); wi = b.sheet("INSUMOS_OT")
    for col, h in ((13, "Observaciones"), (14, "Caudal (L/ha)"), (15, "Pastilla")):
        if not wo.get(1, col): wo.set(1, col, h)
    con_pa = (wi.get(1, 10) == "Principio activo")
    ncols_i = 10 if con_pa else 7     # en IS-GUS la columna J tiene notas: no se escribe ahí
    # próximo número de OT
    mx = 0
    for r in range(2, wo.last_row(cols=(1, 4)) + 1):
        m = re.search(r"(\d+)\s*$", str(wo.get(r, 4) or ""))
        if m: mx = max(mx, int(m.group(1)))

    for ch in lista:
        if ch["tipo"] == "nueva":
            o = ch["ot"]; mx += 1; idot = f"{c['prefijo']}{mx:04d}"
            wo.append([o["id_lote"], o["fecha"], o.get("labor"), idot, o.get("sup_lote"), o.get("sup_ot"), o.get("estado"), None, None, None, None,
                       o.get("fecha_real"), o.get("obs"), o.get("caudal"), o.get("pastilla")], date_cols=(2, 12))
            for p in o.get("insumos", []):
                wi.append([idot, o["fecha"], o["id_lote"], p["producto"], p.get("dosis"), p.get("unidad"), p.get("total"), None, None, p.get("pa")][:ncols_i], date_cols=(2,))
            log.append(f"{c['nombre']}: nueva {idot} {o['id_lote']} · {o.get('labor') or ''} ({o.get('estado')})")
        elif ch["tipo"] == "actualizar":
            row = None
            f = ch.get("fila")
            if f and str(wo.get(f, 4)) == ch["id_ot"] and str(wo.get(f, 1)) == ch["id_lote"]: row = f
            if not row:
                for r in range(2, wo.last_row(cols=(1, 4)) + 1):
                    if str(wo.get(r, 4)) == ch["id_ot"] and str(wo.get(r, 1)) == ch["id_lote"]: row = r; break
            if not row:
                log.append(f"{c['nombre']}: NO encontré {ch['id_ot']} / {ch['id_lote']} (no se actualizó)"); continue
            if ch.get("estado"): wo.set(row, 7, ch["estado"])
            if ch.get("fecha_real"): wo.set(row, 12, ch["fecha_real"], date=True)
            if ch.get("sup_ot"): wo.set(row, 6, ch["sup_ot"])
            if ch.get("caudal"): wo.set(row, 14, ch["caudal"])
            if ch.get("pastilla"): wo.set(row, 15, ch["pastilla"])
            if ch.get("obs"): wo.set(row, 13, " | ".join(x for x in (wo.get(row, 13), ch["obs"]) if x))
            for p in ch.get("insumos") or []:
                r = p.get("fila")
                if r and str(wi.get(r, 1)) == ch["id_ot"] and str(wi.get(r, 4)) == p["producto"]:
                    wi.set(r, 5, p.get("dosis")); wi.set(r, 7, p.get("total"))
                else:
                    wi.append([ch["id_ot"], ch.get("fecha_real"), ch["id_lote"], p["producto"], p.get("dosis"), p.get("unidad"), p.get("total"), None, None, p.get("pa")][:ncols_i], date_cols=(2,))
            log.append(f"{c['nombre']}: {ch['id_ot']} {ch['id_lote']} -> {ch.get('estado')} {ch.get('fecha_real') or ''}")
        procesados.add(ch["uid"])
    b.save()

json.dump(sorted(procesados), open(pf, "w", encoding="utf-8"))
for a in archivos: shutil.move(a, os.path.join(dir_p, os.path.basename(a)))
with open(os.path.join(cfg["carpeta_app"], "registro_importaciones.txt"), "a", encoding="utf-8") as f:
    f.write(f"== {dt.datetime.now():%d/%m/%Y %H:%M} ==\n" + "\n".join(log) + "\n")
print("\n".join(log) if log else "Los cambios ya estaban cargados.")
print("\nActualizando datos_app.json...")
import subprocess; subprocess.run([sys.executable, os.path.join(AQUI, "generar_datos_app.py"), "-s"], check=False)
print("Listo. Importá datos_app.json en la app para ver todo actualizado.")
