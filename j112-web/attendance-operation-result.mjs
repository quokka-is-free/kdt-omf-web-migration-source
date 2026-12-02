export function attendanceCount(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value.toLocaleString('ko-KR') + '건' : '';
}

export function attendanceFailureTitle(operation, outcome) {
  if (outcome === 'empty') return `${operation} 대상 없음`;
  if (outcome === 'partial') return `${operation} 일부 처리 확인 필요`;
  if (outcome === 'unknown') return `${operation} 결과 확인 필요`;
  return `${operation} 미완료`;
}

export function showAttendanceResult({ title, context, message, details = [] }) {
  const make = (tag, className, text) => {
    const element = document.createElement(tag);
    element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  };
  const dialog = make('dialog', 'legacy-dialog');
  dialog.id = 'attendance-result-dialog';
  dialog.setAttribute('role', 'alertdialog');
  dialog.setAttribute('aria-labelledby', 'attendance-result-title');
  dialog.setAttribute('aria-describedby', 'attendance-result-message');
  const header = make('header', 'dialog-title', title);
  header.id = 'attendance-result-title';
  const body = make('div', 'dialog-body');
  if (context) body.append(make('p', '', context));
  const summary = make('p', '', message);
  summary.id = 'attendance-result-message';
  body.append(summary);
  if (details.length) {
    const list = make('ul', '');
    list.style.maxBlockSize = '35vh';
    list.style.overflowY = 'auto';
    list.append(...details.map(detail => make('li', '', detail)));
    body.append(list);
  }
  const form = make('form', 'dialog-actions');
  form.method = 'dialog';
  const okay = make('button', '', '확인');
  okay.type = 'submit';
  okay.autofocus = true;
  form.append(okay);
  body.append(form);
  dialog.append(header, body);
  document.body.append(dialog);
  return new Promise(resolve => {
    dialog.addEventListener('close', () => { dialog.remove(); resolve(); }, { once: true });
    dialog.showModal();
  });
}
