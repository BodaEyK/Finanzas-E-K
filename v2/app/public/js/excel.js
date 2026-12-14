/* ============================================================
   Generador mínimo de archivos Excel (.xlsx), sin librerías.

   Un .xlsx es un ZIP con unos XML adentro. Aquí se arma ese ZIP
   (sin compresión, que Excel acepta sin problema) con:
   fechas reales, montos con formato 1,234.56, encabezado fijo y filtros.

   crearXlsx([{ nombre, columnas: [{ titulo, ancho, tipo }], filas: [[…]] }])
     tipo: 'texto' | 'soles' (céntimos → S/) | 'fecha' ('AAAA-MM-DD') | 'numero'
   ============================================================ */

const enc = new TextEncoder();

/* ---------- CRC-32 (lo exige el formato ZIP) ---------- */
const TABLA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = TABLA_CRC[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

/* ---------- ZIP sin compresión ---------- */
function zip(archivos) {
  const partes = [];
  const central = [];
  let offset = 0;
  const ahora = new Date();
  const hora = (ahora.getHours() << 11) | (ahora.getMinutes() << 5) | (ahora.getSeconds() >> 1);
  const dia = ((ahora.getFullYear() - 1980) << 9) | ((ahora.getMonth() + 1) << 5) | ahora.getDate();

  for (const { nombre, datos } of archivos) {
    const n = enc.encode(nombre);
    const crc = crc32(datos);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true);           // nombres en UTF-8
    local.setUint16(8, 0, true);                // sin compresión
    local.setUint16(10, hora, true);
    local.setUint16(12, dia, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, datos.length, true);
    local.setUint32(22, datos.length, true);
    local.setUint16(26, n.length, true);
    local.setUint16(28, 0, true);
    partes.push(new Uint8Array(local.buffer), n, datos);

    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true);
    cd.setUint16(4, 20, true);
    cd.setUint16(6, 20, true);
    cd.setUint16(8, 0x0800, true);
    cd.setUint16(10, 0, true);
    cd.setUint16(12, hora, true);
    cd.setUint16(14, dia, true);
    cd.setUint32(16, crc, true);
    cd.setUint32(20, datos.length, true);
    cd.setUint32(24, datos.length, true);
    cd.setUint16(28, n.length, true);
    cd.setUint32(42, offset, true);
    central.push(new Uint8Array(cd.buffer), n);
    offset += 30 + n.length + datos.length;
  }
  const tamCentral = central.reduce((s, p) => s + p.length, 0);
  const fin = new DataView(new ArrayBuffer(22));
  fin.setUint32(0, 0x06054b50, true);
  fin.setUint16(8, archivos.length, true);
  fin.setUint16(10, archivos.length, true);
  fin.setUint32(12, tamCentral, true);
  fin.setUint32(16, offset, true);
  return new Blob([...partes, ...central, new Uint8Array(fin.buffer)],
    { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

/* ---------- XML de la hoja ---------- */
const xml = s => String(s)
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function letra(i) {
  let s = '';
  for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
  return s;
}

const DIA_BASE = Date.UTC(1899, 11, 30);
const serialFecha = iso => {
  const [a, m, d] = iso.split('-').map(Number);
  return (Date.UTC(a, m - 1, d) - DIA_BASE) / 86_400_000;
};

// Estilos: 0 normal · 1 soles · 2 fecha · 3 encabezado · 4 número
const ESTILO = { texto: 0, soles: 1, fecha: 2, numero: 4 };

function celda(ref, valor, tipo) {
  if (valor === null || valor === undefined || valor === '') return '';
  if (tipo === 'soles' && Number.isFinite(valor)) return `<c r="${ref}" s="1"><v>${valor / 100}</v></c>`;
  if (tipo === 'numero' && Number.isFinite(valor)) return `<c r="${ref}" s="4"><v>${valor}</v></c>`;
  if (tipo === 'fecha' && /^\d{4}-\d{2}-\d{2}$/.test(valor)) return `<c r="${ref}" s="2"><v>${serialFecha(valor)}</v></c>`;
  return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xml(valor)}</t></is></c>`;
}

function hojaXml({ columnas, filas }) {
  const ultima = letra(columnas.length - 1);
  const cab = `<row r="1">${columnas.map((c, i) => `<c r="${letra(i)}1" s="3" t="inlineStr"><is><t>${xml(c.titulo)}</t></is></c>`).join('')}</row>`;
  const cuerpo = filas.map((f, r) =>
    `<row r="${r + 2}">${columnas.map((c, i) => celda(`${letra(i)}${r + 2}`, f[i], c.tipo)).join('')}</row>`).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols>${columnas.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.ancho || 14}" customWidth="1"/>`).join('')}</cols>
