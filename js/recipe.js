// Recipe detail page
(function () {
  const root = document.getElementById('recipe-root');
  const id = new URLSearchParams(location.search).get('id');
  const recipe = id ? Store.get(id) : null;

  if (!recipe) {
    root.innerHTML = `
      <div class="empty-card">
        <div class="empty-emoji">🤷</div>
        <h2>Fant ikke oppskriften</h2>
        <p class="muted">Den kan ha blitt slettet.</p>
        <a class="btn btn-primary" href="index.html">Til forsiden</a>
      </div>
    `;
    return;
  }

  render();

  function render() {
    const ingredients = recipe.ingredients || [];
    const steps = recipe.steps || [];
    const totalTime = (Number(recipe.prepTime) || 0) + (Number(recipe.cookTime) || 0);

    const heroStyle = recipe.image
      ? `style="background-image:url('${escapeHtml(recipe.image)}')"` : '';
    const heroFallback = recipe.image ? '' : '🥘';

    const metaPills = [
      Number(recipe.prepTime) ? `<span class="meta-pill">⏱ ${recipe.prepTime} min forb.</span>` : '',
      Number(recipe.cookTime) ? `<span class="meta-pill">🔥 ${recipe.cookTime} min koking</span>` : '',
      totalTime ? `<span class="meta-pill">Totalt ${totalTime} min</span>` : '',
      recipe.servings ? `<span class="meta-pill">🍽 ${escapeHtml(recipe.servings)} porsjoner</span>` : '',
    ].filter(Boolean).join('');

    const tagsHtml = (recipe.tags || []).length
      ? `<div class="tag-list">${recipe.tags.map(t => `<span class="tag-pill">${escapeHtml(t)}</span>`).join('')}</div>`
      : '';

    root.innerHTML = `
      <div class="hero-image" ${heroStyle}>${heroFallback}</div>
      <h1>${escapeHtml(recipe.title)}</h1>
      ${recipe.description ? `<p class="recipe-description">${escapeHtml(recipe.description)}</p>` : ''}
      ${metaPills ? `<div class="recipe-meta">${metaPills}</div>` : ''}
      ${tagsHtml}

      <div class="recipe-actions">
        <button id="copy-btn" class="btn btn-primary" type="button">📋 Kopier ingredienser</button>
        <a class="btn btn-ghost" href="add.html?id=${encodeURIComponent(recipe.id)}">Rediger</a>
        <button id="delete-btn" class="btn btn-danger" type="button">Slett</button>
      </div>

      <section class="section-card">
        <div class="section-head">
          <h2>Ingredienser</h2>
          <small class="muted">${ingredients.length} stk</small>
        </div>
        <ul class="ingredient-list">
          ${ingredients.map(i => `<li>${escapeHtml(i)}</li>`).join('') || '<li class="muted">Ingen ingredienser</li>'}
        </ul>
      </section>

      <section class="section-card">
        <div class="section-head">
          <h2>Fremgangsmåte</h2>
          <small class="muted">${steps.length} steg</small>
        </div>
        <ol class="steps-list">
          ${steps.map(s => `<li>${escapeHtml(s)}</li>`).join('') || '<li class="muted">Ingen steg</li>'}
        </ol>
      </section>

      ${recipe.sourceUrl ? `<a class="source-link" href="${escapeHtml(recipe.sourceUrl)}" target="_blank" rel="noopener">Kilde: ${escapeHtml(recipe.sourceUrl)}</a>` : ''}
    `;

    document.getElementById('copy-btn').addEventListener('click', copyIngredients);
    document.getElementById('delete-btn').addEventListener('click', deleteRecipe);
    document.title = `${recipe.title} — Leosin`;
  }

  async function copyIngredients() {
    const list = (recipe.ingredients || []).map(i => `- ${i}`).join('\n');
    if (!list) {
      showToast('Ingen ingredienser å kopiere');
      return;
    }
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(list);
      } else {
        legacyCopy(list);
      }
      showToast('Ingredienser kopiert ✓');
    } catch (e) {
      console.error(e);
      legacyCopy(list);
      showToast('Ingredienser kopiert ✓');
    }
  }

  function legacyCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
  }

  function deleteRecipe() {
    if (!confirm(`Slette "${recipe.title}"?`)) return;
    Store.remove(recipe.id);
    location.href = 'index.html';
  }
})();
