import { bindOrderCellSelection } from '/a110.mjs';

const byId = id => document.getElementById(id);
const queryForm = byId('a100-query');
const filters = byId('a100-filters');
const orderForm = byId('a100-order-form');
const sessionStatus = byId('a100-session-status');
const detailStatus = byId('a100-detail-status');
const historyStatus = byId('a100-history-status');
const results = byId('a100-orders-body');
const clearCellSelection = bindOrderCellSelection(byId('a100-orders'));
const resultStatus = byId('a100-result-status');
const historyBody = byId('a100-history-body');
const currentOrder = byId('a100-current');
const search = byId('a100-search');
const create = byId('a100-create');
const edit = byId('a100-edit');
const remove = byId('a100-delete');
const save = byId('a100-save');
const cancel = byId('a100-cancel');
const close = byId('a100-close');
const splitter = byId('a100-splitter');
const workspace = splitter.parentElement;
const previous = byId('a100-prev');
const next = byId('a100-next');
const pageLabel = byId('a100-page');
const pageSize = 100;
const numbers = new Intl.NumberFormat('ko-KR');
document.body.toggleAttribute('data-embedded', window.parent !== window);

const columns = [
  ['SUNO', '번호'], ['SU_SEQ', '차수'], ['SU_CD', '수주'], ['CUST_CD', '업체명'],
  ['PROD_CD', '사업명'], ['ITEM_NO', '품번'], ['ITEM_NM', '품명'], ['LOT', 'LOT명'],
  ['SU_QTY', '수량'], ['MONEY_CD', '단위'], ['SU_PRICE', '단가'], ['SU_TOT_PRICE', '총금액'],
  ['SU_INCH', '담당자'], ['CONT_CD', '발주'], ['SU_DATE', '수주일자'], ['DELIV_DATE', '원납기일'],
  ['DELIV_DATE1', '납기미정'], ['SU_MODI_DATE', '변경납기일'], ['SU_REAL_DATE', '실납기일'],
  ['CONT_NO', '계약번호'], ['SU_DESC', '적요'], ['REG_USERID', '등록자'], ['REG_DATE', '등록일'],
  ['MOD_USERID', '수정자'], ['MOD_DATE', '수정일'],
];
const historyColumns = [
  ['SU_SEQ', '차수'], ['DELIV_DATE', '원납기일'], ['SU_MODI_DATE', '변경납기일'], ['SU_REAL_DATE', '실납기일'],
  ['SU_DESC', '적요'], ['SU_QTY', '수량'], ['SU_PRICE', '단가'], ['SU_TOT_PRICE', '총금액'], ['REG_DATE', '일자'],
];
const formFields = {
  orderType: 'SU_CD', customer: 'CUST_CD', product: 'PROD_CD', itemNo: 'ITEM_NO', itemName: 'ITEM_NM',
  lot: 'LOT', quantity: 'SU_QTY', currency: 'MONEY_CD', unitPrice: 'SU_PRICE', contact: 'SU_INCH',
  contractType: 'CONT_CD', orderDate: 'SU_DATE', deliveryDate: 'DELIV_DATE', changedDeliveryDate: 'SU_MODI_DATE',
  actualDeliveryDate: 'SU_REAL_DATE', contractNo: 'CONT_NO', description: 'SU_DESC',
};
const optionFields = {
  customer: 'customers', product: 'products', currency: 'currencies', orderType: 'orderTypes', contractType: 'contractTypes',
};
const optionColumns = Object.fromEntries(Object.entries(optionFields).map(([field, optionList]) => [formFields[field], optionList]));
const dates = new Set(['SU_DATE', 'DELIV_DATE', 'SU_MODI_DATE', 'SU_REAL_DATE']);
const quantities = new Set(['SU_QTY', 'SU_PRICE', 'SU_TOT_PRICE']);
const protectedDates = new Set(['orderDate', 'deliveryDate']);
const copiedOnCreate = new Set(['orderType', 'customer', 'product', 'itemNo', 'itemName', 'currency', 'contractType']);
const historyFields = [
  'SU_INCH', 'SU_QTY', 'MONEY_CD', 'SU_PRICE', 'SU_TOT_PRICE', 'DELIV_DATE', 'SU_MODI_DATE', 'SU_REAL_DATE', 'SU_DESC',
];
const state = {
  options: null, authenticated: false, mode: 'view', detailRequest: null, listRequest: null, saving: false,
  criteria: null, offset: 0, total: 0, length: 0, order: null, canEdit: false, canDelete: false, activeRow: null,
  historyView: false, editMode: null, filtersMode: '2', dateRanges: new Map(),
};
if (window.parent !== window) {
  window.__omfWindowChild = Object.freeze({
    canClose: () => !state.saving,
    hasPendingChanges: () => state.mode !== 'view',
  });
}

