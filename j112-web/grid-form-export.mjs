// Excel(Form): visible DataWindow objects, group trailers, summary and footer.
// Source: m_dw_popmenu -> SYS.ExcelFileSave(SaveAsForm) -> n_cst_dw2excel.
// The browser writes XLSX; the native application writes BIFF XLS.
const rowLimit = 1048576;
const changedMessage = '조회 내용이 변경되어 Excel 저장을 취소했습니다. 다시 실행해 주세요.';
let library;

function assertCurrent(isCurrent, signal) {
  if (signal?.aborted || (isCurrent && !isCurrent())) throw new Error(changedMessage);
}

export async function collectGridFormRows({ rows, nextOffset, readPage, isCurrent, signal, onProgress }) {
  assertCurrent(isCurrent, signal);
  const output = rows.map((row) => ({ ...row }));
  let offset = nextOffset;
  // A native DataWindow contains all query rows. Browser windowing must not truncate the file.
  while (offset != null) {
    if (offset !== output.length) throw new Error('Excel 저장을 위한 조회 순서를 확인하지 못했습니다.');
    const result = await readPage(offset, signal);
    assertCurrent(isCurrent, signal);
    if (!Array.isArray(result.rows) || (result.hasMore &&
        (!result.rows.length || result.nextOffset !== offset + result.rows.length))) {
      throw new Error('Excel 저장을 위한 조회 결과를 읽지 못했습니다.');
    }
    for (const row of result.rows) output.push({ ...row });
    if (output.length >= rowLimit - 2) throw new Error('Excel 한 시트의 최대 행 수를 초과했습니다. 조회 기간을 줄여 주세요.');
    offset = result.hasMore ? result.nextOffset : null;
    onProgress?.(output.length);
  }
  assertCurrent(isCurrent, signal);
  return output;
}

function number(value) {
  if (value === '' || value == null) return '';
  const text = String(value).replaceAll(',', '');
  const numeric = typeof value === 'number' ? value : /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text) ? Number(text) : NaN;
  if (!Number.isFinite(numeric)) throw new Error('Excel 숫자 값을 확인하지 못했습니다. 다시 조회해 주세요.');
  return numeric;
}

// Original n_xls_cell DT branch: DaysAfter(1899-12-30, date) plus
// (hour*3600 + minute*60 + second)/86400. These are database calendar
// parts, not browser-local instants; retain seconds even for minute masks.
export function nativeExcelDateTime(value) {
  if (value === '' || value == null) return '';
  const parts = String(value).match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})$/)?.slice(1).map(Number);
  if (!parts) throw new Error('원본 일시 형식을 확인하지 못했습니다. 다시 조회해 주세요.');
  const [year, month, day, hour, minute, second] = parts, date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(0, 0, 0, 0);
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day ||
      hour > 23 || minute > 59 || second > 59) throw new Error('원본 일시 형식을 확인하지 못했습니다. 다시 조회해 주세요.');
  return date.getTime() / 86400000 + 25569 + (hour * 3600 + minute * 60 + second) / 86400;
}

export function gridFormModel({ id, name, columns, bands = [], records, valueFor = (row, key) => row[key],
  numericKeys = [], dateTimeKeys = [], formats = {}, cellStyle, isCurrent, dataCount }) {
  const visible = columns.filter(([key]) => key != null);
  if (visible.length !== columns.length) throw new Error('Excel 표시 열을 확인해 주세요.');
  const numeric = new Set(numericKeys);
  const headerRows = bands.length ? 2 : 1;
  const matrix = Array.from({ length: headerRows }, () => visible.map(() => ({ value: '', role: 'header', align: 'center' })));
  const merges = [];
  const covered = new Set();
  for (const [label, first, limit] of bands) {
    if (first < 0 || limit > visible.length || first >= limit) throw new Error('Excel 머리글 범위를 확인해 주세요.');
    matrix[0][first].value = label;
    if (limit - first > 1) merges.push({ s: { r: 0, c: first }, e: { r: 0, c: limit - 1 } });
    for (let col = first; col < limit; col++) {
      if (covered.has(col)) throw new Error('Excel 머리글이 겹칩니다.');
      covered.add(col);
      matrix[1][col].value = visible[col][1];
    }
  }
  visible.forEach(([, title], col) => {
    if (covered.has(col)) return;
    matrix[0][col].value = title;
    if (headerRows === 2) merges.push({ s: { r: 0, c: col }, e: { r: 1, c: col } });
  });
  for (const record of records) {
    const { data, kind = 'detail' } = record;
    const extraNumeric = new Set(record.numericKeys ?? []);
    const dates = new Set(record.dateTimeKeys ?? dateTimeKeys);
    matrix.push(visible.map(([key, , , alignment], col) => {
      const value = valueFor(data, key, record);
      const numericValue = numeric.has(key) || extraNumeric.has(key);
      return {
        value: dates.has(key) ? nativeExcelDateTime(value) : numericValue ? number(value) : value == null ? '' : String(value),
        role: kind,
        align: alignment === 'numeric' ? 'right' : alignment === 'center' ? 'center' : 'left',
        format: record.formats?.[key] ?? formats[key] ?? 'General',
        ...cellStyle?.(data, key, record, col),
      };
    }));
  }
  if (matrix.length > rowLimit) throw new Error('Excel 한 시트의 최대 행 수를 초과했습니다. 조회 기간을 줄여 주세요.');
  return { id, name, matrix, merges, columns: visible, headerRows, dataCount, isCurrent };
}

