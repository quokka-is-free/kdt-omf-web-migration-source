export function sheetTarget(value, { origin, allowedPages }) {
  try {
    const url = new URL(value, origin);
    if (url.origin !== origin || !allowedPages.includes(url.pathname) || !/^\/lab(?:\/[a-z0-9]+)?$/.test(url.pathname) ||
        ['/lab/home', '/lab/login'].includes(url.pathname)) return null;
    url.searchParams.delete('_kdtSheet');
    return { key: url.pathname, path: url.pathname + url.search };
  } catch { return null; }
}

export function createSheetRegistry() {
  const sheets = new Map(); let sequence = 0, active;
  return {
    get active() { return active; },
    get size() { return sheets.size; },
    list: () => [...sheets.values()].sort((a,b) => a.order-b.order),
    get: key => sheets.get(key),
    open(target, label) {
      let sheet = sheets.get(target.key);
      const created = !sheet;
      if (!sheet) { sheet = { ...target, label, order: ++sequence }; sheets.set(sheet.key, sheet); }
      active = sheet.key; sheet.activated = ++sequence;
      return { sheet, created };
    },
    activate(key) { const sheet=sheets.get(key); if(!sheet)return false;active=key;sheet.activated=++sequence;return true; },
    remove(key) {
      sheets.delete(key);
      if (active === key) active = [...sheets.values()].sort((a,b) => b.activated-a.activated)[0]?.key;
    },
    clear() { sheets.clear(); active=undefined; },
  };
}

// OpenSheet appends the first nine sheets and then the native More Windows item.
export const sheetMenu = sheets => ({ visible: sheets.slice(0,9), more: sheets.length>9 });

// Verified source PC reference, not the web application's release version.
// uo_system.getAppINI -> [BITLIB Login] UPGRADE DATE, read 2026-11-18.
export const legacyAboutVersion='20230616114513';
export function legacyVersionCaption(value=legacyAboutVersion) {
  return /^\d{14}$/.test(value)?`Ver.${value.slice(0,4)}/${value.slice(4,6)}/${value.slice(6,8)} ${value.slice(8,10)}:${value.slice(10,12)}:${value.slice(12,14)}`:'';
}
