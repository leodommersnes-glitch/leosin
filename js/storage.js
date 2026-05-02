// Simple localStorage-backed recipe store
const STORE_KEY = 'leosin.recipes.v1';

const Store = {
  all() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      console.error('Could not read recipes:', e);
      return [];
    }
  },

  get(id) {
    return this.all().find(r => r.id === id) || null;
  },

  save(recipe) {
    const recipes = this.all();
    const now = Date.now();
    if (recipe.id) {
      const i = recipes.findIndex(r => r.id === recipe.id);
      if (i !== -1) {
        recipes[i] = { ...recipes[i], ...recipe, updatedAt: now };
      } else {
        recipes.push({ ...recipe, createdAt: now, updatedAt: now });
      }
    } else {
      recipe.id = cryptoRandomId();
      recipe.createdAt = now;
      recipe.updatedAt = now;
      recipes.push(recipe);
    }
    localStorage.setItem(STORE_KEY, JSON.stringify(recipes));
    return recipe;
  },

  remove(id) {
    const recipes = this.all().filter(r => r.id !== id);
    localStorage.setItem(STORE_KEY, JSON.stringify(recipes));
  },

  allTags() {
    const tags = new Set();
    this.all().forEach(r => (r.tags || []).forEach(t => tags.add(t)));
    return [...tags].sort((a, b) => a.localeCompare(b, 'nb'));
  },
};

function cryptoRandomId() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return 'r_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function showToast(msg, ms = 2000) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), ms);
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}
