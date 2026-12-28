// Loads data/results.json once for the pages that read it.
let results = null;

export async function loadResults(root) {
  if (results) return results;
  root.innerHTML = '<p class="lede">Loading results...</p>';
  try {
    const res = await fetch('data/results.json');
    if (!res.ok) throw new Error(res.statusText);
    results = await res.json();
  } catch {
    root.innerHTML = '<p class="lede">The results file could not be loaded.</p>';
  }
  return results;
}
