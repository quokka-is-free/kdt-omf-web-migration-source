const byId = id => document.getElementById(id);
const queryForm = byId('a110-query');
const fields = byId('a110-filters');
const search = queryForm?.querySelector('button[type="submit"]');
const sessionStatus = byId('a110-session-status');
const results = byId('a110-orders-body');
const clearCellSelection = queryForm ? bindOrderCellSelection(byId('a110-orders')) : null;
const resultStatus = byId('a110-result-status');
const previous = byId('a110-prev');
const next = byId('a110-next');
const pageLabel = byId('a110-page');
const detailDates = byId('a110-detail-dates');
const detailValues = byId('a110-detail-values');
const detailStatus = byId('a110-detail-status');
const historyBody = byId('a110-history-body');
const historyStatus = byId('a110-history-status');
const detailPanel = byId('a110-detail');
const close = byId('a110-close');
const pageSize = 100;
const numbers = new Intl.NumberFormat('ko-KR');

const deliveryDates = [
  ['DELIV_DATE', '원납기일'], ['SU_MODI_DATE', '변경납기일'], ['SU_REAL_DATE', '실제납품일'],
];
const columns = [
  ['SUNO', '번호'], ['SU_SEQ', '차수'], ['SU_DATE', '수주일'], ['DELIV_DATE', '원납기일'],
  ['SU_MODI_DATE', '변경일자'], ['SU_REAL_DATE', '실제납품일'], ['CUST_CD', '업체명'],
  ['PROD_CD', '제품명'], ['ITEM_NO', '품번'], ['ITEM_NM', '품명'], ['CONT_NO', '계약번호'],
  ['SU_QTY', '수량'], ['SU_CD', '수주'], ['SU_DESC', '적요'], ['MOD_DATE', '등록/수정일자'],
  ['D_DAY', '납기일수'], ['LOT', 'LOT'], ['CONT_CD', '계약 구분'], ['DELIVERY_STATE', '납기 상태'],
];
const dateFields = new Set(deliveryDates.map(([key]) => key));
const deliveryLabels = new Map([
  ['N', '납기 미경과'], ['Y', '납기 경과'],
  ['UNKNOWN', '납기일 미입력'], ['INVALID', '납기일 오류'],
]);
const state = {
  criteria: null, offset: 0, total: 0, length: 0,
  listRequest: null, detailRequest: null, selected: null,
};

