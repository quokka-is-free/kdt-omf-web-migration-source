import { labFetch } from './lab-session.mjs';

export function mountWorkflowAlerts({ session, openRequest, root = document.getElementById('workflow-alerts') }) {
  if (!root || !session.allowedActions.includes('workflowAlerts')) return;

  const toggle = root.querySelector('button');
  const badge = root.querySelector('[data-alert-count]');
  const panel = root.querySelector('[data-alert-panel]');
  const list = root.querySelector('ul');
  const status = root.querySelector('[data-alert-status]');
  const toast = root.querySelector('[data-alert-toast]');
  const toastText = toast.querySelector('[role=status]');
  const storageKey = `kdt.workflowAlerts.read.${session.user.id}`;
  const clock = new Intl.DateTimeFormat('ko-KR',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Seoul'});
  let items = [], received = false, failed = false, requestPending = false, toastTimer;
  const read = new Set();
  const observed = new Set();

  function restoreRead() {
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey) || '[]');
      if (Array.isArray(stored)) for (const key of stored) if (typeof key === 'string') read.add(key);
    } catch {}
  }

  function setPanel(open) {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded',String(open));
    if (open) {
      toast.hidden = true;
      render();
      void refresh();
    }
  }

  function render() {
    const unseen = items.filter(item => !read.has(item.key)).length;
    badge.hidden = unseen === 0;
    badge.textContent = unseen > 99 ? '99+' : String(unseen);
    toggle.setAttribute('aria-label',unseen ? `업무 알림, 미확인 ${unseen}건` : '업무 알림');
    if (panel.hidden) return;
    status.textContent = failed ? '알림을 불러오지 못했습니다. 잠시 후 다시 확인해 주세요.' :
      received && items.length === 0 ? '처리할 업무 알림이 없습니다.' : received ? '' : '알림을 불러오는 중입니다.';

    const focused = document.activeElement?.dataset.alertKey;
    const entries = items.map(item => {
      const entry = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.alertKey = item.key;
      button.dataset.unread = String(!read.has(item.key));
      const when = new Date(item.createdAt);
      const time = Number.isFinite(when.getTime()) ? ` · ${clock.format(when)}` : '';
      button.textContent = `${item.title} · ${item.stage}${time}`;
      if (!read.has(item.key)) button.setAttribute('aria-label',`${button.textContent} · 미확인`);
      button.onclick = () => {
        if (!openRequest(item.path,item.title)) {
          status.textContent = '업무 화면에서 진행 중인 작업을 마친 뒤 다시 열어 주세요.';
          return;
        }
        restoreRead();
        read.add(item.key);
        try { localStorage.setItem(storageKey,JSON.stringify([...read].slice(-1000))); } catch {}
        setPanel(false);
        render();
      };
      entry.append(button);
      return entry;
    });
    list.replaceChildren(...entries);
    if (focused) list.querySelectorAll('button').forEach(button => { if (button.dataset.alertKey === focused) button.focus(); });
  }

  async function refresh() {
    if (requestPending || document.hidden) return;
    requestPending = true;
    try {
      const response = await labFetch('/api/lab/workflow-alerts',{ signal:AbortSignal.timeout(12000) });
      if (response.status === 401) {
        items = [];
        toast.hidden = root.hidden = true;
        return;
      }
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (!Array.isArray(result.items)) throw new Error();
      restoreRead();
      items = result.items;
      const fresh = items.filter(item => !read.has(item.key) && !observed.has(item.key));
      if (received && fresh.length && panel.hidden && !document.hidden) {
        clearTimeout(toastTimer);
        toastText.textContent = fresh.length === 1 ? `새 ${fresh[0].title}이 들어왔습니다.` : `새 업무 알림 ${fresh.length}건이 들어왔습니다.`;
        toast.hidden = false;
        toastTimer = setTimeout(() => { toast.hidden = true; },9000);
      }
      for (const item of items) observed.add(item.key);
      received = true;
      failed = false;
    } catch { failed = true; }
    finally { requestPending = false; render(); }
  }

  toggle.onclick = () => setPanel(panel.hidden);
  toast.querySelector('[data-alert-show]').onclick = () => { setPanel(true); toggle.focus(); };
  toast.querySelector('[data-alert-dismiss]').onclick = () => { toast.hidden = true; };
  root.addEventListener('keydown',event => {
    if (event.key === 'Escape' && !panel.hidden) { setPanel(false); toggle.focus(); }
  });
  document.addEventListener('pointerdown',event => { if (!root.contains(event.target) && !panel.hidden) setPanel(false); });
  document.addEventListener('visibilitychange',() => { if (!document.hidden) void refresh(); });
  window.addEventListener('storage',event => { if (event.key === storageKey) { restoreRead(); render(); } });
  setInterval(() => void refresh(),30000);
  root.hidden = false;
  void refresh();
}
