// Homepage: list, search, tag filter
(function () {
  const grid = document.getElementById('grid');
  const empty = document.getElementById('empty');
  const search = document.getElementById('search');
  const tagFilter = document.getElementById('tag-filter');

  let activeTag = null;
  let query = '';

  function render() {
    const recipes = Store.all();

    if (recipes.length === 0) {
      grid.innerHTML = '';
      empty.classList.remove('hidden');
      tagFilter.innerHTML = '';
      return;
    }
    empty.classList.add('hidden');

    renderTags(recipes);

    const q = query.trim().toLowerCase();
    const filtered = recipes
      .filter(r => !activeTag || (r.tags || []).includes(activeTag))
      .filter(r => {
        if (!q) return true;
        const hay = [
          r.title, r.description,
          ...(r.tags || []),
          ...(r.ingredients || []),
        ].join(' ').toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

    if (filtered.length === 0) {
      grid.innerHTML = `<p class="muted" style="grid-column:1/-1">Ingen treff.</p>`;
      return;
    }

    grid.innerHTML = filtered.map(cardHtml).join('');
  }

  function renderTags(recipes) {
    const tags = new Set();
    recipes.forEach(r => (r.tags || []).forEach(t => tags.add(t)));
    const tagArr = [...tags].sort((a, b) => a.localeCompare(b, 'nb'));

    if (tagArr.length === 0) {
      tagFilter.innerHTML = '';
      return;
    }
    tagFilter.innerHTML = [
      `<button class="tag-chip${!activeTag ? ' active' : ''}" data-tag="">Alle</button>`,
      ...tagArr.map(t => `<button class="tag-chip${activeTag === t ? ' active' : ''}" data-tag="${escapeHtml(t)}">${escapeHtml(t)}</button>`)
    ].join('');
  }

  function cardHtml(r) {
    const totalTime = (Number(r.prepTime) || 0) + (Number(r.cookTime) || 0);
    const meta = [
      totalTime ? `<span>⏱ ${totalTime} min</span>` : '',
      r.servings ? `<span>🍽 ${escapeHtml(r.servings)} porsjoner</span>` : '',
    ].filter(Boolean).join('');
    const thumb = r.image
      ? `<div class="thumb" style="background-image:url('${escapeHtml(r.image)}')"></div>`
      : `<div class="thumb">🥘</div>`;
    return `
      <a class="card-link" href="recipe.html?id=${encodeURIComponent(r.id)}">
        ${thumb}
        <div class="card-body">
          <h3 class="card-title">${escapeHtml(r.title)}</h3>
          <div class="card-meta">${meta}</div>
        </div>
      </a>
    `;
  }

  search.addEventListener('input', e => {
    query = e.target.value;
    render();
  });

  tagFilter.addEventListener('click', e => {
    const btn = e.target.closest('.tag-chip');
    if (!btn) return;
    const tag = btn.dataset.tag;
    activeTag = tag || null;
    render();
  });

  window.addEventListener('storage', render);
  render();
})();