function initializeQueryForm() {
  const dateBits = Object.fromEntries(new Intl.DateTimeFormat('en', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts().filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
  document.body.toggleAttribute('data-embedded', window.parent !== window);
  queryForm.elements.from.value = `${dateBits.year}-${dateBits.month}-01`;
  queryForm.elements.to.value = `${dateBits.year}-${dateBits.month}-${dateBits.day}`;
  for (const [key, label] of columns) {
    const title = document.createElement('th');
    title.scope = 'col';
    title.dataset.field = key;
    title.textContent = label;
    byId('a110-order-head').append(title);
  }
}

async function readResponse(url, options, allowMissing = false) {
  const response = await fetch(url, { cache: 'no-store', ...options });
  if (response.status === 401 || response.status === 403) {
    fields.disabled = search.disabled = previous.disabled = next.disabled = true;
    sessionStatus.textContent = '접속이 만료됐습니다. 새 접속 링크를 열어 주세요.';
    throw new Error('접속이 만료됐습니다.');
  }
  if (response.status === 400) {
    const body = await response.json();
    throw new Error(body.error ?? '조회 조건을 확인해 주세요.');
  }
  if (!response.ok && !(allowMissing && response.status === 404)) {
    throw new Error('격리 DB에서 자료를 조회하지 못했습니다.');
  }
  return response.json();
}

function displayValue(order, key) {
  if (key === 'DELIVERY_STATE') return deliveryLabels.get(order.deliveryState) ?? '';
  if (key === 'CUST_CD') return order.customerName ?? order.values.CUST_CD;
  if (key === 'PROD_CD') return order.productName ?? order.values.PROD_CD;
  const value = order.values[key];
  return typeof value === 'number' ? numbers.format(value) : value;
}

function clearDetail() {
  state.detailRequest?.abort();
  if (state.selected) {
    delete state.selected.dataset.selected;
    state.selected.querySelector('button').removeAttribute('aria-current');
  }
  state.selected = null;
  detailDates.replaceChildren();
  detailValues.replaceChildren();
  historyBody.replaceChildren();
  detailStatus.textContent = '목록에서 수주를 선택해 주세요.';
  historyStatus.textContent = '';
}

function deliveryStyle(element, order, key) {
  if (key === 'DELIVERY_STATE') element.dataset.dueState = order.deliveryState;
  if (key === 'D_DAY') element.dataset.dueBand = order.values.D_DAY_COLOR ?? '';
}

function resultRow(order) {
  const row = document.createElement('tr');
  row.dataset.orderNo = order.values.SUNO;
  row.dataset.sequence = order.values.SU_SEQ;
  for (const [key] of columns) {
    const cell = row.insertCell();
    cell.dataset.field = key;
    if (key === 'SUNO') {
      const button = document.createElement('button');
      button.className = 'a110-open-order';
      button.type = 'button';
      button.textContent = order.values.SUNO;
      button.setAttribute('aria-label', `수주 상세 ${order.values.SUNO} ${order.values.SU_SEQ}차`);
      button.addEventListener('click', () => {
        detailPanel.open = true;
        void loadDetail(order, row);
      });
      cell.append(button);
      continue;
    }
    cell.textContent = displayValue(order, key) ?? '';
    if (key === 'CUST_CD' || key === 'PROD_CD') cell.title = order.values[key] ?? '';
    deliveryStyle(cell, order, key);
  }
  row.addEventListener('click', event => {
    const selection = window.getSelection();
    if (event.detail && selection?.type === 'Range' && row.contains(selection.anchorNode)) return;
    if (!event.target.closest('button')) void loadDetail(order, row);
  });
  row.addEventListener('keydown', event => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    const adjacent = event.key === 'ArrowUp' ? row.previousElementSibling : row.nextElementSibling;
    if (adjacent) {
      event.preventDefault();
      adjacent.querySelector('button').focus();
      adjacent.click();
    }
  });
  return row;
}

function renderPages() {
  const count = Math.ceil(state.total / pageSize);
  const page = Math.floor(state.offset / pageSize) + 1;
  pageLabel.textContent = count ? `${page} / ${count}` : '';
  const disabled = Boolean(state.listRequest) || search.disabled;
  previous.disabled = disabled || state.offset === 0;
  next.disabled = disabled || state.offset + state.length >= state.total;
}

function renderResultPosition() {
  if (!state.length) {
    resultStatus.textContent = '조회 조건에 맞는 수주가 없습니다.';
    return;
  }
  const position = state.offset + (state.selected?.sectionRowIndex ?? 0) + 1;
  resultStatus.textContent = `[${numbers.format(position)}/${numbers.format(state.total)}]`;
}

async function loadList(criteria, offset = 0) {
  state.listRequest?.abort();
  const request = new AbortController();
  state.listRequest = request;
  clearDetail();
  clearCellSelection();
  results.replaceChildren();
  state.criteria = null;
  state.offset = 0;
  state.total = 0;
  state.length = 0;
  renderPages();
  resultStatus.textContent = '수주 목록을 조회하고 있습니다.';
  try {
    const params = new URLSearchParams({ ...criteria, offset, limit: pageSize });
    const response = await readResponse('/api/a110?' + params, { signal: request.signal });
    if (request.signal.aborted) return;
    if (!Array.isArray(response.rows) || !Number.isSafeInteger(response.total)) {
      throw new Error('수주 목록 응답을 확인할 수 없습니다.');
    }
    const rows = response.rows.map(resultRow);
    results.replaceChildren(...rows);
    Object.assign(state, { criteria, offset: response.offset, total: response.total, length: response.rows.length });
    renderResultPosition();
    if (rows.length) void loadDetail(response.rows[0], rows[0]);
  } catch (error) {
    if (request.signal.aborted) return;
    resultStatus.textContent = error instanceof TypeError ? '서버에 연결할 수 없습니다.' : error.message;
  } finally {
    if (state.listRequest === request) {
      state.listRequest = null;
      renderPages();
    }
  }
}

function detailField(order, key, label) {
  const item = document.createElement('div');
  const term = document.createElement('dt');
  const value = document.createElement('dd');
  term.textContent = label;
  value.dataset.field = key;
  if (key === 'CUST_CD' || key === 'PROD_CD') {
    const name = displayValue(order, key);
    const code = order.values[key];
    value.textContent = name && code && name !== code ? `${name} (${code})` : name ?? '';
  } else if (key === 'EFFECTIVE_DAY') {
    value.textContent = order.effectiveDay ?? '';
  } else if (dateFields.has(key)) {
    const day = order.values[key]?.trim();
    if (!day || day === '납기미정') {
      value.dataset.dueState = 'UNKNOWN';
      value.textContent = day || '미입력';
    } else if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || historyDate(day.replaceAll('-', '')).kind) {
      value.dataset.dueState = 'INVALID';
      value.textContent = `${day} (날짜 오류)`;
    } else {
      value.textContent = day;
    }
  } else {
    value.textContent = displayValue(order, key) ?? '';
  }
  if (key === 'SU_DESC') item.dataset.wide = '';
  deliveryStyle(value, order, key);
  item.append(term, value);
  return item;
}

