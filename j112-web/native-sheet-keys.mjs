// w_ancestor_sheet.wf_actionfunctionkey: these six toolbar commands are
// inherited by the migrated sheets. F5/F7/F8 have no common command. Native
// F10/F11 depend on DataWindow focus/printing and are handled separately.
const commandKeys = Object.freeze({ F2: 'i', F3: 'm', F4: 'd', F6: 'q', F9: 'c', F12: 's' });
const installed = new WeakSet();

export function nativeSheetCommand(event) {
  if (event.defaultPrevented || event.isComposing ||
      event.altKey || event.ctrlKey || event.shiftKey || event.metaKey) return null;
  return commandKeys[event.key] ?? null;
}

export function installNativeSheetKeys(doc = document) {
  if (installed.has(doc)) return;
  installed.add(doc);
  const rangeBody = doc.querySelector('#request-list, #document-list');
  if (rangeBody) installGridRangeCopy(rangeBody.closest('table'), rangeBody);
  doc.addEventListener('keydown', event => {
    const command = nativeSheetCommand(event);
    // A popup owns its own function keys; never dispatch to the sheet behind it.
    if (!command || doc.querySelector('dialog[open]') ||
        event.target?.closest?.('[role="menu"],.kdt-menubar,.module-menu,.menubar')) return;
    const button = [...doc.querySelectorAll('.toolbar button[accesskey]')].find(item =>
      item.getAttribute('accesskey')?.toLowerCase() === command &&
      !item.disabled && !item.closest('[hidden],[inert]') && item.getClientRects().length);
    if (!button) return;
    event.preventDefault();
    button.click();
  });
}

const editable = 'input, select, textarea, button, a[href], [contenteditable]:not([contenteditable="false"])';
const instructions = 'Ctrl+드래그로 셀 범위를 선택하고 Ctrl+C로 복사합니다.';

function clipboardField(cell) {
  if (!cell.getClientRects().length || getComputedStyle(cell).visibility !== 'visible') return '';
  const value = cell.innerText;
  return /[\t\r\n"]/.test(value) ? '"' + value.replaceAll('"', '""') + '"' : value;
}

// Work with the displayed cells. The existing whole-grid export has its own
// column mapping, paging, and copy preferences.
function installGridRangeCopy(table, body) {
  let pointerId = null;
  let anchor;
  let end;
  let highlighted = [];
  let suppressClick = false;
  if (!table.hasAttribute('tabindex')) table.tabIndex = -1;
  if (!table.hasAttribute('title')) table.title = instructions;
  table.setAttribute('aria-description', instructions);

  function clear() {
    for (const cell of highlighted) cell.removeAttribute('data-copy-selected');
    highlighted = [];
    anchor = end = null;
    if (pointerId !== null && table.hasPointerCapture(pointerId)) table.releasePointerCapture(pointerId);
    pointerId = null;
  }

  function getCell(target) {
    const cell = target?.closest('td');
    return cell?.parentElement.parentElement === body &&
      cell.parentElement.hasAttribute('data-index') && !target.closest(editable) ? cell : null;
  }

  function selectedRows() {
    if (!anchor || !end || !body.contains(anchor) || !body.contains(end)) return [];
    const top = Math.min(anchor.parentElement.sectionRowIndex, end.parentElement.sectionRowIndex);
    const bottom = Math.max(anchor.parentElement.sectionRowIndex, end.parentElement.sectionRowIndex);
    const left = Math.min(anchor.cellIndex, end.cellIndex);
    const right = Math.max(anchor.cellIndex, end.cellIndex);
    return Array.from(body.rows).slice(top, bottom + 1).map(row => Array.from(row.cells).slice(left, right + 1));
  }

  function mark(target) {
    end = target;
    for (const cell of highlighted) cell.removeAttribute('data-copy-selected');
    highlighted = selectedRows().flat();
    for (const cell of highlighted) cell.setAttribute('data-copy-selected', '');
  }

  table.ownerDocument.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    suppressClick = false;
    clear();
    const target = getCell(event.target);
    if (!event.ctrlKey || event.pointerType !== 'mouse' || !target) return;
    event.preventDefault();
    table.focus({ preventScroll: true });
    table.ownerDocument.getSelection()?.removeAllRanges();
    table.setPointerCapture(event.pointerId);
    pointerId = event.pointerId;
    suppressClick = true;
    anchor = target;
    mark(target);
  }, true);
  table.addEventListener('pointermove', event => {
    if (event.pointerId !== pointerId) return;
    const target = getCell(table.ownerDocument.elementFromPoint(event.clientX, event.clientY));
    if (target && target !== end) mark(target);
  });
  table.addEventListener('lostpointercapture', event => {
    if (event.pointerId === pointerId) pointerId = null;
  });
  table.addEventListener('pointercancel', event => {
    if (event.pointerId === pointerId) clear();
  });
  table.addEventListener('click', event => {
    if (event.detail && suppressClick) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
    suppressClick = false;
  }, true);
  table.addEventListener('focusout', clear);
  table.addEventListener('keydown', event => {
    if (event.key === 'Escape') clear();
  });
  table.addEventListener('copy', event => {
    if (event.target !== table || !event.clipboardData || table.ownerDocument.getSelection()?.type === 'Range') return;
    const rows = selectedRows();
    if (!rows.length) return;
    const text = rows.map(row => row.map(clipboardField).join('\t')).join('\r\n');
    event.clipboardData.setData('text/plain', text);
    event.preventDefault();
  });
}
