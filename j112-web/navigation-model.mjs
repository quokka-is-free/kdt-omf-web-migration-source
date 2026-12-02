// Rebuild the KDT business menu from the same parent/sequence metadata as the native frame.
export function businessMenuTree(rows, pageForProgram) {
  if (!Array.isArray(rows)) return null;
  const byParent = new Map();
  const seen = new Set();
  for (const row of rows) {
    if (row?.id === 'A0000' && row.parentId === 'ROOT' && String(row.type) === '0') continue;
    if (!row || typeof row.id !== 'string' || typeof row.parentId !== 'string' ||
        (row.label != null && typeof row.label !== 'string') || !['1', '2', '3', '4'].includes(String(row.type)) || seen.has(row.id)) return null;
    seen.add(row.id);
    if (!byParent.has(row.parentId)) byParent.set(row.parentId, []);
    byParent.get(row.parentId).push(row);
  }
  const sequence = (row) => row.sequence == null ? Infinity : Number(row.sequence);
  for (const siblings of byParent.values()) siblings.sort((a, b) => sequence(a) - sequence(b));
  const caption = (label) => String(label ?? '').replaceAll('&&', '\u0001').replaceAll('&', '').replaceAll('\u0001', '&');
  const visiting = new Set();
  function children(parent, depth = 0) {
    if (visiting.has(parent) || depth > 100) throw new Error('Invalid menu hierarchy');
    visiting.add(parent);
    const items = [];
    for (const row of byParent.get(parent) ?? []) {
      if (String(row.type) === '2') { items.push(null); continue; }
      if (String(row.type) === '1') {
        const nested = children(row.id, depth + 1);
        if (nested.some(Boolean)) items.push([caption(row.label), nested]);
      } else {
        const page = pageForProgram(row.program);
        // Deferred upload and programs without a migrated web route stay out of this frame.
        if (page !== undefined) items.push([caption(row.label), page]);
      }
    }
    visiting.delete(parent);
    return items;
  }
  try { return children('A0000').filter(Boolean); } catch { return null; }
}
