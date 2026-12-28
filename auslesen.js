// Findet in erkanntem Text aus Immobilien-Anzeigen die Zahlen für den Kaufrechner. Ohne Oberfläche, Test: test.js
(function (root) {
  // Nur Gebiete, die eindeutig in einem Bundesland liegen. Grenzgebiete bleiben leer, dann wählt er selbst.
  const PLZ = {
    'Sachsen': '01 02 04 08 09', 'Berlin': '10 13', 'Brandenburg': '15 16', 'Mecklenburg-Vorpommern': '18', 'Hamburg': '20',
    'Schleswig-Holstein': '24 25', 'Niedersachsen': '26 30 31', 'Sachsen-Anhalt': '39', 'Hessen': '35 60 61 62 64',
    'Nordrhein-Westfalen': '40 41 42 44 45 46 47 50 51 52 58 59', 'Rheinland-Pfalz': '54 55', 'Baden-Württemberg': '70 71 72 73 75 76 77 78 79',
    'Bayern': '80 81 82 83 84 85 86 87 90 91 92 93 94 95 96', 'Thüringen': '98',
  };
  const AUSNAHME = /^(019|029|046|049|159|766|767|768)/;
  const landZuPlz = plz => AUSNAHME.test(plz) ? null : Object.keys(PLZ).find(l => PLZ[l].split(' ').includes(plz.slice(0, 2))) || null;

  const BETRAG = /(?<![\d.,])(\d{1,3}(?:[.\s]\s?\d{3})+|\d+)(?:,(\d{1,2}|[-–—]+))?\s*(€\s*\/\s*(?:m|qm)|€|EUR|Euro|%|m²|m2|qm)?/gi;

  // Zeile: { worte: [{ t, x0, y0, x1, y1 }] }. Merkt sich, wo im Bild ein Textstück steht.
  function zeile(worte) {
    let text = ''; const von = [];
    for (const w of worte) { if (text) text += ' '; von.push(text.length); text += w.t; }
    const kasten = (a, b) => {
      const t = worte.filter((w, i) => von[i] < b && von[i] + w.t.length > a);
      return { x0: Math.min(...t.map(w => w.x0)), y0: Math.min(...t.map(w => w.y0)), x1: Math.max(...t.map(w => w.x1)), y1: Math.max(...t.map(w => w.y1)) };
    };
    return { text, kasten };
  }

  const FELDER = {
    kaufpreis: { ja: /\b(?:kaufpreis|angebotspreis|verkaufspreis|festpreis)\b/gi, nein: /^\s*(?:\/|pro|je|p\.)\s*(?:m|qm)/i, art: '€', min: 5000 },
    miete: { ja: /(?:jahres|ist|soll)?-?\s?(?:netto-?)?(?:kaltmiete|mieteinnahmen?|mietertrag)(?:\s*\(?(?:ist|soll|netto|kalt)\)?)?|\bjahres-?(?:netto-?)?(?:kalt)?miete|\bnettomiete/gi, nein: /^\s*(?:\/|pro|je|p\.)\s*(?:m²|m2|qm)/i, art: '€', min: 50 },
    nichtUmlage: { ja: /nicht\s*-?\s*umlage\S*(?:\s+(?:kosten|teil|hausgeld|anteil))?/gi, art: '€', min: 1 },
    hausgeld: { ja: /\b(?:hausgeld|wohngeld)\b/gi, art: '€', min: 10 },
    flaeche: { ja: /(?<![a-zäöü])(?:gesamt-?)?wohnfl(?:ä|a|ae)che(?:\s*\(?(?:ca\.?|gesamt)\)?)*/gi, art: 'fläche', min: 10, max: 5000 },
    makler: { ja: /\b(?:käufer|makler)?-?(?:provision|courtage)\b(?:\s+für\s+käufer)?/gi, art: '%', min: .5, max: 10 },
  };
  const ANDERE = /gesamt|nebenkosten|warmmiete|eigenkapital|grunderwerb|notar|grundbuch|darlehen|monatsrate|monatliche rate|kaution|wohnfl|grundst|nutzfl|zimmer|hausgeld|wohngeld|kaufpreis|kaltmiete|mieteinnahm|provision|courtage|rendite|preis\s*(?:\/|pro)/i;

  // Wie viele Wohnungen hat das Haus? „4 Wohneinheiten“, „Dreifamilienhaus“, „Wohnungen: 6“ oder die Zahl über oder unter dem Wort
  const WORTE = ['zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf'];
  function wohnungen(Z, text) {
    // Eine einzelne Wohnung in einer großen Anlage zählt nicht
    if (/eigentumswohnung|etagenwohnung|hausgeld|wohngeld/i.test(text) && !/familienhaus|parteienhaus/i.test(text)) return null;
    const zahl = x => { const i = WORTE.indexOf(x.toLowerCase()); return i < 0 ? Number(x) : i + 2; }, gut = n => n >= 2 && n <= 99;
    const Z1 = `(?<![\\d.,/a-zäöüß])(\\d{1,2}|${WORTE.join('|')})`, alle = (muster, art) => [...text.matchAll(new RegExp(muster, art || 'gi'))].map(m => zahl(m[1])).filter(gut);
    const HINTER = '[ \\t]*(?::|\\(\\w+\\)|=)?[ \\t]*(\\d{1,2})(?![\\d.,]*\\s*(?:\\d|m²|m2|qm|€|%|zimmer|-?zi))';
    for (const muster of [`${Z1}\\s*-?\\s*(?:wohneinheiten|wohn-?\\s?einheiten|we(?![a-zäöüß]))`, `(?:wohneinheiten|anzahl\\s+(?:der\\s+)?wohnungen)${HINTER}`]) { const l = alle(muster); if (l.length) return l[0]; }
    for (const z of Z) for (const m of z.text.matchAll(/wohneinheiten|(?<![\wäöüß])wohnungen(?![\wäöüß])/gi)) {
      // Zahl steht allein über oder unter dem Wort, in derselben Spalte
      const k = z.kasten(m.index, m.index + m[0].length), h = Math.max(8, k.y1 - k.y0);
      for (const y of Z) for (const x of y.text.matchAll(/(?<!\S)\d{1,2}(?!\S)/g)) {
        if (y === z || /^\s*(?:m²|m2|qm|€|%|zimmer|zi)/i.test(y.text.slice(x.index + x[0].length))) continue;
        const b = y.kasten(x.index, x.index + x[0].length), luecke = b.y0 >= k.y1 - 2 ? b.y0 - k.y1 : k.y0 - b.y1;
        if (gut(+x[0]) && luecke <= h * 2 && luecke > -h * .5 && (Math.min(b.x1, k.x1) > Math.max(b.x0, k.x0) || Math.abs(b.x0 - k.x0) < h * 1.5)) return +x[0];
      }
    }
    const haus = alle(`${Z1}\\s*-?\\s*(?:familien-?\\s?(?:wohn)?haus|parteien-?\\s?(?:wohn)?haus)`); if (haus.length) return haus[0];
    const l = [...alle(`${Z1}\\s+(?:vermietete\\s+|miet)?wohnungen(?![\\wäöüß])`), ...alle(`(?<![\\wäöüß])wohnungen${HINTER}`)];
    return l.length ? Math.max(...l) : null;
  }

  // Größe und Miete jeder Wohnung: „Wohnung 1: 60 m², 600 €“, „EG 60 m²“, „2 Wohnungen mit 60 m² und 95 m²“ → [{ nr, name, flaeche, miete }]
  function einzelne(zeilen, text, anzahl) {
    // Spalten einer Tabelle kommen einzeln an, darum erst nach der Höhe im Bild zu Zeilen zusammensetzen
    const worte = zeilen.flatMap(z => z.worte).sort((a, b) => a.y0 + a.y1 - b.y0 - b.y1), reihen = [];
    for (const w of worte) {
      const mitte = (w.y0 + w.y1) / 2, r = reihen[reihen.length - 1];
      if (r && mitte - r.mitte < Math.max(6, r.h * .6)) r.worte.push(w); else reihen.push({ mitte, h: w.y1 - w.y0, worte: [w] });
    }
    const T = reihen.map(r => r.worte.sort((a, b) => a.x0 - b.x0).map(w => w.t).join(' '));
    const NUMMER = /(?<![\wäöüß-])(?:wohnung|whg\.?|wohneinheit|we)\s*(?:nr\.?\s*)?0?([1-9]\d?)(?![\d.,]*\d|\s*(?:m²|m2|qm|€|%|zimmer|-?zi))/gi;
    const LAGE = /(?<![\wäöüß-])(?:(?:\d\.?\s*)?(?:OG|Obergeschoss)|EG|Erdgeschoss|DG|Dachgeschoss|Souterrain|Hochparterre|Penthouse|Einliegerwohnung)(?![\wäöüß])(?:\s*(?:links|rechts|mitte|li\.?|re\.?)(?![\wäöüß]))?/g;
    const zahl = (a, b) => Number(a.replace(/[.\s]/g, '') + '.' + (b || 0));
    const lesen = s => {
      const f = s.match(/(?<![\d.,])(\d{2,3})(?:,(\d{1,2}))?\s*(?:m²|m2|qm)(?!\w)/i), x = {};
      if (f && zahl(f[1], f[2]) >= 10) x.flaeche = zahl(f[1], f[2]);
      for (const m of s.matchAll(/(?<![\d.,])(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{2}|[-–—]+))?\s*(?:€|EUR|Euro)(?!\s*(?:\/|pro|je)\s*(?:m|qm))/gi)) {
        if (/(?:warm|nebenkosten|nk|kaufpreis|hausgeld|kaution|garage|stellplatz)\S*[:\s]*$/i.test(s.slice(0, m.index)) || /^\s*(?:warm|nk|nebenkosten)/i.test(s.slice(m.index + m[0].length))) continue;
        let w = zahl(m[1], /\d/.test(m[2] || '') ? m[2] : 0);
        if (/^\s*(?:\/|pro|im|p\.?)\s*(?:jahr|a\b)/i.test(s.slice(m.index + m[0].length))) w = Math.round(w / 12 * 100) / 100;
        if (w >= 50 && w <= 6000) { x.miete = w; break; }
      }
      return x;
    };
    const sammeln = muster => {
      const l = [];
      T.forEach((t, i) => {
        const m = [...t.matchAll(muster)];
        m.forEach((x, j) => {
          let teil = t.slice(x.index + x[0].length, m[j + 1]?.index), w = lesen(teil);
          // Steht neben dem Namen nichts, gehört die nächste Zeile dazu
          if (w.flaeche == null && w.miete == null && j === m.length - 1 && T[i + 1] && !T[i + 1].match(muster)) w = lesen(T[i + 1]);
          if (w.flaeche != null || w.miete != null) l.push({ nr: x[1] ? +x[1] : l.length + 1, name: x[1] ? '' : x[0].trim(), ...w });
        });
      });
      return l;
    };
    const num = [...new Map(sammeln(NUMMER).reverse().map(x => [x.nr, x])).values()].sort((a, b) => a.nr - b.nr);
    if (num.length >= 2 && num.every((x, i) => x.nr === i + 1) && num.length <= Math.min(20, anzahl || 20)) return num;
    // Stockwerke zählen nur, wenn es so viele Wohnungen gibt. Sonst sind es die Etagen eines einzigen Hauses
    const lage = sammeln(LAGE); if (anzahl >= 2 && anzahl <= 20 && lage.length === anzahl) return lage;
    const liste = text.replace(/\n/g, ' ').match(/wohnungen(?![\wäöüß])[^.\d€]{0,30}((?:\d{2,3}(?:,\d{1,2})?\s*(?:m²|m2|qm)?\s*(?:,|und|sowie|\+|\/)\s*(?:ca\.?\s*)?)+\d{2,3}(?:,\d{1,2})?\s*(?:m²|m2|qm))/i);
    if (liste) { const g = [...liste[1].replace(/m²|m2|qm/gi, ' ').matchAll(/(\d{2,3})(?:,(\d{1,2})(?!\d))?/g)].map(m => zahl(m[1], m[2])); if (g.length === anzahl && g.every(x => x >= 10)) return g.map((flaeche, i) => ({ nr: i + 1, name: '', flaeche })); }
    return [];
  }

  // Das kleine Hochzeichen in „m²“ liest die Texterkennung oft als „m?“ oder „m*“
  const quadrat = t => t.replace(/(^|[\d/(])m(?:[?*°"'’”®]+[2²]?|[2²][?*°"'’”]+)(?=$|[,.;:)])/g, '$1m²');

  function auslesen(roh) {
    const zeilen = roh.map(z => ({ worte: z.worte.map(w => ({ ...w, t: quadrat(w.t) })) }));
    const Z = zeilen.filter(z => z.worte.length).map(z => zeile(z.worte)), aus = {}, text = Z.map(z => z.text).join('\n');
    const betraege = [], marken = [];
    Z.forEach((z, nr) => {
      for (const m of z.text.matchAll(BETRAG)) {
        const einheit = (m[3] || '').replace(/\s/g, '').toLowerCase();
        const wert = Number(m[1].replace(/[.\s]/g, '') + (m[2] && /\d/.test(m[2]) ? '.' + m[2] : ''));
        const art = einheit === '%' ? '%' : /^€\//.test(einheit) ? '€/m²' : /^m|^qm/.test(einheit) ? 'fläche' : einheit ? '€' : '';
        betraege.push({ wert, art, nr, pos: m.index, ende: m.index + m[0].trimEnd().length, k: z.kasten(m.index, m.index + m[0].trimEnd().length) });
      }
      for (const m of z.text.matchAll(new RegExp(ANDERE.source, 'gi'))) marken.push({ nr, pos: m.index, k: z.kasten(m.index, m.index + m[0].length) });
    });

    function suche(regel) {
      let bester = null;
      Z.forEach((z, nr) => {
        for (const m of z.text.matchAll(regel.ja)) {
          const ende = m.index + m[0].length;
          if (regel.nein?.test(z.text.slice(ende))) continue;
          const k = z.kasten(m.index, ende), h = Math.max(8, k.y1 - k.y0);
          for (const b of betraege) {
            const passt = b.art === regel.art || regel.art === 'fläche' && b.art === '' && !/^\s*(?:zi|€|%)/i.test(Z[b.nr].text.slice(b.ende)) || regel.art === '€' && b.art === '' && b.wert >= 1000 && b.wert % 1 === 0 && !/^\d{5}$/.test(String(Z[b.nr].text.slice(b.pos, b.ende)));
            if (!passt || b.wert < regel.min || b.wert > (regel.max || 5e7)) continue;
            const mitteB = (b.k.y0 + b.k.y1) / 2, mitteK = (k.y0 + k.y1) / 2;
            let abstand;
            if (b.nr === nr && b.pos >= ende || b.nr !== nr && Math.abs(mitteB - mitteK) < h * .7 && b.k.x0 >= k.x1 - 2) {
              // Gleiche Zeile rechts daneben, solange keine andere Bezeichnung dazwischensteht
              if (marken.some(a => Math.abs((a.k.y0 + a.k.y1) / 2 - mitteK) < h * .7 && a.k.x0 > k.x1 && a.k.x1 <= b.k.x0)) continue;
              abstand = (b.k.x0 - k.x1) / 1e4;
            } else {
              // Darunter oder darüber, in derselben Spalte
              const spalte = Math.min(b.k.x1, k.x1) - Math.max(b.k.x0, k.x0) > 0 || Math.abs(b.k.x0 - k.x0) < h * 1.5;
              const luecke = b.k.y0 >= mitteK ? b.k.y0 - k.y1 : k.y0 - b.k.y1;
              if (!spalte || b.nr === nr || luecke > h * 2.6) continue;
              // Gehört der Betrag schon zu einer anderen Bezeichnung in seiner eigenen Zeile?
              if (marken.some(a => a.nr === b.nr && a.pos < b.pos)) continue;
              abstand = 1 + Math.max(0, luecke) / h;
            }
            if (/soll/i.test(m[0])) abstand += .5;
            if (!bester || abstand < bester.abstand) bester = { abstand, wert: b.wert, marke: m[0], umfeld: z.text + ' ' + Z[b.nr].text };
          }
        }
      });
      if (!bester && regel.art === '€') {
        // Im Fließtext umgebrochen: Bezeichnung am Zeilenende, Betrag am Anfang der nächsten Zeile
        const m = text.match(new RegExp(`(${regel.ja.source})[:\\s]*?\\n?[:\\s]*(\\d{1,3}(?:\\.\\d{3})+|\\d+)(?:,(\\d{2}))?\\s*(?:€|EUR)(?!\\s*/\\s*(?:m|qm))`, 'i'));
        if (m) { const wert = Number(m[2].replace(/\./g, '') + '.' + (m[3] || 0)); if (wert >= regel.min) bester = { wert, marke: m[1], umfeld: m[0] }; }
      }
      return bester;
    }

    const preis = suche(FELDER.kaufpreis);
    if (preis) aus.kaufpreis = preis.wert;
    else {
      // Ohne Beschriftung: der größte Eurobetrag, der nicht zu etwas anderem gehört
      const frei = betraege.filter(b => b.art === '€' && b.wert >= 20000 && !marken.some(a => a.nr === b.nr));
      if (frei.length) aus.kaufpreis = Math.max(...frei.map(b => b.wert));
    }
    const miete = suche(FELDER.miete);
    if (miete) {
      const jahr = /jahr|jährl|p\.?\s?a\b/i.test(miete.umfeld), monat = /monat|mtl/i.test(miete.umfeld);
      const zuHoch = aus.kaufpreis && miete.wert > aus.kaufpreis * .02;
      if (jahr && !monat || !jahr && !monat && zuHoch) { aus.miete = Math.round(miete.wert / 12 * 100) / 100; aus.jahresmiete = miete.wert; }
      else aus.miete = miete.wert;
    }
    // „78 m² Wohnfläche“ in einer Zeile, sonst wie bei den Beträgen daneben, darüber oder darunter
    const davor = text.match(/(?<![\d.,])(\d{1,2}\.\d{3}|\d{2,4})(?:,(\d{1,2}))?\s*(?:m²|m2|qm)\s*(?:gesamt-?)?wohnfl/i), fl = davor ? null : suche(FELDER.flaeche);
    if (davor) aus.flaeche = Number(davor[1].replace('.', '') + '.' + (davor[2] || 0)); else if (fl) aus.flaeche = fl.wert;
    const nu = suche(FELDER.nichtUmlage); if (nu) aus.kosten = nu.wert;
    const hg = suche(FELDER.hausgeld); if (hg && !nu) aus.hausgeld = hg.wert;
    if (/provisionsfrei|courtagefrei|(?:keine|ohne)\s+(?:käufer|makler)?-?(?:provision|courtage)/i.test(text)) aus.makler = 0;
    else { const p = suche(FELDER.makler); if (p) aus.makler = p.wert; }

    const w = wohnungen(Z, text), einzel = einzelne(zeilen, text, w); if (w || einzel.length) aus.wohnungen = w || einzel.length;
    for (const k of ['flaeche', 'miete']) {
      const teile = einzel.map(x => x[k]).filter(x => x != null); if (!teile.length) continue;
      const summe = Math.round(teile.reduce((a, b) => a + b, 0) * 100) / 100, alle = teile.length === aus.wohnungen;
      // Der Wert einer einzelnen Wohnung ist nicht der vom ganzen Haus
      if (aus[k] != null && teile.includes(aus[k])) { delete aus[k]; if (k === 'miete') delete aus.jahresmiete; }
      // Passt die Summe nicht zum Wert fürs ganze Haus, ist etwas falsch gelesen: dann lieber nur das Ganze
      if (alle && aus[k] != null && Math.abs(summe - aus[k]) > aus[k] * .1 || !alle && aus[k] != null && summe > aus[k]) einzel.forEach(x => delete x[k]);
      else if (alle) { aus[k] = summe; if (k === 'miete') delete aus.jahresmiete; }
    }
    const gut = einzel.filter(x => x.flaeche != null || x.miete != null); if (gut.length) aus.einzeln = gut;
    const ort = text.match(/(?<![\d.,])(\d{5})[ ,]+([A-ZÄÖÜ][a-zäöüß]+(?:[- ](?:am|an|der|im|in|bei|[A-ZÄÖÜ][a-zäöüß]+))*)/);
    if (ort) { aus.plz = ort[1]; aus.ort = ort[2].replace(/\s+(?:am|an|der|im|in|bei)$/, ''); }
    const laender = ['Baden-Württemberg', 'Bayern', 'Berlin', 'Brandenburg', 'Bremen', 'Hamburg', 'Hessen', 'Mecklenburg-Vorpommern', 'Niedersachsen', 'Nordrhein-Westfalen', 'Rheinland-Pfalz', 'Saarland', 'Sachsen-Anhalt', 'Schleswig-Holstein', 'Thüringen', 'Sachsen'];
    const land = ort && landZuPlz(ort[1]) || laender.find(l => new RegExp(`(?<![\\wäöü-])${l}(?![\\wäöü-])`).test(text));
    if (land) aus.land = land;
    return aus;
  }
  // Mehrere Bildschirme derselben Anzeige (Screenshots oder Video beim Scrollen) zu einem langen Bild zusammensetzen.
  // bilder: [{ zeilen, hoehe }]. Gleiche Zeilen zeigen, wie weit gescrollt wurde; Doppeltes fällt weg.
  function zusammen(bilder) {
    if (bilder.length < 2) return bilder[0]?.zeilen || [];
    const kern = t => t.toLowerCase().replace(/[^a-zäöüß0-9]/g, ''), aus = [];
    const lage = z => ({ z, text: kern(z.worte.map(w => w.t).join('')), sicher: z.worte.reduce((n, w) => n + (w.c ?? 90), 0) / z.worte.length, y0: Math.min(...z.worte.map(w => w.y0)), y1: Math.max(...z.worte.map(w => w.y1)), x0: Math.min(...z.worte.map(w => w.x0)), x1: Math.max(...z.worte.map(w => w.x1)) });
    let vorher = null, versatz = 0, ende = 0;
    for (const { zeilen, hoehe } of bilder) {
      // Am Bildrand abgeschnittene Zeilen liest er falsch
      const L = zeilen.filter(z => z.worte.length).map(lage).filter(l => l.y0 > 3 && l.y1 < hoehe - 3);
      if (vorher) {
        const stimmen = new Map(), fest = L.filter(l => l.text.length > 3 && vorher.some(v => v.text === l.text && Math.abs(v.y0 - l.y0) < 7));
        for (const l of L) if (l.text.length > 3 && !fest.includes(l)) for (const a of aus) if (a.text === l.text) {
          const d = Math.round((a.y0 - l.y0) / 8); for (const k of [d - 1, d, d + 1]) stimmen.set(k, [...(stimmen.get(k) || []), a.y0 - l.y0]);
        }
        const beste = [...stimmen.values()].sort((a, b) => b.length - a.length)[0];
        const steht = fest.length >= 3 && fest.length >= (beste?.length || 0) && fest.length > L.length * .5;
        // Leisten, die beim Scrollen stehen bleiben, nur einmal nehmen
        const neu = L.filter(l => !fest.includes(l));
        versatz = steht ? versatz : beste && (beste.length > 1 || neu.some(l => l.text.length > 11 && aus.some(a => a.text === l.text))) ? beste.sort((a, b) => a - b)[Math.floor(beste.length / 2)] : ende + 300;
        vorher = L;
        for (const l of neu) {
          const y0 = l.y0 + versatz, y1 = l.y1 + versatz, m = (y0 + y1) / 2;
          const da = aus.filter(a => (m > a.y0 - 2 && m < a.y1 + 2 || (a.y0 + a.y1) / 2 > y0 && (a.y0 + a.y1) / 2 < y1) && Math.min(a.x1, l.x1) > Math.max(a.x0, l.x0));
          // Schon gelesen: Die deutlichere oder vollständigere Fassung gewinnt
          if (da.length) { const roh = a => a.z.worte.map(w => w.t).join(' '), voller = da.length === 1 && l.sicher > 70 && roh(l).length > roh(da[0]).length && roh(l).includes(roh(da[0])); if (!voller && da.some(a => l.sicher < a.sicher + 3) || l.x1 - l.x0 < .85 * (Math.max(...da.map(a => a.x1)) - Math.min(...da.map(a => a.x0)))) continue; da.forEach(a => aus.splice(aus.indexOf(a), 1)); }
          aus.push({ ...l, y0, y1, z: { worte: l.z.worte.map(w => ({ ...w, y0: w.y0 + versatz, y1: w.y1 + versatz })) } });
        }
      } else { vorher = L; aus.push(...L); }
      ende = Math.max(ende, ...aus.map(a => a.y1));
    }
    aus.sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
    // Unter der Anzeige stehen oft fremde Angebote mit eigenen Preisen
    const schluss = aus.find(a => a.y0 > bilder[0].hoehe * .8 && /^(?:ähnliche|weitere|passende|vergleichbare|mehr)(?:immobilien|objekte|anzeigen|angebote|häuser|wohnungen)|könnte(?:dir|ihnen|dich|sie)auch/.test(a.text));
    return aus.filter(a => !schluss || a.y0 < schluss.y0).map(a => a.z);
  }
  const api = { auslesen, zusammen, landZuPlz };
  if (typeof module !== 'undefined') module.exports = api; else root.Auslesen = api;
})(this);