<sheetData>${cab}${cuerpo}</sheetData>
${filas.length ? `<autoFilter ref="A1:${ultima}${filas.length + 1}"/>` : ''}
</worksheet>`;
}

const ESTILOS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2"><numFmt numFmtId="164" formatCode="&quot;S/&quot; #,##0.00"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1E293B"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="5">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

/* ---------- El paquete: workbook, relaciones y hojas ---------- */
function paquete(nombres, hojasXml, estilos, definidos = '') {
  const archivos = [
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
${hojasXml.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('\n')}
</Types>`],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets>${nombres.map((n, i) => `<sheet name="${xml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>
${definidos ? `<definedNames>${definidos}</definedNames>` : ''}
<calcPr calcId="191029" fullCalcOnLoad="1"/>
</workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${hojasXml.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('\n')}
<Relationship Id="rId${hojasXml.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`],
    ['xl/styles.xml', estilos],
    ...hojasXml.map((h, i) => [`xl/worksheets/sheet${i + 1}.xml`, h]),
  ];
  return zip(archivos.map(([nombre, texto]) => ({ nombre, datos: enc.encode(texto) })));
}

const nombreHoja = n => n.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31);

export function crearXlsx(hojas) {
  const nombres = hojas.map(h => nombreHoja(h.nombre));
  const definidos = hojas.map((h, i) => h.filas.length
    ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${xml(nombres[i])}'!$A$1:${letra(h.columnas.length - 1)}${h.filas.length + 1}</definedName>` : '').join('');
  return paquete(nombres, hojas.map(hojaXml), ESTILOS, definidos);
}

/* ============================================================
   Excel con diseño (reportes): título, secciones, colores,
   celdas combinadas, fórmulas, barras de datos y para imprimir.

   crearXlsxPro([{
     nombre, color: 'B85C44',            // color de la pestaña
     anchos: [27, 11, …],                // ancho de cada columna (caracteres)
     filas: [{ alto, celdas: [{ v, f, e, span }] }],
       v: valor · f: fórmula (sin '=') con v como resultado ya calculado
       e: estilo { fmt, letra, fondo, borde, alin }
          fmt: texto | soles | signo (negativos en rojo) | fecha | entero | pct
          letra: normal | negrita | blanca | titulo | sub | seccion | verde | rojo | ambar | gris
                 (verde, rojo y ambar también en negrita: verdeN, rojoN, ambarN)
          fondo: terracota | seccion | banda | verde | rojo | ambar
          borde: total (línea gruesa arriba)   alin: der | centro
       span: cuántas columnas ocupa (se combinan)
     congelar: n filas fijas arriba · filtro: 'A1:G9' · barras: ['E5:E9']
     repetir: fila que se repite al imprimir · horizontal: true
     pie: texto al pie de cada página impresa
   }])
   ============================================================ */
const FMT = { texto: 0, soles: 164, fecha: 165, pct: 166, entero: 167, signo: 168 };
const LETRAS = {
  normal: '<sz val="11"/><color rgb="FF1F1F1F"/>',
  negrita: '<b/><sz val="11"/><color rgb="FF2B211C"/>',
  blanca: '<b/><sz val="11"/><color rgb="FFFFFFFF"/>',
  titulo: '<b/><sz val="16"/><color rgb="FF2B211C"/>',
  sub: '<i/><sz val="9"/><color rgb="FF6E5E54"/>',
  seccion: '<b/><sz val="9"/><color rgb="FFB85C44"/>',
  verde: '<sz val="11"/><color rgb="FF1F7A6C"/>',
  verdeN: '<b/><sz val="11"/><color rgb="FF1F7A6C"/>',
  rojo: '<sz val="11"/><color rgb="FFB3261E"/>',
  rojoN: '<b/><sz val="11"/><color rgb="FFB3261E"/>',
  ambar: '<sz val="11"/><color rgb="FF8A5A0F"/>',
  ambarN: '<b/><sz val="11"/><color rgb="FF8A5A0F"/>',
  gris: '<sz val="11"/><color rgb="FF6E5E54"/>',
};
const FONDOS = { terracota: 'FFB85C44', seccion: 'FFF4EDE4', banda: 'FFFBF4EE', verde: 'FFE1F0EC', rojo: 'FFF9DEDC', ambar: 'FFFBF1E4' };
const nombresLetra = Object.keys(LETRAS), nombresFondo = Object.keys(FONDOS);

function registroEstilos() {
  const lista = [], indice = new Map();
  return {
    id(e = {}) {
      const k = [e.fmt || 'texto', e.letra || 'normal', e.fondo || '', e.borde || '', e.alin || ''].join('|');
      if (!indice.has(k)) { indice.set(k, lista.length + 1); lista.push(e); }   // el 0 es el normal
      return indice.get(k);
    },
    xml() {
      const xf = e => {
        const fmt = FMT[e.fmt || 'texto'] ?? 0;
        const letra = nombresLetra.indexOf(e.letra || 'normal');
        const fondo = e.fondo ? nombresFondo.indexOf(e.fondo) + 2 : 0;
        const borde = e.borde === 'total' ? 1 : 0;
        const horiz = e.alin === 'der' ? 'right' : e.alin === 'centro' ? 'center' : 'general';
        return `<xf numFmtId="${fmt}" fontId="${letra}" fillId="${fondo}" borderId="${borde}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${horiz}" vertical="center"/></xf>`;
      };
      return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="5"><numFmt numFmtId="164" formatCode="&quot;S/&quot; #,##0.00"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/><numFmt numFmtId="166" formatCode="0.0%"/><numFmt numFmtId="167" formatCode="#,##0"/><numFmt numFmtId="168" formatCode="&quot;S/&quot; #,##0.00;[Red]\-&quot;S/&quot; #,##0.00"/></numFmts>
<fonts count="${nombresLetra.length}">${nombresLetra.map(n => `<font>${LETRAS[n]}<name val="Calibri"/><family val="2"/></font>`).join('')}</fonts>
<fills count="${nombresFondo.length + 2}"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${nombresFondo.map(n => `<fill><patternFill patternType="solid"><fgColor rgb="${FONDOS[n]}"/><bgColor indexed="64"/></patternFill></fill>`).join('')}</fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top style="medium"><color rgb="FF2B211C"/></top><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="${lista.length + 1}"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>${lista.map(xf).join('')}</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
    },
  };
}

function valorCelda(ref, c, s) {
  const fmt = c.e?.fmt || 'texto';
  let v = c.v;
  if (fmt === 'fecha' && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) v = serialFecha(v);
  else if ((fmt === 'soles' || fmt === 'signo') && Number.isFinite(v)) v = v / 100;
  const f = c.f ? `<f>${xml(c.f)}</f>` : '';
  if (v === null || v === undefined || v === '') return f ? `<c r="${ref}" s="${s}" t="str">${f}<v></v></c>` : `<c r="${ref}" s="${s}"/>`;
  if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}" s="${s}">${f}<v>${v}</v></c>`;
  if (f) return `<c r="${ref}" s="${s}" t="str">${f}<v>${xml(v)}</v></c>`;
  return `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
}

function hojaProXml(h, estilos) {
  const combinar = [];
  const filas = h.filas.map((fila, r) => {
    let col = 0, celdas = '';
    for (const c of fila.celdas || []) {
      const span = c?.span || 1;
      if (c) {
        const s = estilos.id(c.e);
        celdas += valorCelda(`${letra(col)}${r + 1}`, c, s);
        // Las celdas combinadas llevan el mismo estilo (bordes y fondo parejos)
        for (let k = 1; k < span; k++) celdas += `<c r="${letra(col + k)}${r + 1}" s="${s}"/>`;
        if (span > 1) combinar.push(`${letra(col)}${r + 1}:${letra(col + span - 1)}${r + 1}`);
      }
      col += span;
    }
    const alto = fila.alto ? ` ht="${fila.alto}" customHeight="1"` : '';
    return `<row r="${r + 1}"${alto}>${celdas}</row>`;
  }).join('');
  const cong = h.congelar
    ? `<pane ySplit="${h.congelar}" topLeftCell="A${h.congelar + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${h.congelar + 1}" sqref="A${h.congelar + 1}"/>` : '';
  const barras = (h.barras || []).map((ref, i) => `<conditionalFormatting sqref="${ref}"><cfRule type="dataBar" priority="${i + 1}"><dataBar><cfvo type="num" val="0"/><cfvo type="max"/><color rgb="FFE9B8A8"/></dataBar></cfRule></conditionalFormatting>`).join('');
  const pie = h.pie ? `<headerFooter><oddFooter>&amp;L&amp;8${xml(h.pie).replace(/&amp;/g, '&amp;&amp;')}&amp;R&amp;8Página &amp;P de &amp;N</oddFooter></headerFooter>` : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetPr>${h.color ? `<tabColor rgb="FF${h.color}"/>` : ''}<pageSetUpPr fitToPage="1"/></sheetPr>
<sheetViews><sheetView workbookViewId="0"${h.activa ? ' tabSelected="1"' : ''}>${cong}</sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="16.5"/>
<cols>${h.anchos.map((a, i) => `<col min="${i + 1}" max="${i + 1}" width="${a}" customWidth="1"/>`).join('')}</cols>
<sheetData>${filas}</sheetData>
${h.filtro ? `<autoFilter ref="${h.filtro}"/>` : ''}
${combinar.length ? `<mergeCells count="${combinar.length}">${combinar.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}
${barras}
<printOptions horizontalCentered="1"/>
<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.7" header="0.3" footer="0.3"/>
<pageSetup paperSize="9" orientation="${h.horizontal ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/>
${pie}
<ignoredErrors><ignoredError sqref="A1:Z2000" formula="1" formulaRange="1" numberStoredAsText="1"/></ignoredErrors>
</worksheet>`;
}

export function crearXlsxPro(hojas) {
  const estilos = registroEstilos();
  const nombres = hojas.map(h => nombreHoja(h.nombre));
  const hojasXml = hojas.map((h, i) => hojaProXml({ ...h, activa: i === 0 }, estilos));
  const definidos = hojas.map((h, i) => {
    const hoja = `'${xml(nombres[i]).replace(/'/g, "''")}'`;
    let d = '';
    if (h.filtro) {
      const [a, b] = h.filtro.split(':').map(r => r.replace(/([A-Z]+)(\d+)/, '$$$1$$$2'));
      d += `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${hoja}!${a}:${b}</definedName>`;
    }
    if (h.repetir) d += `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${hoja}!$${h.repetir}:$${h.repetir}</definedName>`;
    return d;
  }).join('');
  return paquete(nombres, hojasXml, estilos.xml(), definidos);
}

/** Descarga un archivo generado en el teléfono */
export function descargar(blob, nombre) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
