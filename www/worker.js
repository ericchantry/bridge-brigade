/* Runs the play-testing off the main thread, so the shop stays smooth.
   Sends each better layout as it is found: pressing Start early still gets a tested level. */
importScripts('heroes.js', 'sim.js', 'director.js');
onmessage = e => {
  const { id, level, heat, tries, opt } = e.data; let last = null;
  for (const best of Director.draft(level, heat, tries, opt)) if (best && best !== last) { last = best; postMessage({ id, best }); }
  postMessage({ id, best: last, done: true });
};