function heading(id, fields) {
  for (const [, label] of fields) {
    const headingCell = document.createElement('th');
    headingCell.scope = 'col';
    headingCell.textContent = label;
    byId(id).append(headingCell);
  }
}

heading('a100-order-head', columns);
heading('a100-history-head', historyColumns);

function setDetailStatus(message, error = false) {
  detailStatus.textContent = message;
  detailStatus.dataset.error = String(error);
}

function unavailableInEdit(name) {
  return state.mode === 'edit' && (state.editMode === 'delivery-date' ? name !== 'changedDeliveryDate' : protectedDates.has(name));
}

function synchronizeControls() {
  const editing = state.mode !== 'view';
  const waiting = state.saving || Boolean(state.listRequest) || Boolean(state.detailRequest);
  const ready = state.authenticated && Boolean(state.options);
  search.disabled = filters.disabled = !ready || editing || state.saving;
  create.disabled = !ready || editing || waiting || state.options.canCreate === false;
  edit.disabled = !ready || editing || waiting || !state.canEdit || state.historyView;
  remove.disabled = !ready || editing || waiting || !state.canDelete || state.historyView;
  save.disabled = !ready || !editing || state.saving;
  cancel.disabled = !editing || state.saving;
  close.disabled = state.saving;
  previous.disabled = !ready || editing || waiting || state.offset === 0;
  next.disabled = !ready || editing || waiting || state.offset + state.length >= state.total;
  byId('a100-list').setAttribute('aria-busy', String(Boolean(state.listRequest)));
  currentOrder.hidden = !state.historyView;
  currentOrder.disabled = editing || waiting;
  for (const name of Object.keys(formFields)) {
    const input = orderForm.elements[name];
    const locked = !editing || state.saving || unavailableInEdit(name);
    if (input instanceof HTMLSelectElement) input.disabled = locked;
    else {
      input.readOnly = locked;
      input.tabIndex = locked ? -1 : 0;
    }
  }
  results.querySelectorAll('button').forEach(button => { button.disabled = !ready || editing || state.saving; });
  historyBody.querySelectorAll('button').forEach(button => { button.disabled = !ready || editing || state.saving; });
}

function asText(value) {
  return value == null ? '' : String(value);
}

function isoDate(value) {
  const raw = asText(value);
  const day = /^\d{8}$/.test(raw) ? `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6)}` : raw;
  if (!/^\d{4}-\d\d-\d\d$/.test(day) || day.startsWith('0000')) return '';
  const parsed = new Date(`${day}T00:00:00.000Z`);
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === day ? day : '';
}

function displayDate(value) {
  return isoDate(value) || asText(value);
}

function isDeliveryUnknown(order) {
  return Boolean(order.SU_DATE && order.SU_DATE === order.DELIV_DATE && !order.SU_MODI_DATE && !order.SU_REAL_DATE);
}

function displayValue(order, key) {
  const value = order[key];
  if (dates.has(key)) return displayDate(value);
  if (quantities.has(key) && value != null && value !== '') return numbers.format(value);
  if (key === 'CUST_CD' && order.CUST_NM) return order.CUST_NM;
  if (key === 'PROD_CD' && order.PROD_NM) return order.PROD_NM;
  const option = state.options?.[optionColumns[key]]?.find(entry => entry.code === asText(value));
  return option?.label ?? asText(value);
}

function setOptions(select, entries, label) {
  select.replaceChildren(new Option(label, ''));
  for (const entry of entries) select.add(new Option(entry.label ?? entry.code, entry.code));
}

function setSelectValue(select, value) {
  for (const option of [...select.options]) {
    if (option.dataset.priorValue) option.remove();
  }
  if (value && !Array.from(select.options).some(option => option.value === value)) {
    const option = new Option(value, value);
    option.dataset.priorValue = 'true';
    select.add(option);
  }
  select.value = value;
}

