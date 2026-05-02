// Fetches a recipe URL via a CORS proxy and parses it.
// Tries JSON-LD Recipe schema first, then falls back to OpenGraph + heuristics.

const Parser = {
  async fromUrl(url) {
    const html = await fetchHtml(url);
    const doc = new DOMParser().parseFromString(html, 'text/html');

    const fromJsonLd = parseJsonLd(doc);
    const fromMeta = parseMeta(doc);

    return {
      title: fromJsonLd.title || fromMeta.title || '',
      description: fromJsonLd.description || fromMeta.description || '',
      image: fromJsonLd.image || fromMeta.image || '',
      prepTime: fromJsonLd.prepTime || '',
      cookTime: fromJsonLd.cookTime || '',
      servings: fromJsonLd.servings || '',
      ingredients: fromJsonLd.ingredients || [],
      steps: fromJsonLd.steps || [],
    };
  }
};

async function fetchHtml(url) {
  const proxy = 'https://api.allorigins.win/get?url=' + encodeURIComponent(url);
  const res = await fetch(proxy);
  if (!res.ok) throw new Error('Kunne ikke hente siden (' + res.status + ')');
  const data = await res.json();
  if (!data || typeof data.contents !== 'string') throw new Error('Tom respons fra siden');
  return data.contents;
}

function parseJsonLd(doc) {
  const scripts = [...doc.querySelectorAll('script[type="application/ld+json"]')];
  for (const s of scripts) {
    try {
      const parsed = JSON.parse(s.textContent);
      const recipe = findRecipe(parsed);
      if (recipe) return normalizeRecipe(recipe);
    } catch (e) {
      // ignore malformed
    }
  }
  return {};
}

function findRecipe(node) {
  if (!node) return null;
  if (Array.isArray(node)) {
    for (const n of node) {
      const r = findRecipe(n);
      if (r) return r;
    }
    return null;
  }
  if (typeof node !== 'object') return null;

  const t = node['@type'];
  if (t && (t === 'Recipe' || (Array.isArray(t) && t.includes('Recipe')))) return node;

  if (node['@graph']) return findRecipe(node['@graph']);
  if (node.mainEntity) return findRecipe(node.mainEntity);
  return null;
}

function normalizeRecipe(r) {
  return {
    title: stripHtml(firstString(r.name)),
    description: stripHtml(firstString(r.description)),
    image: pickImage(r.image),
    prepTime: parseDurationMin(r.prepTime),
    cookTime: parseDurationMin(r.cookTime),
    servings: parseServings(r.recipeYield ?? r.yield),
    ingredients: toStringArray(r.recipeIngredient || r.ingredients).map(stripHtml),
    steps: extractSteps(r.recipeInstructions),
  };
}

function parseMeta(doc) {
  const get = (sel) => doc.querySelector(sel)?.getAttribute('content') || '';
  return {
    title: get('meta[property="og:title"]') || doc.querySelector('title')?.textContent?.trim() || '',
    description: get('meta[property="og:description"]') || get('meta[name="description"]'),
    image: get('meta[property="og:image"]'),
  };
}

function firstString(v) {
  if (Array.isArray(v)) return firstString(v[0]);
  if (v && typeof v === 'object') return firstString(v['@value'] || v.text || v.name || '');
  return v == null ? '' : String(v);
}

function pickImage(v) {
  if (!v) return '';
  if (typeof v === 'string') return v;
  if (Array.isArray(v)) return pickImage(v[0]);
  if (typeof v === 'object') return v.url || v['@id'] || '';
  return '';
}

function toStringArray(v) {
  if (!v) return [];
  if (Array.isArray(v)) return v.map(firstString).filter(Boolean);
  return [firstString(v)].filter(Boolean);
}

function extractSteps(v) {
  if (!v) return [];
  const out = [];
  const visit = (n) => {
    if (!n) return;
    if (Array.isArray(n)) { n.forEach(visit); return; }
    if (typeof n === 'string') { out.push(stripHtml(n)); return; }
    if (typeof n === 'object') {
      const t = n['@type'];
      if (t === 'HowToSection' && n.itemListElement) { visit(n.itemListElement); return; }
      if (n.text) out.push(stripHtml(firstString(n.text)));
      else if (n.name) out.push(stripHtml(firstString(n.name)));
    }
  };
  visit(v);
  return out.map(s => s.trim()).filter(Boolean);
}

function parseDurationMin(v) {
  if (!v) return '';
  const s = String(v);
  const m = s.match(/^P(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i);
  if (m) {
    const h = Number(m[1] || 0);
    const min = Number(m[2] || 0);
    return String(h * 60 + min);
  }
  const num = s.match(/\d+/);
  return num ? num[0] : '';
}

function parseServings(v) {
  if (!v) return '';
  const s = firstString(v);
  const num = s.match(/\d+/);
  return num ? num[0] : '';
}

function stripHtml(s) {
  if (!s) return '';
  const tmp = document.createElement('div');
  tmp.innerHTML = String(s);
  return (tmp.textContent || '').replace(/\s+/g, ' ').trim();
}
