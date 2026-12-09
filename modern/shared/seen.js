'use strict';
// One policy for server recommendations and the browser's discovery rows.
function isSeen(data, item) {
  const override = data.seen && data.seen[item.k];
  return typeof override === 'boolean' ? override : !!(data.progress && data.progress[item.k] && data.progress[item.k].w);
}
function excludedKeys(data) {
  const keys = new Set();
  for (const [k, p] of Object.entries(data.progress || {})) if (p && p.w && !(data.seen && data.seen[k] === false)) keys.add(k);
  for (const [k, on] of Object.entries(data.seen || {})) if (on === true) keys.add(k);
  for (const k of data.hidden || []) keys.add(k);
  for (const [k, rating] of Object.entries(data.ratings || {})) if (rating < 0) keys.add(k);
  return [...keys].sort();
}
module.exports = { isSeen, excludedKeys };