function renderForm(order = {}) {
  const fields = orderForm.elements;
  fields.displayOrderNo.value = asText(order.SUNO);
  fields.displaySequence.value = asText(order.SU_SEQ);
  fields.registrationUser.value = asText(order.REG_USERID);
  fields.registrationDate.value = asText(order.REG_DATE);
  fields.modificationUser.value = asText(order.MOD_USERID);
  fields.modificationDate.value = asText(order.MOD_DATE);

  for (const [name, column] of Object.entries(formFields)) {
    const input = fields[name];
    const value = asText(order[column]);
    if (input instanceof HTMLSelectElement) setSelectValue(input, value);
    else if (dates.has(column)) {
      const day = isoDate(value);
      input.type = value && !day && state.mode === 'view' ? 'text' : 'date';
      input.value = input.type === 'date' ? day : value;
      input.title = value && !day ? `저장값 ${value}` : '';
    } else input.value = value;
  }
  byId('a100-total').value = displayValue(order, 'SU_TOT_PRICE');
  byId('a100-unknown-date').textContent = Object.hasOwn(order, 'DELIV_DATE1')
    ? asText(order.DELIV_DATE1) : (isDeliveryUnknown(order) ? '납기미정' : '');
}

function updateCalculatedFields() {
  const fields = orderForm.elements;
  const quantity = fields.quantity.value;
  const unitPrice = fields.unitPrice.value;
  const total = Number(quantity) * Number(unitPrice);
  byId('a100-total').value = quantity && unitPrice && Number.isFinite(total) ? numbers.format(total) : '';
  const pending = fields.orderDate.value && fields.orderDate.value === fields.deliveryDate.value &&
    !fields.changedDeliveryDate.value && !fields.actualDeliveryDate.value;
  byId('a100-unknown-date').textContent = pending ? '납기미정' : '';
}

function closeSession() {
  state.authenticated = false;
  sessionStatus.textContent = '접속이 만료됐습니다. 새 접속 링크를 열어 주세요.';
  synchronizeControls();
}

async function readResponse(path, options) {
  const response = await fetch(path, { cache: 'no-store', ...options });
  const body = await response.json().catch(() => null);
  if (response.status === 401) closeSession();
  if (!response.ok || !body) {
    throw new Error(body?.error ?? (response.status === 401 ? '접속이 만료됐습니다.' : '격리 DB 요청을 처리하지 못했습니다.'));
  }
  return body;
}

function requestError(error) {
  return error instanceof TypeError ? '서버에 연결할 수 없습니다.' : error.message;
}

function linkButton(text, label, handler) {
  const button = document.createElement('button');
  button.className = 'a110-open-order a100-open-order';
  button.type = 'button';
  button.textContent = text;
  button.setAttribute('aria-label', label);
  button.addEventListener('click', handler);
  return button;
}

function showHistoryVersion(snapshot) {
  if (!state.order || state.mode !== 'view' || state.saving || state.detailRequest) return;
  state.historyView = true;
  const shown = { ...state.order };
  for (const field of historyFields) {
    if (Object.hasOwn(snapshot, field)) shown[field] = snapshot[field];
  }
  delete shown.DELIV_DATE1;
  renderForm(shown);
  setDetailStatus(`${snapshot.SU_SEQ}차 변경 전 자료입니다.`);
  synchronizeControls();
}

function renderHistory(entries) {
  for (const entry of entries) {
    const row = historyBody.insertRow();
    row.dataset.sequence = asText(entry.SU_SEQ);
    row.addEventListener('dblclick', () => showHistoryVersion(entry));
    for (const [field] of historyColumns) {
      const cell = row.insertCell();
      cell.dataset.field = field;
      if (quantities.has(field)) cell.dataset.number = '';
      if (field === 'SU_SEQ') cell.append(linkButton(asText(entry.SU_SEQ), `${entry.SU_SEQ}차 변경 전 자료`, () => showHistoryVersion(entry)));
      else cell.textContent = displayValue(entry, field);
    }
  }
  historyStatus.textContent = entries.length ? `변경이력 ${numbers.format(entries.length)}건` : '변경이력이 없습니다.';
}

function selectListRow(row) {
  if (state.activeRow) {
    delete state.activeRow.dataset.selected;
    state.activeRow.querySelector('button')?.removeAttribute('aria-current');
  }
  state.activeRow = row ?? null;
  if (row) {
    row.dataset.selected = 'true';
    row.querySelector('button')?.setAttribute('aria-current', 'true');
  }
}

function clearDetail(message) {
  state.detailRequest?.abort();
  state.detailRequest = null;
  state.order = null;
  state.canEdit = false;
  state.canDelete = false;
  state.editMode = null;
  state.historyView = false;
  selectListRow(null);
  renderForm();
  setDetailStatus(message);
  historyBody.replaceChildren();
  historyStatus.textContent = '';
}