function historyDate(rawDate) {
  const day = String(rawDate ?? '');
  if (!day) return { kind: 'UNKNOWN', label: deliveryLabels.get('UNKNOWN') };
  if (/^\d{8}$/.test(day)) {
    const formatted = `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6, 8)}`;
    const parsed = new Date(formatted + 'T00:00:00.000Z');
    if (Number.isFinite(parsed.getTime()) && !day.startsWith('0000') &&
        parsed.toISOString().slice(0, 10) === formatted) return { label: formatted };
  }
  return { kind: 'INVALID', label: `${day} (${deliveryLabels.get('INVALID')})` };
}

async function loadDetail(order, selected) {
  clearDetail();
  state.selected = selected;
  selected.dataset.selected = 'true';
  selected.querySelector('button').setAttribute('aria-current', 'true');
  renderResultPosition();
  const request = new AbortController();
  state.detailRequest = request;
  detailStatus.textContent = '수주 상세를 조회하고 있습니다.';
  historyStatus.textContent = '납기 변경 이력을 조회하고 있습니다.';
  try {
    const params = new URLSearchParams({
      orderNo: order.values.SUNO,
      sequence: order.values.SU_SEQ,
    });
    const response = await readResponse('/api/a110/detail?' + params, { signal: request.signal }, true);
    if (request.signal.aborted) return;
    if (response.order === null) {
      detailStatus.textContent = '선택한 수주를 찾을 수 없습니다.';
      historyStatus.textContent = '';
      return;
    }
    const detail = response.order;
    if (!detail?.values || !Array.isArray(response.history) ||
        String(detail.values.SUNO) !== params.get('orderNo') ||
        String(detail.values.SU_SEQ).padStart(2, '0') !== params.get('sequence').padStart(2, '0')) {
      throw new Error('선택한 수주의 응답을 확인할 수 없습니다.');
    }
    detailDates.replaceChildren(...deliveryDates.map(([key, label]) => detailField(detail, key, label)));
    detailValues.replaceChildren(...columns.filter(([key]) => !dateFields.has(key))
      .map(([key, label]) => detailField(detail, key, label)));
    if (detail.deliveryState === 'INVALID') {
      detailValues.append(detailField(detail, 'EFFECTIVE_DAY', '납기일 저장값'));
    }
    for (const change of response.history) {
      const line = historyBody.insertRow();
      line.insertCell().textContent = change.sequence;
      const day = line.insertCell();
      day.className = 'a110-history-day';
      day.dataset.rawDate = change.rawDate ?? '';
      const date = historyDate(change.rawDate);
      if (date.kind) day.dataset.dueState = date.kind;
      day.textContent = date.label;
    }
    historyStatus.textContent = response.history.length
      ? `납기 변경 이력 ${numbers.format(response.history.length)}건`
      : '납기 변경 이력이 없습니다.';
    detailStatus.textContent = '';
  } catch (error) {
    if (request.signal.aborted) return;
    detailStatus.textContent = error instanceof TypeError ? '서버에 연결할 수 없습니다.' : error.message;
    historyStatus.textContent = '';
  }
}

