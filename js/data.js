// Loads the simulation results once for the pages that read them.
const loaded = {};

async function load(name, root) {
  if (loaded[name]) return loaded[name];
  if (root) root.innerHTML = '<p class="lede">Loading results...</p>';
  try {
    const res = await fetch(`data/${name}.json`);
    if (!res.ok) throw new Error(res.statusText);
    loaded[name] = await res.json();
  } catch {
    if (root) root.innerHTML = '<p class="lede">The results file could not be loaded.</p>';
  }
  return loaded[name] ?? null;
}

export const loadResults = (root) => load('results', root);
export const loadHeuristics = (root) => load('heuristics', root);