function showLoadedOrder(response, savedMessage) {
  state.order = response.order;
  state.canEdit = response.canEdit === true;
  state.editMode = response.editMode === 'delivery-date' ? 'delivery-date' : null;
  state.canDelete = state.editMode !== 'delivery-date' && (response.canDelete ?? response.canEdit) === true;
  renderForm(state.order);
  renderHistory(response.history);
  setDetailStatus(savedMessage || (state.canEdit ? '' : '등록한 사용자만 이 수주를 수정할 수 있습니다.'));
}

async function loadDetail(orderNo, sequence, row, savedMessage = '') {
  if (state.mode !== 'view') return;
  clearDetail('상세정보를 조회하고 있습니다.');
  selectListRow(row);
  const request = new AbortController();
  state.detailRequest = request;
  synchronizeControls();
  try {
    const query = new URLSearchParams({ orderNo, sequence });
    const response = await readResponse('/api/a100/detail?' + query, { signal: request.signal });
    if (request.signal.aborted) return;
    if (!response.order || !Array.isArray(response.history) || asText(response.order.SUNO) !== orderNo ||
        asText(response.order.SU_SEQ).padStart(2, '0') !== sequence.padStart(2, '0')) {
      throw new Error('선택한 수주를 찾을 수 없습니다.');
    }
    showLoadedOrder(response, savedMessage);
  } catch (error) {
    if (!request.signal.aborted) setDetailStatus(requestError(error), true);
  } finally {
    if (state.detailRequest === request) {
      state.detailRequest = null;
      synchronizeControls();
    }
  }
}

function resultRow(order) {
  const row = document.createElement('tr');
  row.dataset.orderNo = asText(order.SUNO);
  row.dataset.sequence = asText(order.SU_SEQ);
  const select = () => loadDetail(row.dataset.orderNo, row.dataset.sequence, row);
  row.addEventListener('click', event => {
    const selection = window.getSelection();
    if (event.detail && selection?.type === 'Range' && row.contains(selection.anchorNode)) return;
    if (!event.target.closest('button') && state.authenticated && !state.saving) void select();
  });
  for (const [field] of columns) {
    const cell = row.insertCell();
    cell.dataset.field = field;
    if (quantities.has(field)) cell.dataset.number = '';
    if (field === 'SUNO') cell.append(linkButton(row.dataset.orderNo, `수주 상세 ${row.dataset.orderNo} ${row.dataset.sequence}차`, select));
    else cell.textContent = displayValue(order, field);
  }
  return row;
}

function getCriteria() {
  const criteria = Object.fromEntries(['orderNo', 'from', 'to', 'dateMode', 'delivery', 'customer', 'product']
    .map(name => [name, queryForm.elements[name].value]));
  criteria.orderNo = criteria.orderNo.trim();
  return criteria;
}

async function loadList(criteria, offset = 0) {
  state.listRequest?.abort();
  const request = new AbortController();
  state.listRequest = request;
  state.total = state.length = state.offset = 0;
  clearDetail('수주를 선택하거나 입력을 눌러 주세요.');
  clearCellSelection();
  results.replaceChildren();
  pageLabel.textContent = '';
  resultStatus.textContent = '수주목록을 조회하고 있습니다.';
  synchronizeControls();
  let rows = [];
  try {
    const query = new URLSearchParams({ ...criteria, offset, limit: pageSize });
    const response = await readResponse('/api/a100?' + query, { signal: request.signal });
    if (request.signal.aborted) return;
    if (!Array.isArray(response.rows) || !Number.isSafeInteger(response.total) || !Number.isSafeInteger(response.offset)) {
      throw new Error('수주목록 응답을 확인할 수 없습니다.');
    }
    rows = response.rows.map(resultRow);
    results.replaceChildren(...rows);
    Object.assign(state, { criteria, offset: response.offset, total: response.total, length: rows.length });
    const page = Math.floor(response.offset / pageSize) + 1;
    const pages = Math.ceil(response.total / pageSize);
    pageLabel.textContent = pages ? `${page} / ${pages}` : '';
    resultStatus.textContent = rows.length
      ? `전체 ${numbers.format(response.total)}건 중 ${numbers.format(response.offset + 1)}–${numbers.format(response.offset + rows.length)}건`
      : '조회 조건에 맞는 수주가 없습니다.';
  } catch (error) {
    if (request.signal.aborted) return;
    resultStatus.textContent = requestError(error);
  } finally {
    if (state.listRequest === request) {
      state.listRequest = null;
      synchronizeControls();
    }
  }
  if (rows.length) {
    await loadDetail(rows[0].dataset.orderNo, rows[0].dataset.sequence, rows[0]);
  }
}