function bindQueryEvents() {
  queryForm.addEventListener('submit', event => {
    event.preventDefault();
    if (search.disabled) return;
    const criteria = Object.fromEntries(new FormData(queryForm));
    if (criteria.from > criteria.to) {
      resultStatus.textContent = '시작일은 종료일보다 늦을 수 없습니다.';
      return;
    }
    if (criteria.dateMode === '2' && criteria.delivery === 'UNKNOWN') {
      resultStatus.textContent = '납기일 미입력 건은 수주일 기준으로 조회해 주세요.';
      return;
    }
    criteria.customer = criteria.customer.trim();
    criteria.product = criteria.product.trim();
    void loadList(criteria);
  });
  previous.addEventListener('click', () => loadList(state.criteria, state.offset - pageSize));
  next.addEventListener('click', () => loadList(state.criteria, state.offset + pageSize));
  queryForm.elements.dateMode.addEventListener('change', () => {
    byId('a110-date-label').textContent = queryForm.elements.dateMode.value === '2' ? '납기일' : '수주일';
  });
  close.addEventListener('click', () => {
    if (window.parent !== window) window.parent.postMessage({ type: 'omf.close-screen' }, location.origin);
    else location.assign('/omf');
  });
}

function installLookup(name, options) {
  if (!Array.isArray(options) || !options.length) return;
  const input = queryForm.elements[name];
  if (input.value || document.activeElement === input) {
    const hints = document.createElement('datalist');
    hints.id = 'a110-options-' + name;
    for (const option of options) hints.append(new Option(option.label || option.code, option.code));
    input.after(hints);
    input.setAttribute('list', hints.id);
    return;
  }
  const list = document.createElement('select');
  list.name = name;
  list.append(new Option('전체', ''));
  for (const option of options) list.append(new Option(option.label || option.code, option.code));
  input.replaceWith(list);
}

async function openSession() {
  const ticket = new URLSearchParams(location.hash.slice(1)).get('ticket');
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  sessionStatus.textContent = '접속을 확인하고 있습니다.';
  try {
    if (/^(?:[a-f0-9]{48}|[a-f0-9]{64})$/.test(ticket ?? '')) {
      await readResponse('/api/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticket }),
      });
    }
    const response = await readResponse('/api/session');
    if (response.authenticated !== true) {
      sessionStatus.textContent = '접속 링크를 열어 주세요.';
      return;
    }
    byId('a110-omf-navigation').hidden = response.orderManagement !== true;
    byId('a110-home-link').hidden = response.suite !== true;
    close.hidden = response.suite !== true;
    fields.disabled = search.disabled = false;
    sessionStatus.textContent = '';
    if (response.orderManagement === true) {
      try {
        const lookup = await fetch('/api/a110/options', { cache: 'no-store' });
        if (lookup.ok) {
          const options = await lookup.json();
          installLookup('customer', options.customers);
          installLookup('product', options.products);
        }
      } catch {
        // Keep direct code lookup available if the optional reference list cannot load.
      }
    }
  } catch {
    sessionStatus.textContent = '접속을 확인하지 못했습니다. 새 접속 링크를 열어 주세요.';
  }
}

