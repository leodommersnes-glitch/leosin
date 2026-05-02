# Leosin

Et lite, mobilvennlig oppskriftsnettsted. Lagrer alt lokalt i nettleseren — ingen backend.

## Funksjoner

- Legg til oppskrifter ved å lime inn en URL (henter tittel, bilde, ingredienser og fremgangsmåte automatisk via JSON-LD), eller fyll inn manuelt.
- Last opp bilde fra enheten (komprimeres automatisk).
- Forsiden viser et rutenett av oppskriftskort med søk og kategorifilter.
- Hver oppskrift viser stort bilde, beskrivelse, tider, porsjoner, ingrediens­liste og steg-for-steg fremgangsmåte.
- "Kopier ingredienser"-knapp som legger hele lista på utklippstavlen i handleliste-vennlig format (`- 400g pasta`).

## Kjøre lokalt

Åpne `index.html` direkte i nettleseren, eller server mappen statisk:

```sh
python3 -m http.server 8080
```

## Publisere på GitHub Pages

Push repoet, gå til **Settings → Pages**, og velg `main` som kilde. Filene ligger i rota.

## Filstruktur

```
index.html        Forside med rutenett
recipe.html       Oppskriftsdetalj
add.html          Skjema for ny / rediger
css/styles.css    Styling
js/storage.js     localStorage-hjelpere
js/parser.js      URL-import (JSON-LD)
js/app.js         Forsidelogikk
js/recipe.js      Detaljside
js/add.js         Skjemalogikk
```