function startCreate() {
  if (create.disabled) return;
  state.mode = 'new';
  state.historyView = false;
  const draft = { MONEY_CD: '001' };
  if (state.order) {
    for (const field of copiedOnCreate) draft[formFields[field]] = state.order[formFields[field]];
    draft.SU_DATE = state.options.today;
  }
  renderForm(draft);
  setDetailStatus('신규 수주를 입력하고 저장해 주세요.');
  synchronizeControls();
  orderForm.elements.orderType.focus();
}

function startEdit() {
  if (edit.disabled) return;
  state.mode = 'edit';
  renderForm(state.order);
  setDetailStatus(state.editMode === 'delivery-date' ? '변경납기일을 입력하고 저장해 주세요.' : '수주를 수정하고 저장해 주세요.');
  synchronizeControls();
  orderForm.elements.changedDeliveryDate.focus();
}

function returnToView() {
  state.mode = 'view';
  state.historyView = false;
  renderForm(state.order ?? {});
  setDetailStatus(state.order ? '' : '수주를 선택하거나 입력을 눌러 주세요.');
  synchronizeControls();
}

function editorValues() {
  const fields = orderForm.elements;
  const values = {};
  for (const [name, column] of Object.entries(formFields)) {
    const value = fields[name].value.trim();
    if (state.mode === 'edit') {
      if (unavailableInEdit(name)) continue;
      const original = asText(state.order[column]);
      if (dates.has(column) ? value === isoDate(original) : value === original) continue;
    }
    values[name] = value;
  }
  return values;
}

function writeOptions(method, values) {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(values) };
}

async function saveOrder() {
  const editing = state.mode === 'edit';
  const values = editorValues();
  if (editing) {
    if (!Object.keys(values).length) {
      setDetailStatus('변경된 자료가 없습니다.');
      return;
    }
    values.orderNo = asText(state.order.SUNO);
    values.sequence = asText(state.order.SU_SEQ);
  }
  state.saving = true;
  synchronizeControls();
  setDetailStatus('수주를 저장하고 있습니다.');
  try {
    const options = writeOptions(editing ? 'PATCH' : 'POST', values);
    options.headers.Prefer = 'return=representation';
    const response = await readResponse('/api/a100', options);
    const orderNo = asText(response.orderNo ?? response.order?.SUNO);
    const sequence = asText(response.sequence ?? response.order?.SU_SEQ);
    if (!orderNo || !sequence) throw new Error('저장된 수주번호를 확인할 수 없습니다.');
    state.mode = 'view';
    const oldRow = [...results.rows].find(entry => entry.dataset.orderNo === orderNo);
    const row = response.order ? resultRow(response.order) : oldRow;
    if (row && row !== oldRow) {
      if (oldRow) oldRow.replaceWith(row);
      else results.prepend(row);
    }
    if (!editing) resultStatus.textContent = '등록한 수주를 목록에 반영했습니다.';
    if (Array.isArray(response.detail?.history) && asText(response.order?.SUNO) === orderNo &&
        asText(response.order.SU_SEQ).padStart(2, '0') === sequence.padStart(2, '0')) {
      state.historyView = false;
      selectListRow(row);
      showLoadedOrder({ ...response.detail, order: response.order }, '수주를 저장했습니다.');
    } else {
      await loadDetail(orderNo, sequence, row, '수주를 저장했습니다.');
    }
  } catch (error) {
    setDetailStatus(requestError(error), true);
  } finally {
    state.saving = false;
    synchronizeControls();
  }
}

async function deleteOrder() {
  if (remove.disabled) return;
  const orderNo = asText(state.order.SUNO);
  if (!window.confirm(`${orderNo} 수주를 삭제하시겠습니까?`)) return;
  state.saving = true;
  synchronizeControls();
  setDetailStatus('수주를 삭제하고 있습니다.');
  try {
    await readResponse('/api/a100', writeOptions('DELETE', { orderNo, sequence: asText(state.order.SU_SEQ) }));
    await loadList(state.criteria ?? getCriteria());
    setDetailStatus('수주를 삭제했습니다.');
  } catch (error) {
    setDetailStatus(requestError(error), true);
  } finally {
    state.saving = false;
    synchronizeControls();
  }
}