const xml = (value) => String(value).replace(/[&<>"']/g, (character) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character]);

function styleBook(model) {
  const formats = new Map([['General', 0], ['#,##0', 3], ['#,##0.0', 164]]);
  const styles = [];
  const index = new Map();
  const palette = ['000000', 'FF0000', '0000FF', '000080'];
  const color = (cell) => cell.color === 'red' ? 'FF0000' : cell.color === 'blue' ? '0000FF' : cell.color === 'navy' ? '000080' : '000000';
  const fontMarkup = (bold, rgb, size = 9) =>
    `<font><sz val="${size}"/><color rgb="FF${rgb}"/><name val="Tahoma"/><family val="2"/><charset val="0"/>${bold ? '<b/>' : ''}</font>`;
  const fonts = [false, true].flatMap(bold => palette.map(rgb => fontMarkup(bold, rgb)));
  const largerFonts = new Map();
  const ids = model.matrix.map((row) => row.map((cell) => {
    const summary = cell.role === 'summary' || cell.role === 'footer';
    const bold = cell.bold ?? (summary || cell.role === 'subtotal');
    const fill = cell.noFill ? 0 : cell.role === 'header' || cell.role === 'subtotal' || summary ? 2 : 0;
    let font = (bold ? palette.length : 0) + palette.indexOf(color(cell));
    if (Number.isFinite(cell.fontSize) && cell.fontSize !== 9) {
      const key = `${font}-${cell.fontSize}`;
      if (!largerFonts.has(key)) {
        largerFonts.set(key, fonts.length);
        fonts.push(fontMarkup(bold, color(cell), cell.fontSize));
      }
      font = largerFonts.get(key);
    }
    if (!formats.has(cell.format ?? 'General')) formats.set(cell.format, 164 + formats.size - 2);
    const numFmt = formats.get(cell.format ?? 'General');
    const wrap = cell.wrap ?? (cell.role === 'header' || String(cell.value).includes('\n'));
    const border = cell.border === 'none' ? 0 : cell.border === 'report-header' ? 2 : cell.border === 'report-period' ? 3 : 1;
    const key = [font, fill, cell.align, numFmt, wrap, border].join('|');
    if (!index.has(key)) {
      index.set(key, styles.length);
      styles.push(`<xf numFmtId="${numFmt}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="${cell.align ?? 'left'}" vertical="center"${wrap ? ' wrapText="1"' : ''}/></xf>`);
    }
    return index.get(key);
  }));
  const custom = [...formats].filter(([, id]) => id >= 164).map(([format, id]) => `<numFmt numFmtId="${id}" formatCode="${xml(format)}"/>`);
  const edge = (name, weight) => `<${name} style="${weight}"><color rgb="FF000000"/></${name}>`;
  const borderMarkup = (top, bottom) => `<border>${edge('left','thin')}${edge('right','thin')}${edge('top',top)}${edge('bottom',bottom)}<diagonal/></border>`;
  const borders = `<border><left/><right/><top/><bottom/><diagonal/></border>${borderMarkup('thin','thin')}${borderMarkup('medium','thin')}<border><left/><right/><top/>${edge('bottom','medium')}<diagonal/></border>`;
  return { ids, source: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="${custom.length}">${custom.join('')}</numFmts><fonts count="${fonts.length}">${fonts.join('')}</fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEEF1C8"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="4">${borders}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${styles.length}">${styles.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="0"/><tableStyles count="0" defaultTableStyle="TableStyleMedium2" defaultPivotStyle="PivotStyleLight16"/></styleSheet>` };
}

async function xlsxLibrary() {
  // This existing UMD vendor exposes window.XLSX in browsers and default in Node.
  library ??= import('./vendor/sheetjs-0.20.3.cjs').then((module) => module.default ?? globalThis.XLSX);
  const xlsx = await library;
  if (!xlsx?.utils || !xlsx.CFB) throw new Error('Excel 저장 모듈을 불러오지 못했습니다.');
  return xlsx;
}

// Original n_cst_dw2excel starts at column2. Actual installed BIFF output
// confirms B1/B2 data and a blank A of this stored Excel width for both grid
// and freeform objects. Logical models remain zero-based; apply this once at
// serialization so existing data/group calculations never acquire a fake field.
export function nativeGridFormLayout(model) {
  if (model.nativeMarginApplied === true || model.nativeCoordinateLayout === true) return model;
  return { ...model, nativeMarginApplied: true, nativeMarginExcelWidth: 1.28515625,
    columns: [['__native_margin', '', 18, 'left'], ...model.columns],
    matrix: model.matrix.map(row => [{value:'',role:'margin',align:'left',format:'General',bold:false,border:'none'}, ...row]),
    merges: (model.merges ?? []).map(({s,e,...rest}) => ({...rest,s:{...s,c:s.c+1},e:{...e,c:e.c+1}})),
    ...(model.provenance ? {provenance:model.provenance.map(item=>({...item,column:item.column+1}))} : {}) };
}

export async function gridFormBytes(model) {
  model = nativeGridFormLayout(model);
  const xlsx = await xlsxLibrary();
  const sheet = { '!ref': `A1:${xlsx.utils.encode_cell({ r: model.matrix.length - 1, c: model.columns.length - 1 })}` };
  model.matrix.forEach((row, r) => row.forEach((cell, c) => {
    if (typeof cell.value === 'string' && cell.value.length > 32767) throw new Error('Excel 셀의 최대 글자 수를 초과했습니다.');
    // Explicit string cells preserve leading zero codes and never turn user text into formulas.
    sheet[xlsx.utils.encode_cell({ r, c })] = { t: typeof cell.value === 'number' ? 'n' : 's', v: cell.value, z: cell.format ?? 'General' };
  }));
  // SheetJS caches inferred digit width when it reads another workbook.
  // Pin our established pixel conversion so an earlier import cannot change
  // these unchanged native-control widths during a later Form download.
  sheet['!cols'] = model.columns.map(([, , width]) => ({ wpx: width, MDW: 6 }));
  if (model.columnWidths) sheet['!cols'] = model.columnWidths.map(width => ({ width, MDW: 8 }));
  if (model.nativeMarginApplied && model.nativeMarginExcelWidth !== undefined) {
    if (!Number.isFinite(model.nativeMarginExcelWidth) || model.nativeMarginExcelWidth <= 0) throw new Error('원본 Excel 여백 열을 확인하지 못했습니다.');
    sheet['!cols'][0] = { width: model.nativeMarginExcelWidth, MDW: 6 };
  }
  if (model.rowHeights && (!Array.isArray(model.rowHeights) || model.rowHeights.length !== model.matrix.length ||
      model.rowHeights.some(height => !Number.isFinite(height) || height <= 0 || height > 409))) {
    throw new Error('원본 Excel 행 높이를 확인하지 못했습니다.');
  }
  // Explicit composite heights use Excel points. Keep existing table defaults.
  sheet['!rows'] = model.matrix.map((_, index) => model.rowHeights ? {hpt:model.rowHeights[index]} :
    {hpx:index < model.headerRows ? (model.headerRows === 1 ? 22 : 19) : 20});
  sheet['!merges'] = model.merges;
  sheet['!margins'] = model.pageMargins ?? { left: 0.26, right: 0.26, top: 0.23, bottom: 0.23, header: 0, footer: 0 };
  const workbook = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(workbook, sheet, String(model.name ?? model.id).replace(/[\\/?*\[\]:]/g, ' ').slice(0, 31));
  workbook.Props = { Title: `KDT ${model.id.toUpperCase()} Excel(Form)`, Author: 'KDT' };
  const data = xlsx.write(workbook, { type: 'array', bookType: 'xlsx', compression: true });
  // SheetJS CE intentionally omits custom cell styling. Supplement only this generated
  // workbook's style part and cell style IDs; no uploaded archives are accepted here.
  const archive = xlsx.CFB.read(new Uint8Array(data), { type: 'array' });
  const styles = styleBook(model);
  const entry = xlsx.CFB.find(archive, '/xl/worksheets/sheet1.xml');
  if (!entry) throw new Error('Excel 시트를 만들지 못했습니다.');
  let text = new TextDecoder().decode(entry.content).replace(/<c\b([^>]*\br="([A-Z]+\d+)"[^>]*)>/g, (_, attributes, address) => {
    const { r, c } = xlsx.utils.decode_cell(address);
    return `<c${attributes.replace(/\s+s="\d+"/g, '')} s="${styles.ids[r][c]}">`;
  });
  if (model.printLayout) {
    const { paper, orientation } = model.printLayout;
    text = text.replace('<sheetView workbookViewId="0"/>', '<sheetView showGridLines="0" workbookViewId="0"/>')
      .replace(/(<pageMargins\b[^>]+\/>)/, `$1<pageSetup paperSize="${paper === 'Letter' ? 1 : 9}" orientation="${orientation === 'landscape' ? 'landscape' : 'portrait'}" scale="100"/>`);
  }
  for (const [path, source] of [['/xl/styles.xml', styles.source], ['/xl/worksheets/sheet1.xml', text]]) {
    const part = xlsx.CFB.find(archive, path);
    if (!part) throw new Error('Excel 서식을 만들지 못했습니다.');
    part.content = new TextEncoder().encode(source);
    part.size = part.content.length;
  }
  return new Uint8Array(xlsx.CFB.write(archive, { fileType: 'zip', type: 'array', compression: true }));
}

export async function downloadGridForm(model, { signal } = {}) {
  assertCurrent(model.isCurrent, signal);
  const bytes = await gridFormBytes(model);
  assertCurrent(model.isCurrent, signal);
  const filename = `${model.id.toUpperCase()}_ExcelForm_${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}.xlsx`;
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return filename;
}
