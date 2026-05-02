// Add / edit recipe form
(function () {
  const form = document.getElementById('recipe-form');
  const editId = new URLSearchParams(location.search).get('id');
  const editing = editId ? Store.get(editId) : null;

  const els = {
    title: document.getElementById('title'),
    description: document.getElementById('description'),
    imageUrl: document.getElementById('image-url'),
    imageFile: document.getElementById('image-file'),
    imagePreview: document.getElementById('image-preview'),
    imageClear: document.getElementById('image-clear'),
    prepTime: document.getElementById('prep-time'),
    cookTime: document.getElementById('cook-time'),
    servings: document.getElementById('servings'),
    ingredients: document.getElementById('ingredients'),
    steps: document.getElementById('steps'),
    tags: document.getElementById('tags'),
    sourceUrl: document.getElementById('source-url'),
    pageTitle: document.getElementById('page-title'),
    importUrl: document.getElementById('import-url'),
    importBtn: document.getElementById('import-btn'),
    importStatus: document.getElementById('import-status'),
  };

  let currentImage = '';

  if (editing) {
    els.pageTitle.textContent = 'Rediger oppskrift';
    document.title = 'Rediger — Leosin';
    els.title.value = editing.title || '';
    els.description.value = editing.description || '';
    setImage(editing.image || '');
    els.imageUrl.value = editing.image && !editing.image.startsWith('data:') ? editing.image : '';
    els.prepTime.value = editing.prepTime || '';
    els.cookTime.value = editing.cookTime || '';
    els.servings.value = editing.servings || '';
    els.ingredients.value = (editing.ingredients || []).join('\n');
    els.steps.value = (editing.steps || []).join('\n\n');
    els.tags.value = (editing.tags || []).join(', ');
    els.sourceUrl.value = editing.sourceUrl || '';
  }

  function setImage(src) {
    currentImage = src || '';
    els.imagePreview.style.backgroundImage = currentImage ? `url("${currentImage.replace(/"/g, '\\"')}")` : '';
  }

  // Image controls
  els.imageUrl.addEventListener('input', e => setImage(e.target.value.trim()));
  els.imageFile.addEventListener('change', async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      showToast('Bildet er for stort (maks 4 MB)');
      e.target.value = '';
      return;
    }
    try {
      const dataUrl = await readAsDataURL(file);
      const compressed = await compressImage(dataUrl, 1280, 0.82);
      setImage(compressed);
      els.imageUrl.value = '';
    } catch (err) {
      console.error(err);
      showToast('Klarte ikke å lese bildet');
    }
  });
  els.imageClear.addEventListener('click', () => {
    setImage('');
    els.imageUrl.value = '';
    els.imageFile.value = '';
  });

  // Import from URL
  els.importBtn.addEventListener('click', async () => {
    const url = els.importUrl.value.trim();
    if (!url) {
      showToast('Lim inn en lenke først');
      return;
    }
    els.importBtn.disabled = true;
    els.importStatus.textContent = 'Henter…';
    try {
      const data = await Parser.fromUrl(url);
      applyImport(data, url);
      els.importStatus.textContent = 'Hentet ✓ Sjekk feltene under.';
      showToast('Oppskrift hentet ✓');
    } catch (err) {
      console.error(err);
      els.importStatus.textContent = 'Kunne ikke hente automatisk. Fyll inn manuelt.';
      showToast('Kunne ikke hente lenken');
    } finally {
      els.importBtn.disabled = false;
    }
  });

  function applyImport(d, sourceUrl) {
    if (d.title && !els.title.value) els.title.value = d.title;
    if (d.description && !els.description.value) els.description.value = d.description;
    if (d.image && !currentImage) {
      setImage(d.image);
      els.imageUrl.value = d.image;
    }
    if (d.prepTime && !els.prepTime.value) els.prepTime.value = d.prepTime;
    if (d.cookTime && !els.cookTime.value) els.cookTime.value = d.cookTime;
    if (d.servings && !els.servings.value) els.servings.value = d.servings;
    if (d.ingredients?.length && !els.ingredients.value.trim()) {
      els.ingredients.value = d.ingredients.join('\n');
    }
    if (d.steps?.length && !els.steps.value.trim()) {
      els.steps.value = d.steps.join('\n\n');
    }
    if (sourceUrl && !els.sourceUrl.value) els.sourceUrl.value = sourceUrl;
  }

  // Submit
  form.addEventListener('submit', e => {
    e.preventDefault();
    const ingredients = parseLines(els.ingredients.value);
    const steps = parseSteps(els.steps.value);

    if (!els.title.value.trim()) {
      showToast('Tittel er påkrevd');
      els.title.focus();
      return;
    }
    if (ingredients.length === 0) {
      showToast('Legg til minst én ingrediens');
      els.ingredients.focus();
      return;
    }
    if (steps.length === 0) {
      showToast('Legg til minst ett steg');
      els.steps.focus();
      return;
    }

    const recipe = {
      id: editing?.id,
      title: els.title.value.trim(),
      description: els.description.value.trim(),
      image: currentImage || els.imageUrl.value.trim(),
      prepTime: els.prepTime.value.trim(),
      cookTime: els.cookTime.value.trim(),
      servings: els.servings.value.trim(),
      ingredients,
      steps,
      tags: parseTags(els.tags.value),
      sourceUrl: els.sourceUrl.value.trim(),
    };

    try {
      const saved = Store.save(recipe);
      location.href = `recipe.html?id=${encodeURIComponent(saved.id)}`;
    } catch (err) {
      console.error(err);
      if (err && err.name === 'QuotaExceededError') {
        showToast('Lagringen er full. Fjern bildet eller andre oppskrifter.');
      } else {
        showToast('Kunne ikke lagre');
      }
    }
  });

  function parseLines(s) {
    return s.split('\n').map(l => l.trim()).filter(Boolean);
  }
  function parseSteps(s) {
    // If there are blank lines, treat as separators; otherwise one per line
    if (/\n\s*\n/.test(s)) {
      return s.split(/\n\s*\n/).map(b => b.replace(/\s+/g, ' ').trim()).filter(Boolean);
    }
    return parseLines(s);
  }
  function parseTags(s) {
    return s.split(',').map(t => t.trim().toLowerCase()).filter(Boolean);
  }

  function readAsDataURL(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(r.error);
      r.readAsDataURL(file);
    });
  }

  function compressImage(dataUrl, maxDim, quality) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const ratio = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.round(img.width * ratio);
        const h = Math.round(img.height * ratio);
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        try {
          resolve(canvas.toDataURL('image/jpeg', quality));
        } catch (e) {
          resolve(dataUrl);
        }
      };
      img.onerror = reject;
      img.src = dataUrl;
    });
  }
})();