function clipboardField(cell) {
  const value = cell.textContent;
  return /[\t\r\n"]/.test(value) ? '"' + value.replaceAll('"', '""') + '"' : value;
}

export function bindOrderCellSelection(table) {
  const scroll = table.parentElement;
  const body = table.tBodies[0];
  const instructions = 'Ctrl+드래그로 셀 범위를 선택하고 Ctrl+C로 복사합니다.';
  scroll.title = instructions;
  scroll.setAttribute('aria-description', instructions);

  let anchor;
  let end;
  let pointerId;
  let suppressClick = false;
  let selectedRows = [];
  let frame = null;
  let pointerPoint;

  function removeHighlights() {
    for (const row of selectedRows) {
      for (const cell of row) delete cell.dataset.copySelected;
    }
  }

  function clear() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    removeHighlights();
    selectedRows = [];
    anchor = end = undefined;
    if (pointerId !== undefined && table.hasPointerCapture(pointerId)) table.releasePointerCapture(pointerId);
    pointerId = undefined;
  }

  function cellAt(target) {
    const cell = target?.closest('td');
    return cell?.parentElement.parentElement === body ? cell : null;
  }

  function selectThrough(cell) {
    if (cell === end) return;
    const firstRow = anchor.parentElement.sectionRowIndex;
    const lastRow = cell.parentElement.sectionRowIndex;
    const [top, bottom] = [Math.min(firstRow, lastRow), Math.max(firstRow, lastRow)];
    const [left, right] = [Math.min(anchor.cellIndex, cell.cellIndex), Math.max(anchor.cellIndex, cell.cellIndex)];
    const nextRows = Array.from(body.rows).slice(top, bottom + 1)
      .map(row => Array.from(row.cells).slice(left, right + 1));
    const previous = new Set(selectedRows.flat());
    const next = new Set(nextRows.flat());
    for (const selected of previous) if (!next.has(selected)) delete selected.dataset.copySelected;
    for (const selected of next) if (!previous.has(selected)) selected.dataset.copySelected = '';
    selectedRows = nextRows;
    end = cell;
  }

  function followPointer() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    if (pointerId === undefined) return;
    const cell = cellAt(document.elementFromPoint(...pointerPoint));
    if (cell) selectThrough(cell);
  }

  scroll.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    clear();
    suppressClick = false;
    const cell = cellAt(event.target);
    if (!event.ctrlKey || event.pointerType !== 'mouse' || !cell) return;
    event.preventDefault();
    scroll.focus({ preventScroll: true });
    window.getSelection()?.removeAllRanges();
    pointerId = event.pointerId;
    table.setPointerCapture(pointerId);
    suppressClick = true;
    anchor = cell;
    selectThrough(cell);
  });

  table.addEventListener('pointermove', event => {
    if (event.pointerId !== pointerId) return;
    pointerPoint = [event.clientX,event.clientY];
    if (frame === null) frame = requestAnimationFrame(followPointer);
  });
  table.addEventListener('pointerup', event => {
    if (event.pointerId !== pointerId) return;
    pointerPoint = [event.clientX,event.clientY];
    followPointer();
  });

  table.addEventListener('lostpointercapture', event => {
    if (event.pointerId === pointerId) pointerId = undefined;
  });
  table.addEventListener('pointercancel', event => {
    if (event.pointerId === pointerId) clear();
  });

  scroll.addEventListener('click', event => {
    if (!event.detail || !suppressClick) return;
    suppressClick = false;
    event.preventDefault();
    event.stopPropagation();
  }, true);
  scroll.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !anchor) return;
    event.preventDefault();
    event.stopPropagation();
    clear();
  });
  scroll.addEventListener('focusout', event => {
    if (!scroll.contains(event.relatedTarget)) clear();
  });
  scroll.addEventListener('copy', event => {
    if (event.target !== scroll || !anchor || !event.clipboardData || window.getSelection()?.type === 'Range') return;
    event.clipboardData.setData('text/plain', selectedRows.map(row => row.map(clipboardField).join('\t')).join('\r\n'));
    event.preventDefault();
  });

  return clear;
}

if (queryForm) {
  initializeQueryForm();
  bindQueryEvents();
  void openSession();
}
