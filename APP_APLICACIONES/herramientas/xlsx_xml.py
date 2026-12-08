# Edición mínima de un .xlsx tocando solo el XML de las hojas que cambian.
# Así se conservan imágenes, gráficos, tablas dinámicas y todo lo demás del libro (openpyxl los perdería),
# y no hace falta tener Excel abierto.
import re, zipfile, datetime as dt, posixpath
from lxml import etree

NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
RNS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
PNS = "http://schemas.openxmlformats.org/package/2006/relationships"
N = lambda t: f"{{{NS}}}{t}"

def col_letter(c):
    s = ""
    while c: c, r = divmod(c - 1, 26); s = chr(65 + r) + s
    return s
def col_num(s):
    n = 0
    for ch in s: n = n * 26 + ord(ch) - 64
    return n
def split_ref(ref):
    m = re.match(r"([A-Z]+)(\d+)", ref); return col_num(m.group(1)), int(m.group(2))
def oadate(d):
    if isinstance(d, str): d = dt.datetime.strptime(d[:10], "%Y-%m-%d")
    return (d - dt.datetime(1899, 12, 30)).days

class Sheet:
    def __init__(self, book, name, path):
        self.book, self.name, self.path = book, name, path
        self.root = etree.fromstring(book.files[path])
        self.data = self.root.find(N("sheetData"))
        self.rows = {int(r.get("r")): r for r in self.data.findall(N("row"))}
        self.table_path = None
        rels = posixpath.join(posixpath.dirname(path), "_rels", posixpath.basename(path) + ".rels")
        if rels in book.files:
            for rel in etree.fromstring(book.files[rels]).findall(f"{{{PNS}}}Relationship"):
                if rel.get("Type").endswith("/table"):
                    self.table_path = posixpath.normpath(posixpath.join(posixpath.dirname(path), rel.get("Target")))
                    self.table = etree.fromstring(book.files[self.table_path]); break

    # ---- lectura ----
    def _cell(self, row, col, create=False):
        r = self.rows.get(row)
        if r is None:
            if not create: return None
            r = etree.Element(N("row")); r.set("r", str(row))
            after = [k for k in self.rows if k < row]
            if after: self.rows[max(after)].addnext(r)
            else: self.data.insert(0, r)
            self.rows[row] = r
        ref = f"{col_letter(col)}{row}"
        prev = None
        for c in r.findall(N("c")):
            cc, _ = split_ref(c.get("r"))
            if cc == col: return c
            if cc < col: prev = c
        if not create: return None
        c = etree.Element(N("c")); c.set("r", ref)
        if prev is not None: prev.addnext(c)
        else: r.insert(0, c)
        # estilo: el de la misma columna en la fila de arriba
        above = self._cell(row - 1, col) if row > 2 else None
        if above is not None and above.get("s"): c.set("s", above.get("s"))
        spans = r.get("spans")
        if spans:
            a, b = (int(x) for x in spans.split(":"))
            r.set("spans", f"{min(a, col)}:{max(b, col)}")
        return c

    def get(self, row, col):
        c = self._cell(row, col)
        if c is None: return None
        t = c.get("t"); v = c.find(N("v"))
        if t == "inlineStr": return "".join(c.find(N("is")).itertext())
        if v is None: return None
        if t == "s": return self.book.shared[int(v.text)]
        if t in ("str", "e"): return v.text
        try: return float(v.text)
        except ValueError: return v.text

    def last_row(self, cols=(1,)):
        last = 1
        for rn, r in self.rows.items():
            for c in r.findall(N("c")):
                cc, _ = split_ref(c.get("r"))
                if cc in cols and (c.find(N("v")) is not None or c.find(N("is")) is not None):
                    last = max(last, rn); break
        return last

    # ---- fórmulas compartidas ----
    _REF = re.compile(r"(?<![A-Za-z0-9_.\[\"'])(\$?)([A-Z]{1,3})(\$?)(\d+)(?![\d(A-Za-z_])")
    @classmethod
    def _shift(cls, formula, dr, dc):
        out, parts = [], re.split(r'("[^"]*")', formula)   # no tocar textos entre comillas
        for p in parts:
            if p.startswith('"'): out.append(p); continue
            def rep(m):
                c, r = col_num(m.group(2)), int(m.group(4))
                if not m.group(1): c += dc
                if not m.group(3): r += dr
                return f"{m.group(1)}{col_letter(c)}{m.group(3)}{r}"
            out.append(cls._REF.sub(rep, p))
        return "".join(out)

    def _unshare(self, si):
        """Convierte un grupo de fórmula compartida en fórmulas individuales (para poder borrar una celda del grupo)."""
        cells = [c for c in self.data.iter(N("c")) if (f := c.find(N("f"))) is not None and f.get("t") == "shared" and f.get("si") == si]
        master = next((c for c in cells if (c.find(N("f")).text or "").strip()), None)
        if master is None: return
        base = master.find(N("f")).text; mc, mr = split_ref(master.get("r"))
        for c in cells:
            f = c.find(N("f")); cc, rr = split_ref(c.get("r"))
            f.text = base if c is master else self._shift(base, rr - mr, cc - mc)
            for a in ("t", "si", "ref"):
                if a in f.attrib: del f.attrib[a]

    # ---- escritura ----
    def set(self, row, col, value, date=False):
        c = self._cell(row, col, create=True)
        f = c.find(N("f"))
        if f is not None and f.get("t") == "shared": self._unshare(f.get("si"))
        for ch in list(c): c.remove(ch)
        if "t" in c.attrib: del c.attrib["t"]
        self.book.dirty_formulas = True
        if value is None or value == "": return
        if date and value: value = oadate(value)
        if isinstance(value, (int, float)) and not isinstance(value, bool):
            v = etree.SubElement(c, N("v")); f = float(value)
            v.text = str(int(f)) if f.is_integer() else repr(f)
        else:
            c.set("t", "inlineStr"); is_ = etree.SubElement(c, N("is")); t = etree.SubElement(is_, N("t")); t.text = str(value)
            if t.text != t.text.strip(): t.set("{http://www.w3.org/XML/1998/namespace}space", "preserve")
        if date: self.book.date_cells.append((self, row, col))

    def append(self, values, date_cols=()):
        """Agrega una fila al final (dentro de la tabla de Excel si la hay)."""
        if self.table_path:
            a, b = self.table.get("ref").split(":")
            c1, r1 = split_ref(a); c2, r2 = split_ref(b)
            row = r2 + 1
            new = f"{col_letter(c1)}{r1}:{col_letter(c2)}{row}"
            self.table.set("ref", new)
            af = self.table.find(N("autoFilter"))
            if af is not None: af.set("ref", new)
        else:
            row = self.last_row(cols=(1, 4)) + 1
        for i, v in enumerate(values, 1):
            if v is not None and v != "": self.set(row, i, v, date=i in date_cols)
        return row

    def save(self):
        dim = self.root.find(N("dimension"))
        if dim is not None and self.rows:
            maxc = 1
            for r in self.rows.values():
                for c in r.findall(N("c")): maxc = max(maxc, split_ref(c.get("r"))[0])
            dim.set("ref", f"A1:{col_letter(maxc)}{max(self.rows)}")
        self.book.files[self.path] = etree.tostring(self.root, xml_declaration=True, encoding="UTF-8", standalone=True)
        if self.table_path:
            self.book.files[self.table_path] = etree.tostring(self.table, xml_declaration=True, encoding="UTF-8", standalone=True)