function setFilterDates(mode) {
  state.dateRanges.set(state.filtersMode, [queryForm.elements.from.value, queryForm.elements.to.value]);
  const range = state.dateRanges.get(mode);
  if (range) [queryForm.elements.from.value, queryForm.elements.to.value] = range;
  state.filtersMode = mode;
  byId('a100-date-label').textContent = mode === '1' ? '수주일' : '납기일';
}

queryForm.addEventListener('submit', event => {
  event.preventDefault();
  if (search.disabled) return;
  const criteria = getCriteria();
  if (criteria.from > criteria.to) {
    resultStatus.textContent = '시작일은 종료일보다 늦을 수 없습니다.';
    return;
  }
  void loadList(criteria);
});
queryForm.elements.dateMode.addEventListener('change', event => setFilterDates(event.target.value));
previous.addEventListener('click', () => loadList(state.criteria, state.offset - pageSize));
next.addEventListener('click', () => loadList(state.criteria, state.offset + pageSize));
create.addEventListener('click', startCreate);
edit.addEventListener('click', startEdit);
remove.addEventListener('click', deleteOrder);
cancel.addEventListener('click', returnToView);
close.addEventListener('click', () => {
  if (state.saving) return;
  if (window.parent !== window) {
    window.parent.postMessage({ type: 'omf.close-screen' }, location.origin);
    return;
  }
  if (state.mode === 'view' || window.confirm('편집 중인 내용을 취소하고 닫으시겠습니까?')) location.assign('/omf');
});
currentOrder.addEventListener('click', returnToView);
orderForm.addEventListener('input', updateCalculatedFields);
orderForm.addEventListener('submit', event => {
  event.preventDefault();
  if (!save.disabled) void saveOrder();
});

function resizeDetail(percent) {
  const width = Math.round(Math.max(24, Math.min(64, percent)));
  workspace.style.setProperty('--a100-detail-width', `${width}%`);
  splitter.setAttribute('aria-valuenow', width);
}

let dragStart;
splitter.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0) return;
  const bounds = workspace.getBoundingClientRect();
  const rail = splitter.getBoundingClientRect();
  dragStart = { x: event.clientX, startPercent: (rail.left + rail.width / 2 - bounds.left) * 100 / bounds.width };
  splitter.setPointerCapture(event.pointerId);
});
splitter.addEventListener('pointermove', event => {
  if (!splitter.hasPointerCapture(event.pointerId)) return;
  resizeDetail(dragStart.startPercent + (event.clientX - dragStart.x) * 100 / workspace.clientWidth);
});
splitter.addEventListener('keydown', event => {
  const width = Number(splitter.getAttribute('aria-valuenow'));
  const sizes = { ArrowLeft: width - 2, ArrowRight: width + 2, Home: 24, End: 64 };
  if (!Object.hasOwn(sizes, event.key)) return;
  event.preventDefault();
  resizeDetail(sizes[event.key]);
});

async function openSession() {
  const ticket = new URLSearchParams(location.hash.slice(1)).get('ticket');
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  sessionStatus.textContent = '접속을 확인하고 있습니다.';
  try {
    if (/^(?:[a-f0-9]{48}|[a-f0-9]{64})$/.test(ticket ?? '')) {
      await readResponse('/api/session', writeOptions('POST', { ticket }));
    }
    const session = await readResponse('/api/session');
    if (session.authenticated !== true) {
      sessionStatus.textContent = '접속 링크를 열어 주세요.';
      return;
    }
    state.authenticated = true;
    byId('a100-home-link').hidden = session.suite !== true;
    close.hidden = session.suite !== true;
    const options = await readResponse('/api/a100/options');
    const today = isoDate(options.today);
    if (!today || Object.values(optionFields).some(key => !Array.isArray(options[key]))) {
      throw new Error('수주관리 입력 항목을 확인할 수 없습니다.');
    }
    state.options = options;
    for (const [name, key] of Object.entries(optionFields)) setOptions(orderForm.elements[name], options[key], '');
    setOptions(queryForm.elements.customer, options.customers, '전체');
    setOptions(queryForm.elements.product, options.products, '전체');
    const year = today.slice(0, 4);
    queryForm.elements.from.value = `${year}-01-01`;
    queryForm.elements.to.value = `${year}-12-31`;
    state.dateRanges.set('1', [queryForm.elements.from.value, queryForm.elements.to.value]);
    sessionStatus.textContent = '';
    synchronizeControls();
  } catch (error) {
    sessionStatus.textContent = requestError(error);
  }
}

void openSession();
