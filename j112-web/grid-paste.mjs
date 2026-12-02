// vo_datawindow.uf_PasteClipboard: use DataWindow column IDs, never visual order.
// The final CRLF-split item is deliberately excluded, including a nonempty item.
export function applyNativeGridPaste({ text, rows, columns, startRow, startField, isEnabled, setItem,
  converters = {} }) {
  const result = { applied: 0, protected: 0, invalid: 0, outsideColumns: 0, outsideRows: 0, discardedFinalRow: false };
  if (typeof text !== 'string' || !text || !Number.isInteger(startRow) || startRow < 0 || startRow >= rows.length) return result;
  const first = columns.findIndex(column => column.key === startField);
  if (first < 0) return result;
  const parts = text.split('\r\n');
  result.discardedFinalRow = Boolean(parts.at(-1));
  const records = parts.slice(0, -1);
  for (let offset = 0; offset < records.length; offset++) {
    const rowIndex = startRow + offset;
    if (rowIndex >= rows.length) { result.outsideRows = records.length - offset; break; }
    const tokens = records[offset].split('\t');
    for (let token = 0; token < tokens.length; token++) {
      const column = columns[first + token];
      if (!column) { result.outsideColumns++; continue; }
      if (!isEnabled(column, rowIndex, rows[rowIndex])) { result.protected++; continue; }
      const type = column.type.slice(0, 5);
      let value = tokens[token];
      if (type !== 'char(') {
        const kind = ['long', 'ulong', 'real', 'numbe', 'decim'].includes(type) ? 'number' :
          ['date', 'datet'].includes(type) ? 'date' : type === 'time' ? 'time' : null;
        // Typed adapters must supply the original runtime's conversion rules.
        // Do not substitute JavaScript Date/Number parsing for PowerBuilder checks.
        const converted = kind && converters[kind]?.(value, column);
        if (!converted?.valid) { result.invalid++; continue; }
        value = converted.value;
      }
      setItem(rows[rowIndex], column, value, rowIndex);
      result.applied++;
    }
  }
  return result;
}

// Browser text/plain may expose Windows CRLF as LF. Keep the terminal newline
// (and native final-item exclusion); adapt only the newline transport encoding.
export const browserClipboardText = text => text.replace(/\r\n|\r|\n/g, '\r\n');

// PB 10.5 IsNumber/Dec + decimal(0) SetItem, measured offline in pb-probe.
// Commas are ignored (including non-grouped commas); ties round away from zero.
export function nativeDecimalZero(text) {
  const value = text.trim().replaceAll(',', '');
  const match = /^([+-]?)(?:(\d+)(?:\.(\d*))?|\.(\d+))(?:[eE]([+-]?\d+))?$/.exec(value);
  if (!match) return { valid: false };
  const exponent = Number(match[5] || 0);
  if (!Number.isSafeInteger(exponent) || Math.abs(exponent) > 100) return { valid: false };
  const fraction = match[3] ?? match[4] ?? '';
  let digits = BigInt((match[2] || '0') + fraction), scale = fraction.length - exponent;
  if (scale <= 0) digits *= 10n ** BigInt(-scale);
  else {
    const divisor = 10n ** BigInt(scale), remainder = digits % divisor;
    digits = digits / divisor + (remainder * 2n >= divisor ? 1n : 0n);
  }
  if (match[1] === '-') digits = -digits;
  return { valid: true, value: digits <= BigInt(Number.MAX_SAFE_INTEGER) && digits >= BigInt(Number.MIN_SAFE_INTEGER) ? Number(digits) : digits.toString() };
}

export function nativePasteMessage(result) {
  const details = [];
  if (result.protected) details.push(`보호 셀 ${result.protected}개 제외`);
  if (result.invalid) details.push(`형식 불일치 ${result.invalid}개 제외`);
  if (result.outsideColumns || result.outsideRows) details.push('표 경계 밖 제외');
  if (result.discardedFinalRow) details.push('기존 KDT와 같이 줄바꿈 없는 마지막 행 제외');
  return `붙여넣기 ${result.applied}개 셀${details.length ? ' · ' + details.join(' · ') : ''}`;
}

export function enableNativeGridPaste(table, { enabled, nativePopup = false, apply, onStatus = () => {} }) {
  if (!document.querySelector('link[data-native-grid-paste]')) {
    const style = document.createElement('link'); style.rel = 'stylesheet'; style.href = '/grid-paste.css'; style.dataset.nativeGridPaste = ''; document.head.append(style);
  }
  let current, menu;
  const events = new AbortController(), listen = (target, name, listener) => target.addEventListener(name, listener, { signal: events.signal });
  const cellOf = target => target?.closest?.('tbody tr[data-index] td[data-field]');
  const select = target => {
    const cell = cellOf(target);
    if (cell && table.contains(cell)) current = { row: Number(cell.parentElement.dataset.index), field: cell.dataset.field };
  };
  const close = () => { menu?.remove(); menu = null; };
  const paste = text => {
    if (!enabled() || !current) return;
    const result = apply(browserClipboardText(text), current);
    onStatus(nativePasteMessage(result));
  };
  listen(table, 'focusin', event => select(event.target));
  listen(table, 'pointerdown', event => select(event.target));
  listen(table, 'paste', event => {
    select(event.target);
    if (!enabled() || !current || !event.clipboardData) return;
    event.preventDefault();
    paste(event.clipboardData.getData('text/plain'));
  });
  if (nativePopup) listen(table, 'contextmenu', event => {
    select(event.target);
    if (!enabled() || !current || !cellOf(event.target)) return;
    event.preventDefault(); close();
    menu = document.createElement('div'); menu.className = 'kdt-native-paste-menu';
    menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', '그리드 붙여넣기');
    const button = document.createElement('button'); button.type = 'button';
    button.textContent = '붙여넣기(Paste)'; button.setAttribute('role', 'menuitem');
    button.addEventListener('click', async () => {
      close();
      try {
        if (!navigator.clipboard?.readText) throw new Error();
        paste(await navigator.clipboard.readText());
      } catch { onStatus('브라우저에서 클립보드 읽기를 허용하거나 선택한 셀에서 Ctrl+V를 눌러 주세요.'); }
    });
    menu.append(button); document.body.append(menu);
    menu.style.left = Math.max(0, Math.min(event.clientX, innerWidth - menu.offsetWidth)) + 'px';
    menu.style.top = Math.max(0, Math.min(event.clientY, innerHeight - menu.offsetHeight)) + 'px';
    button.focus();
  });
  listen(document, 'pointerdown', event => { if (!menu?.contains(event.target)) close(); });
  listen(document, 'keydown', event => { if (event.key === 'Escape') close(); });
  return { close, pasteText: paste, async readClipboard() {
    try { if(!navigator.clipboard?.readText)throw new Error();paste(await navigator.clipboard.readText()); }
    catch { onStatus('브라우저에서 클립보드 읽기를 허용하거나 선택한 셀에서 Ctrl+V를 눌러 주세요.'); }
  }, destroy() { close(); events.abort(); } };
}
