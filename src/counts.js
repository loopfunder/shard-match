// One count line for the archive. Founding plates are published restorations that are not
// desk tickets; the contributors' built number, the open number and the ticket total come
// only from the desk's public board read. Without that read, no open or ticket numbers.
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);

export function boardTotals(board) {
  const slug = board?.project?.slug ?? board?.project;
  const items = slug === undefined || slug === 'shard-match' ? board?.items : null;
  const counters = board?.counters;
  if (!Array.isArray(items) || !counters || !Number.isInteger(counters.open) || !Number.isInteger(counters.merged)) return null;
  return { ids: new Set(items.map(i => i?.item_id).filter(Boolean)), open: counters.open, merged: counters.merged, tickets: items.length };
}

export function archiveCounts(index, pieces, board) {
  const desk = boardTotals(board);
  const tickets = desk?.ids ?? new Set([...(index?.slots ?? []), ...(index?.briefs ?? [])].map(s => s.item_id));
  const founding = pieces.filter(p => !tickets.has(p.id)).length;
  const contributors = desk ? desk.merged : pieces.length - founding;
  return { founding, contributors, built: founding + contributors, open: desk?.open ?? null, tickets: desk?.tickets ?? null };
}

export function countLine(counts) {
  const head = plural(counts.built, 'restoration', 'restorations') + ': ' + counts.founding + ' founding, '
    + counts.contributors + ' by contributors';
  return counts.open === null ? head : head + ' · ' + counts.open + ' open of ' + plural(counts.tickets, 'plate slot', 'plate slots');
}