class Book:
    def __init__(self, path):
        self.path = path
        with zipfile.ZipFile(path) as z:
            self.order = z.namelist()
            self.info = {i.filename: i for i in z.infolist()}
            self.files = {n: z.read(n) for n in self.order}
        self.dirty_formulas = False; self.date_cells = []
        wb = etree.fromstring(self.files["xl/workbook.xml"])
        rels = {r.get("Id"): r.get("Target") for r in etree.fromstring(self.files["xl/_rels/workbook.xml.rels"])}
        self.sheet_paths = {}
        for s in wb.find(N("sheets")):
            t = rels[s.get(f"{{{RNS}}}id")]
            self.sheet_paths[s.get("name")] = posixpath.normpath(t.lstrip("/") if t.startswith("/") else posixpath.join("xl", t))
        self.shared = []
        if "xl/sharedStrings.xml" in self.files:
            for si in etree.fromstring(self.files["xl/sharedStrings.xml"]).findall(N("si")):
                self.shared.append("".join(x.text or "" for x in si.iter(N("t"))))
        self.sheets = {}

    def sheet(self, name):
        if name not in self.sheets: self.sheets[name] = Sheet(self, name, self.sheet_paths[name])
        return self.sheets[name]

    def _date_style(self):
        """Índice de estilo con formato dd/mm/yyyy (lo agrega a styles.xml si no existe)."""
        st = etree.fromstring(self.files["xl/styles.xml"])
        nf = st.find(N("numFmts"))
        fid = None
        if nf is not None:
            for f in nf:
                if f.get("formatCode").lower() in ("dd/mm/yyyy", "dd/mm/yyyy;@"): fid = f.get("numFmtId")
        if fid is None:
            if nf is None:
                nf = etree.Element(N("numFmts")); nf.set("count", "0"); st.insert(0, nf)
            ids = [int(f.get("numFmtId")) for f in nf] + [163]
            fid = str(max(ids) + 1)
            f = etree.SubElement(nf, N("numFmt")); f.set("numFmtId", fid); f.set("formatCode", "dd/mm/yyyy"); nf.set("count", str(len(nf)))
        xfs = st.find(N("cellXfs"))
        for i, x in enumerate(xfs):
            if x.get("numFmtId") == fid: self.files["xl/styles.xml"] = etree.tostring(st, xml_declaration=True, encoding="UTF-8", standalone=True); return str(i)
        x = etree.SubElement(xfs, N("xf")); x.set("numFmtId", fid); x.set("fontId", "0"); x.set("fillId", "0"); x.set("borderId", "0"); x.set("xfId", "0"); x.set("applyNumberFormat", "1")
        xfs.set("count", str(len(xfs)))
        self.files["xl/styles.xml"] = etree.tostring(st, xml_declaration=True, encoding="UTF-8", standalone=True)
        return str(len(xfs) - 1)

    def save(self, path=None):
        # celdas de fecha sin formato de fecha -> darles dd/mm/yyyy
        if self.date_cells:
            st = etree.fromstring(self.files["xl/styles.xml"]); xfs = st.find(N("cellXfs"))
            builtin_dates = {"14", "15", "16", "17", "22"}
            numfmts = {f.get("numFmtId"): f.get("formatCode") for f in (st.find(N("numFmts")) if st.find(N("numFmts")) is not None else [])}
            def es_fecha(s):
                if s is None: return False
                fid = xfs[int(s)].get("numFmtId")
                return fid in builtin_dates or ("d" in numfmts.get(fid, "").lower() and "y" in numfmts.get(fid, "").lower())
            ds = None
            for sh, r, c in self.date_cells:
                cell = sh._cell(r, c)
                if not es_fecha(cell.get("s")):
                    ds = ds or self._date_style(); cell.set("s", ds)
        for s in self.sheets.values(): s.save()
        if self.dirty_formulas:  # Excel recalcula y rearma la cadena de cálculo al abrir
            wbx = etree.fromstring(self.files["xl/workbook.xml"])
            cp = wbx.find(N("calcPr"))
            if cp is None: cp = etree.SubElement(wbx, N("calcPr"))
            cp.set("fullCalcOnLoad", "1")
            self.files["xl/workbook.xml"] = etree.tostring(wbx, xml_declaration=True, encoding="UTF-8", standalone=True)
            if "xl/calcChain.xml" in self.files:
                del self.files["xl/calcChain.xml"]; self.order.remove("xl/calcChain.xml")
                rel = etree.fromstring(self.files["xl/_rels/workbook.xml.rels"])
                for r in list(rel):
                    if r.get("Target").endswith("calcChain.xml"): rel.remove(r)
                self.files["xl/_rels/workbook.xml.rels"] = etree.tostring(rel, xml_declaration=True, encoding="UTF-8", standalone=True)
                ct = etree.fromstring(self.files["[Content_Types].xml"])
                for o in list(ct):
                    if (o.get("PartName") or "").endswith("calcChain.xml"): ct.remove(o)
                self.files["[Content_Types].xml"] = etree.tostring(ct, xml_declaration=True, encoding="UTF-8", standalone=True)
        tmp = (path or self.path) + ".tmp"
        with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as z:
            for n in self.order:
                zi = zipfile.ZipInfo(n, date_time=self.info[n].date_time); zi.compress_type = zipfile.ZIP_DEFLATED
                z.writestr(zi, self.files[n])
        import os
        os.replace(tmp, path or self.path)
