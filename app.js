const R = window.Rechnen;
const TEST = new URLSearchParams(location.search).has('test');
const KEY = TEST ? 'immobilien-test' : 'immobilien-v1';
const seite = document.getElementById('seite');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const heute = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const zahlText = (n, st = 0) => n.toLocaleString('de-DE', { minimumFractionDigits: st, maximumFractionDigits: st });
const euro = n => n == null ? 'fehlt' : `${Math.round(n) < 0 ? '−' : ''}${zahlText(Math.abs(Math.round(n)))}\u00a0€`;
// Mit Vorzeichen: +342 € oder −143 €. ton = Farbe dazu
const plus = n => (Math.round(n) > 0 ? '+' : '') + euro(n);
const ton = n => n < -.5 ? 'rot' : n < .5 ? '' : 'gruen';
const prozent = n => n == null ? '–' : zahlText(n, 1) + ' %';
const datum = s => s.split('-').reverse().join('.');
const dauer = m => m == null ? 'fehlt' : m === Infinity ? 'nie, Rate zu niedrig' : m === 0 ? 'abbezahlt' : m < 12 ? `${m} Monate` : `${zahlText(Math.floor(m / 12))} J. ${m % 12} Mon.`;

/* ---------- Speicher ---------- */
let daten = { objekte: [], rechner: {}, verlauf: [], entwuerfe: {} }, ladefehler = false, vorlage = null;
try {
  const roh = localStorage.getItem(KEY);
  if (roh) daten = pruefen(JSON.parse(roh));
} catch { ladefehler = true; }
// Einmalig (Dezember 2026): Einträge des Monteurhauses als Betten übernehmen, vorher eine Kopie der alten Eingaben ablegen
function betten(d) {
  return d.betten ? d : { ...d, betten: true, objekte: d.objekte.map(o => R.alsBetten(o)), entwuerfe: Object.fromEntries(Object.entries(d.entwuerfe).map(([id, e]) => [id, e && typeof e === 'object' ? R.alsBetten(e, id) : e])) };
}
if (!ladefehler && !daten.betten) {
  const neu = betten(daten), alt = JSON.stringify([daten.objekte, daten.entwuerfe]);
  try {
    if (alt !== JSON.stringify([neu.objekte, neu.entwuerfe])) {
      localStorage.setItem(KEY + '-vor-betten', JSON.stringify({ app: 'immobilien', version: 1, name: daten.name, objekte: daten.objekte, entwuerfe: daten.entwuerfe }));
      localStorage.setItem(KEY, JSON.stringify(neu));
    }
    daten = neu;
  } catch { /* Speicher voll: alles bleibt, wie es war */ }
}
// Einmalig (28.12.2026): Makler steht jetzt auf 0 %. Eine offene Rechnung mit dem alten Startwert zieht mit, der Verlauf bleibt
function maklerNull(d) {
  if (d.maklerNull) return d;
  const r = d.rechner;
  return { ...d, maklerNull: true, rechner: r.makler === '3,57' && !r.gesichert ? { ...r, makler: '0' } : r };
}
if (!ladefehler) daten = maklerNull(daten);
function pruefen(d) {
  if (!d || !Array.isArray(d.objekte) || d.objekte.some(o => !o || typeof o.name !== 'string')) throw Error('Format');
  const zahlen = ['kaufpreis', 'wert', 'miete', 'kosten', 'rate', 'zins', 'restschuld', 'wohnungen', 'ferien', 'ferienPreis', 'ferienTage', 'monteur', 'monteurPreis', 'monteurTage', 'eigen', 'parkBelegt', 'parkFrei', 'parkPreis'];
  return {
    name: typeof d.name === 'string' ? d.name.slice(0, 40) : '',
    ...Object.fromEntries(['erinnern', 'gesichertAm'].filter(k => /^\d{4}-\d\d-\d\d$/.test(d[k])).map(k => [k, d[k]])),
    ...(typeof d.gesichert === 'string' ? { gesichert: d.gesichert } : {}),
    ...(typeof d.unterschrift === 'string' ? { unterschrift: d.unterschrift.slice(0, 80) } : {}),
    ...(d.betten === true ? { betten: true } : {}),
    ...(d.maklerNull === true ? { maklerNull: true } : {}),
    rechner: d.rechner && typeof d.rechner === 'object' ? d.rechner : {},
    entwuerfe: d.entwuerfe && typeof d.entwuerfe === 'object' && !Array.isArray(d.entwuerfe) ? d.entwuerfe : {},
    verlauf: (Array.isArray(d.verlauf) ? d.verlauf : []).filter(v => v && v.id && v.eingaben && typeof v.eingaben === 'object')
      .map(v => ({ id: String(v.id), datum: /^\d{4}-\d\d-\d\d$/.test(v.datum) ? v.datum : heute(), eingaben: v.eingaben })),
    objekte: d.objekte.map((o, i) => {
      const n = { id: String(o.id || Date.now() + '-' + i), name: o.name, adresse: String(o.adresse || ''), notiz: String(o.notiz || ''), stand: /^\d{4}-\d\d-\d\d$/.test(o.stand) ? o.stand : heute() };
      for (const z of zahlen) n[z] = Number.isFinite(o[z]) ? o[z] : null;
      // Nur wenn sie sich nicht aus Rate, Restschuld und Zins ergibt
      if (Number.isFinite(o.tilgung) && o.tilgung >= 0) n.tilgung = o.tilgung;
      for (const a of ['ferienPreise', 'monteurPreise', 'wohnungenPreise']) {
        const gut = Object.entries(o[a] && typeof o[a] === 'object' ? o[a] : {}).filter(([nr, p]) => /^[1-9]\d*$/.test(nr) && Number.isFinite(p) && p >= 0);
        if (gut.length) n[a] = Object.fromEntries(gut);
      }
      // Eigene Namen der Wohnungen: Nummer → Name
      for (const a of ['wohnungenTitel', 'ferienTitel']) {
        const gut = Object.entries(o[a] && typeof o[a] === 'object' ? o[a] : {}).filter(([nr, w]) => /^[1-9]\d*$/.test(nr) && typeof w === 'string' && w.trim()).map(([nr, w]) => [nr, w.trim().slice(0, 40)]);
        if (gut.length) n[a] = Object.fromEntries(gut);
      }
      for (const a of ['kalender', 'monteurKalender', 'ferienStart', 'monteurStart']) {
        const k = {};
        for (const [nr, tage] of Object.entries(o[a] && typeof o[a] === 'object' ? o[a] : {})) {
          const gut = Object.entries(tage && typeof tage === 'object' ? tage : {}).filter(([t, p]) => /^\d{4}-\d\d-\d\d$/.test(t) && Number.isFinite(p) && p >= 0);
          if (/^[1-9]\d*$/.test(nr) && gut.length) k[nr] = Object.fromEntries(gut);
        }
        if (Object.keys(k).length) n[a] = k;
      }
      // Wer einzieht: Nummer → Einzugstag → Name
      for (const a of ['ferienName', 'monteurName']) {
        const k = {};
        for (const [nr, x] of Object.entries(o[a] && typeof o[a] === 'object' ? o[a] : {})) {
          const gut = Object.entries(x && typeof x === 'object' ? x : {}).filter(([t, w]) => /^\d{4}-\d\d-\d\d$/.test(t) && typeof w === 'string' && w).map(([t, w]) => [t, w.slice(0, 60)]);
          if (/^[1-9]\d*$/.test(nr) && gut.length) k[nr] = Object.fromEntries(gut);
        }
        if (Object.keys(k).length) n[a] = k;
      }
      return n;
    }),
  };
}
function speichern() {
  // Unlesbare alte Daten nie überschreiben
  if (ladefehler) { melden('Nicht gespeichert: Die alten Daten sind unlesbar'); return false; }
  try { localStorage.setItem(KEY, JSON.stringify(daten)); return true; }
  catch {
    // Speicher voll: zuerst auf die Vorschaubilder im Verlauf verzichten, nie auf Zahlen
    if (daten.verlauf.some(v => v.eingaben.bilder?.length)) { daten.verlauf.forEach(v => { delete v.eingaben.bilder; }); return speichern(); }
    melden('Speichern hat nicht geklappt'); return false;
  }
}
navigator.storage?.persist?.();

let uhr;
function melden(t) {
  const m = document.getElementById('meldung');
  m.textContent = t; m.classList.add('da'); clearTimeout(uhr); uhr = setTimeout(() => m.classList.remove('da'), 3500);
}
function fragen(text, ja, neinText = 'Abbrechen') {
  const d = document.getElementById('frage'), [nein, ok] = d.querySelectorAll('button');
  d.querySelector('p').textContent = text; ok.textContent = ja; nein.textContent = neinText; d.returnValue = 'nein';
  nein.onclick = () => d.close('nein'); ok.onclick = () => d.close('ja');
  d.showModal();
  return new Promise(f => d.addEventListener('close', () => f(d.returnValue === 'ja'), { once: true }));
}

/* ---------- Mietbalken ---------- */
const NAMEN = { zinsen: 'Zinsen', tilgung: 'Tilgung', rate: 'Kreditrate', kosten: 'Kosten', uebrig: 'Bleibt übrig' };
function teile(w) {
  const t = w.zinsen == null ? [['rate', w.rate]] : [['zinsen', w.zinsen], ['tilgung', w.tilgung]];
  t.push(['kosten', w.kosten]);
  if (w.uebrig > 0) t.push(['uebrig', w.uebrig]);
  return t.filter(x => x[1] >= .5);
}
const balken = w => `<div class="balken" aria-hidden="true">${teile(w).map(([k, v]) => `<i class="${k}" style="flex:${v} 0 0"></i>`).join('')}</div>`;
function mietbalken(w) {
  const t = teile(w);
  return `<div class="karte">${t.length ? balken(w) : ''}
    ${t.map(([k, v]) => `<div class="posten"><i class="${k}"></i>${NAMEN[k]}<b>${euro(v)}</b></div>`).join('')}
    ${Math.round(w.uebrig) < 0 ? `<p class="hinweis minus">Die Miete von ${euro(w.miete)} reicht nicht. Es fehlen ${euro(-w.uebrig)} im Monat.</p>` : `<p class="hinweis">Von ${euro(w.miete)} Miete im Monat, vor Steuern.</p>`}</div>`;
}
const zeilen = liste => liste.map(([a, b]) => `<div><dt>${a}</dt><dd${b === 'fehlt' ? ' class="fehlend"' : ''}>${b}</dd></div>`).join('');
const werte = liste => `<dl class="karte werte">${zeilen(liste)}</dl>`;

const stueck = (n, ein, viele) => `${zahlText(n)} ${n === 1 ? ein : viele}`;
const ARTEN = [['wohnungen', 'Wohnung', 'Wohnungen'], ['ferien', 'Ferienwohnung', 'Ferienwohnungen'], ['monteur', 'Monteurbett', 'Monteurbetten'], ['eigen', 'Wohnung Eigenbedarf', 'Wohnungen Eigenbedarf']];
const einheiten = o => ARTEN.filter(([k]) => o[k] > 0).map(([k, a, b]) => `<span class="art"><i class="f-${k}"></i>${stueck(o[k], a, b)}</span>`).join('');
// Eine Postleitzahl allein ist noch keine Straße mit Hausnummer
const hatStrasse = o => /\d/.test(o.adresse.replace(/\b\d{5}\b/, ''));
const ort = o => !o.adresse ? '<em class="fehlend">Adresse fehlt noch</em>' : hatStrasse(o) ? esc(o.adresse).replace(/,\s*/, '<br>') : `${esc(o.adresse)}<br><em class="fehlend">Straße fehlt noch</em>`;
// Gezeichnetes Haus: ein Fenster je Wohnung, Farbe je Art
function haus(o) {
  const f = ARTEN.flatMap(([k]) => Array(Math.min(12, Math.floor(o[k] || 0))).fill(k)).slice(0, 12), n = f.length;
  const sp = n > 9 ? 4 : n > 4 ? 3 : n > 1 ? 2 : 1, re = Math.max(1, Math.ceil(n / sp));
  const g = Math.min(11, 44 / sp - 4, 34 / re - 4), dx = 48 / sp, dy = 36 / re;
  const fenster = f.map((k, i) => { const z = Math.floor(i / sp), inZ = Math.min(sp, n - z * sp); return `<rect class="f-${k}" x="${(36 + (i % sp - (inZ - 1) / 2) * dx - g / 2).toFixed(1)}" y="${(29 + (z + .5) * dy - g / 2).toFixed(1)}" width="${g.toFixed(1)}" height="${g.toFixed(1)}" rx="1.5"/>`; }).join('');
  return `<svg class="haus" viewBox="0 0 72 72" aria-hidden="true"><path class="wand" d="M10 26h52v42H10z"/><path class="dach" d="M36 5 67 26H5z"/>${n ? fenster : '<path class="tuer" d="M29 68V46h14v22z"/>'}</svg>`;
}

/* ---------- Heute: wer zieht ein, wer zieht aus, was ist frei ---------- */
// Nur Häuser, bei denen der Kalender benutzt wird
const mitKalender = () => daten.objekte.flatMap(o => Object.keys(KAL).filter(art => o[art] >= 1 && o[KAL[art].k]).map(art => ({ o, art })));
function bewegungen(tag) {
  const l = [];
  for (const { o, art } of mitKalender()) {
    const alle = bisN(anzahlVon(o, art)), an = t => art === 'monteur' ? buchungen(o, art, t, alle) : alle.flatMap(nr => buchungen(o, art, t, [nr]));
    for (const g of an(tag)) if (g.von === tag) l.push({ o, art, g, rein: true });
    for (const g of an(tagPlus(tag, -1))) if (g.bis === tag) l.push({ o, art, g, rein: false });
  }
  return l.sort((a, b) => b.rein - a.rein);
}
const einheit = (art, n) => art === 'monteur' ? stueck(n, 'Bett', 'Betten') : stueck(n, 'Ferienwohnung', 'Ferienwohnungen');
let bewegt = [], springe = null;
function heuteKarte() {
  const kal = mitKalender(); bewegt = [];
  if (!kal.length) return '';
  const t = heute(); bewegt = bewegungen(t);
  const zahl = (l, art, rein) => l.filter(x => x.art === art && x.rein === rein).reduce((s, x) => s + x.g.nrs.length, 0);
  const platz = art => { const l = kal.filter(x => x.art === art), alle = l.reduce((s, x) => s + anzahlVon(x.o, art), 0); return { alle, frei: alle - l.reduce((s, x) => s + bisN(anzahlVon(x.o, art)).filter(nr => preisAm(x.o, art, nr, t) != null).length, 0) }; };
  const arten = ['monteur', 'ferien'].filter(a => kal.some(x => x.art === a)), kacheln = arten.find(a => bewegt.some(x => x.art === a));
  const freiText = arten.filter(a => a !== kacheln).map(a => { const p = platz(a); return `${p.frei} von ${einheit(a, p.alle)} frei`; }).join(', ');
  // Der nächste Tag, an dem etwas passiert
  let naechste = ''; for (let i = 1; i <= 90 && !naechste; i++) {
    const d = tagPlus(t, i), l = bewegungen(d);
    if (l.length) naechste = `<b>${i === 1 ? 'Morgen' : 'Als Nächstes am ' + kurzTag(d)}:</b> ` + arten.flatMap(a => [true, false].map(r => [zahl(l, a, r), a, r])).filter(x => x[0]).map(([n, a, r]) => `${einheit(a, n)} ${r ? KAL[a].ein : KAL[a].aus}`).join(', ');
  }
  return `<section class="karte heutekarte"><div class="kopfzeile"><h2>Heute</h2><span>${new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}</span></div>
    ${kacheln ? `<div class="kacheln">${[[zahl(bewegt, kacheln, true), KAL[kacheln].ein], [zahl(bewegt, kacheln, false), KAL[kacheln].aus], [platz(kacheln).frei, 'frei']].map(([n, w]) => `<div><b>${n}</b>${kacheln === 'monteur' ? n === 1 ? 'Bett' : 'Betten' : n === 1 ? 'Wohnung' : 'Wohnungen'}<br>${w}</div>`).join('')}</div>` : '<p>Heute zieht niemand ein oder aus.</p>'}
    ${bewegt.length ? `<ul>${bewegt.map(({ o, art, g, rein }, i) => { const was = art === 'monteur' ? stueck(g.nrs.length, 'Bett', 'Betten') : o.ferien >= 2 ? esc(platzName(o, art, g.nrs[0])) : 'Ferienwohnung', W = rein ? KAL[art].ein : KAL[art].aus; return `<li><a href="#/objekt/${encodeURIComponent(o.id)}" data-bewegt="${i}"><i class="pfeil ${rein ? 'rein' : 'raus'}" aria-hidden="true">${rein ? '→' : '←'}</i><span><strong>${g.name ? esc(g.name) : was}</strong><small>${W}${g.name ? ', ' + was : ''}, ${rein ? 'bis ' + kurzTag(g.bis) : 'seit ' + kurzTag(g.von)}<br>${esc(o.name)}</small></span><b>${euro(ertrag(g.nrs, g.von, g.bis, (nr, x) => preisAm(o, art, nr, x)).summe)}</b></a></li>`; }).join('')}</ul>` : ''}
    ${[freiText, naechste].filter(Boolean).map(x => `<p class="weiter">${x}</p>`).join('')}</section>`;
}

/* ---------- Überblick ---------- */
const LOEWE = '<svg class="loewe" viewBox="0 0 48 48" aria-hidden="true"><path fill="currentColor" d="M24.0 2.5Q35.2 1.4 44.3 11.7Q40.7 11.7 38.2 11.4Q47.9 17.5 46.1 30.5Q43.6 27.4 41.8 25.0Q46.0 36.4 35.7 44.6Q35.7 40.4 35.7 37.5Q33.6 47.0 24.4 47.8Q24.2 47.0 24.0 47.5Q23.8 47.0 23.6 47.8Q14.4 47.0 12.3 37.5Q12.3 40.4 12.3 44.6Q2.0 36.4 6.2 25.0Q4.4 27.4 1.9 30.5Q0.1 17.5 9.8 11.4Q7.3 11.7 3.7 11.7Q12.8 1.4 24.0 2.5z"/><path class="gesicht" d="M15 17.5c-2.6-1-4.2 2.4-1.8 4.3.2 4.200 1.500 7.200 4.300 9.700 1.700 3.600 4 5 6.500 5s4.800-1.400 6.500-5c2.800-2.500 4.100-5.500 4.300-9.700 2.400-1.900.8-5.300-1.800-4.300-2.500-2.300-5.500-3.300-9-3.300s-6.500 1-9 3.300z"/><g class="zuege"><path class="voll" d="M20.300 26.800h7.400c.5 0 .7.6.3 1L24 31.200l-4-3.400c-.4-.4-.2-1 .3-1zM18.600 20.800l3 1.500-2.600.9zM29.400 20.800l-3 1.500 2.600.9z"/><path d="M24 31v1.800m0 0c-1 1.300-2.600 1.300-3.600.4m3.600-.4c1 1.300 2.600 1.300 3.600.4"/></g></svg>';
// Alle Einnahmen zusammen: was an Kredit und Kosten weggeht und was übrig bleibt
function gesamtbalken(ein, rate, kosten, u) {
  if (!ein && !rate && !kosten) return `<div class="gesamt"><div class="kopfzeile"><span>Einnahmen im Monat</span><b class="fehlend">fehlen noch</b></div><div class="balken leerer"></div></div>`;
  const t = [['rate', 'Kredit', rate], ['kosten', 'Kosten', kosten], ['uebrig', 'Übrig', Math.max(0, u)]].filter(x => x[2] >= .5);
  return `<div class="gesamt"><div class="kopfzeile"><span>Einnahmen im Monat</span><b>${euro(ein)}</b></div>
    <div class="balken" aria-hidden="true">${t.map(([k, , v]) => `<i class="${k}" style="flex:${v} 0 0"></i>`).join('')}</div>
    <div class="legende">${t.map(([k, n, v]) => `<span><i class="${k}"></i>${n} <b>${euro(v)}</b></span>`).join('')}</div></div>`;
}
function ueberblick() {
  if (daten.objekte.length && !daten.erinnern && !ladefehler) { daten.erinnern = inTagen(7); speichern(); }
  const alle = daten.objekte.map(o => ({ o, w: R.objekt(o, heute()) }));
  const fertig = alle.filter(x => !x.w.fehlt.length);
  const summe = k => fertig.reduce((s, x) => s + (x.w[k] || 0), 0);
  const fehlt = k => fertig.filter(x => x.w[k] == null).length;
  if (ladefehler) {
    seite.innerHTML = `<div class="titel"><h1>Die Daten lassen sich nicht lesen</h1><p>Es wurde nichts gelöscht. Lade deine letzte Sicherung, dann geht es weiter.</p></div>${sicherung()}`;
  } else if (!alle.length) {
    seite.innerHTML = `<div class="leer titel"><h1>Hallo${daten.name ? ' ' + esc(daten.name) : ''}</h1><p>Trag dein erstes Objekt ein. Danach siehst du hier, was jeden Monat übrig bleibt und wie viel Kredit noch offen ist.</p>
      <div class="knoepfe"><a class="knopf" href="#/neu">Objekt eintragen</a></div></div>${sicherung()}`;
  } else {
    const u = summe('uebrig'), sf = fehlt('schuld'), vf = fehlt('vermoegen');
    seite.innerHTML = `<header class="kopf"><div class="gruss"><h1>Hallo${daten.name ? ' ' + esc(daten.name) : ''}</h1>${LOEWE}</div>${fertig.length ? `<p class="was">${u < -.5 ? 'Fehlt' : 'Bleibt'} ${fertig.some(x => x.w.ausKalender) ? 'im ' + monatsname(heute()) : 'jeden Monat'}${u < -.5 ? '' : ' übrig'}</p>
      <div class="gross">${euro(Math.abs(u))}</div><p>aus ${fertig.length < alle.length ? fertig.length + ' von ' : ''}${alle.length} ${alle.length === 1 ? 'Objekt' : 'Objekten'}, vor Steuern</p>${gesamtbalken(summe('miete'), summe('rate'), summe('kosten'), u)}`
      : `${gesamtbalken(0, 0, 0, 0)}<p class="was">${alle.length === 1 ? 'Dein Objekt ist' : `Deine ${alle.length} Objekte sind`} eingetragen.</p><p>Tipp eins an und ergänze Einnahmen und Kredit. Dann siehst du hier, was jeden Monat übrig bleibt.</p>`}
      ${fertig.length && !(sf && vf) ? `<dl>
      ${sf ? '' : `<div><dt>Noch offen</dt><dd>${euro(summe('schuld'))}</dd></div>`}${vf ? '' : `<div><dt>Gehört schon dir</dt><dd>${euro(summe('vermoegen'))}</dd></div>`}</dl>` : ''}
      <div class="strasse" aria-hidden="true">${daten.objekte.slice(0, 6).map(o => haus(o)).join('')}</div></header>${heuteKarte()}
      ${vf && fertig.length ? `<p class="hinweis">Bei ${vf} ${vf === 1 ? 'Objekt fehlt' : 'Objekten fehlen'} Wert oder Restschuld.</p>` : ''}
      ${erinnerung()}<h2>Deine Immobilien</h2>
      <ul class="liste">${alle.map(({ o, w }) => `<li><a href="#/objekt/${encodeURIComponent(o.id)}"><div class="oben">${haus(o)}<div><strong>${esc(o.name)}</strong><span>${ort(o)}</span><div class="arten">${einheiten(o)}</div></div></div>
        ${w.fehlt.length ? `<div class="fuss offen"><span>Fehlt noch: ${w.fehlt.join(', ')}</span><b aria-hidden="true">›</b></div>`
        : `<div class="fuss zahlen"><span>Einnahmen<b>${euro(w.miete)}</b></span><span>Abzüge<b>${euro(-(w.kosten + w.rate))}</b></span><span>${Math.round(w.uebrig) < 0 ? 'Fehlt' : 'Bleibt übrig'}<b class="${Math.round(w.uebrig) < 0 ? 'minus' : 'gut'}">${euro(Math.abs(w.uebrig))}</b></span></div>`}</a></li>`).join('')}</ul>
      <div class="knoepfe"><a class="knopf" href="#/neu">Objekt eintragen</a></div>${sicherung()}`;
  }
  // Antippen führt direkt zu dieser Buchung im Kalender
  seite.querySelectorAll('[data-bewegt]').forEach(a => a.addEventListener('click', () => {
    const { o, art, g, rein } = bewegt[a.dataset.bewegt], kal = kalStand(o, art);
    kal.tag = rein ? g.von : tagPlus(g.bis, -1); kal.monat = kal.tag.slice(0, 7); kal.nr = g.nrs[0]; springe = { id: o.id, art };
  }));
  document.getElementById('sichern')?.addEventListener('click', sichern);
  document.getElementById('jetzt')?.addEventListener('click', sichern);
  document.getElementById('spaeter')?.addEventListener('click', () => { daten.erinnern = inTagen(7); if (speichern()) { seite.querySelector('.erinnerung').remove(); melden('Ich erinnere dich in einer Woche'); } });
  document.getElementById('laden').addEventListener('change', laden);
}
// Erinnerung an die Sicherung: zum ersten Mal nach einer Woche, danach monatlich, und nur wenn sich etwas geändert hat
const inTagen = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const inhalt = () => { let h = 0; for (const c of JSON.stringify([pruefen(daten).objekte, daten.verlauf])) h = Math.imul(h, 31) + c.charCodeAt(0) | 0; return String(h); };
const faellig = () => daten.objekte.length > 0 && !!daten.erinnern && heute() >= daten.erinnern && daten.gesichert !== inhalt();
const erinnerung = () => !faellig() ? '' : `<section class="erinnerung" aria-label="Erinnerung"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 5 6v5.500c0 4.300 2.900 7.700 7 9.500 4.100-1.800 7-5.200 7-9.500V6zM12 8v6.500m-2.800-2.700L12 14.600l2.800-2.800"/></svg>
  <div><strong>Zeit für eine Sicherung</strong><p>${daten.gesichertAm ? `Deine letzte ist vom ${datum(daten.gesichertAm)}.` : 'Du hast noch keine gespeichert.'} Mit einer neuen Sicherung ist nichts verloren, wenn mal etwas mit dem Handy ist.</p></div>
  <div class="knoepfe"><button class="knopf" id="jetzt">Jetzt sichern</button><button class="knopf still" id="spaeter">Später</button></div></section>`;
function sicherung() {
  const app = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  return `${app ? '' : `<h2>Als App aufs Handy</h2><p class="hinweis" style="margin-top:0">iPhone: in Safari das Menü links neben der Adresse öffnen, dann „Teilen“, „Mehr anzeigen“ und „Zum Home-Bildschirm“. Android: im Chrome-Menü „App installieren“. Danach das Icon öffnen und erst dort eintragen.</p>`}
    <h2>Sicherung</h2><p class="hinweis" style="margin-top:0">Alles bleibt nur auf diesem Gerät. Speichere ab und zu eine Sicherung, falls das Handy verloren geht.${daten.gesichertAm ? ` Letzte Sicherung: ${datum(daten.gesichertAm)}.` : ''}</p>
    <div class="knoepfe">${daten.objekte.length ? '<button class="knopf still" id="sichern">Sicherung speichern</button>' : ''}
    <label class="knopf still" tabindex="0">Sicherung laden<input type="file" id="laden" accept=".json,application/json" hidden></label></div>`;
}
async function sichern() {
  const fertig = () => { daten.gesichertAm = heute(); daten.gesichert = inhalt(); daten.erinnern = inTagen(30); if (speichern()) { melden('Sicherung gespeichert'); if (seite.querySelector('.liste')) { const y = scrollY; zeigen(); scrollTo(0, y); } } };
  const datei = new File([JSON.stringify({ app: 'immobilien', version: 1, ...daten }, null, 1)], `Immobilien-Sicherung-${heute()}.json`, { type: 'application/json' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [datei] })) {
    try { await navigator.share({ files: [datei] }); fertig(); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(datei); a.download = datei.name; a.click(); fertig();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
async function laden(e) {
  const datei = e.target.files[0]; e.target.value = '';
  if (!datei) return;
  let neu;
  try { neu = maklerNull(betten(pruefen(JSON.parse(await datei.text())))); } catch { melden('Das ist keine gültige Sicherung'); return; }
  if ((daten.objekte.length || ladefehler) && !await fragen(`Die Sicherung enthält ${neu.objekte.length} ${neu.objekte.length === 1 ? 'Objekt' : 'Objekte'}. Sie ersetzt alles, was jetzt in der App steht.`, 'Ersetzen')) return;
  const alt = daten, altFehler = ladefehler;
  daten = neu; ladefehler = false; daten.erinnern = inTagen(7); daten.gesichert = inhalt();
  if (speichern()) melden('Sicherung geladen'); else { daten = alt; ladefehler = altFehler; }
  zeigen();
}

/* ---------- Ein Objekt ---------- */
const kurz = (o, art, ein, viele, wort, summe) => {
  const n = o[art], tage = o[art + 'Tage'], preise = summe == null ? [] : Array.from({ length: Math.min(200, Math.max(1, Math.floor(n))) }, (_, i) => R.preis(o, art, i + 1));
  const p = x => zahlText(x, x % 1 ? 2 : 0), von = Math.min(...preise), bis = Math.max(...preise);
  return [`${n == null ? viele : stueck(n, ein, viele)}${summe == null ? '' : `<small>je ${von === bis ? p(von) : `${p(von)} bis ${p(bis)}`}\u00a0€, ${zahlText(tage, tage % 1 ? 1 : 0)} ${wort} belegt</small>`}`, summe == null ? 'fehlt' : 'rund ' + euro(summe)];
};
function objektSeite(o) {
  seite.innerHTML = objektHtml(o);
  for (const a of Object.keys(KAL)) if (o[a] >= 1) kalenderTippen(o, a);
}
function objektHtml(o) {
  const w = R.objekt(o, heute());
  const fehlbetrag = Math.round(w.uebrig) < 0, einnahmen = [
    ...(o.wohnungen > 0 || o.miete != null ? [[o.wohnungen > 0 ? stueck(o.wohnungen, 'Wohnung', 'Wohnungen') : 'Feste Miete', euro(R.festeMiete(o))]] : []),
    ...(w.ferien !== 0 || o.ferien > 0 ? [w.kalender ? [`${stueck(o.ferien, 'Ferienwohnung', 'Ferienwohnungen')}<small>${monatsname(heute())} laut Kalender: ${belegtText(w.kalender.naechte, 'ferien')}</small>`, euro(w.ferien)] : kurz(o, 'ferien', 'Ferienwohnung', 'Ferienwohnungen', 'Nächte', w.ferien)] : []),
    ...(w.monteur !== 0 || o.monteur > 0 ? [!w.kalenderM && R.nurMiete(o) ? [stueck(o.monteur, 'Monteurbett', 'Monteurbetten'), 'feste Miete'] : w.kalenderM ? [`${stueck(o.monteur, 'Monteurbett', 'Monteurbetten')}<small>${monatsname(heute())} laut Kalender: ${viele(o, 'monteur') ? tageText(o, heute().slice(0, 7)) : belegtText(w.kalenderM.naechte, 'monteur')}</small>`, euro(w.monteur)] : kurz(o, 'monteur', 'Monteurbett', 'Monteurbetten', 'Tage', w.monteur)] : [])];
  if (o.parkBelegt > 0 || o.parkFrei > 0) einnahmen.push([`${o.parkBelegt > 0 ? stueck(o.parkBelegt, 'Parkplatz', 'Parkplätze') + ' vermietet' : 'Parkplätze'}<small>${[o.parkPreis != null ? `je ${euro(o.parkPreis)}` : '', o.parkFrei > 0 ? `${zahlText(o.parkFrei)} noch frei` : 'keiner frei'].filter(Boolean).join(', ')}</small>`, w.park == null ? 'fehlt' : euro(w.park)]);
  if (o.eigen > 0) einnahmen.push([stueck(o.eigen, 'Wohnung Eigenbedarf', 'Wohnungen Eigenbedarf'), 'ohne Miete']);
  const da = einnahmen.some(x => x[1] !== 'fehlt');
  const kredit = [['Kreditrate im Monat', w.fehlt.includes('Kreditrate') ? 'fehlt' : euro(w.rate)], ['Davon Tilgung', w.tilgung == null || !w.rate ? 'fehlt' : euro(w.tilgung)], ['Noch offen (heute, gerechnet)', euro(w.schuld)], ['Zinssatz', o.zins == null ? 'fehlt' : zahlText(o.zins, 2) + ' %'], ['Abbezahlt in', dauer(w.restMonate)], ['Kaufpreis', euro(o.kaufpreis)], ['Heutiger Wert', euro(o.wert)], ['Gehört schon dir', euro(w.vermoegen)]].filter(x => x[1] !== 'fehlt');
  const link = `#/bearbeiten/${encodeURIComponent(o.id)}`;
  const einzelne = o.wohnungen >= 2 && (o.wohnungenTitel || o.wohnungenPreise) ? bisN(anzahlVon(o, 'wohnungen')).map(nr => [esc(platzName(o, 'wohnungen', nr)), euro(o.wohnungenPreise?.[nr])]) : [];
  return `<header class="kopf"><a class="zurueck" href="#/">‹ Überblick</a><div class="oben">${haus(o)}<div><h1>${esc(o.name)}</h1><p>${ort(o)}</p></div></div>
    ${w.fehlt.length ? `<p class="was">Wie viel bleibt übrig?</p><p>Dafür fehlt noch: ${w.fehlt.join(', ')}.</p><div class="knoepfe"><a class="knopf hell" href="${link}">Angaben ergänzen</a></div>`
    : `<p class="was">${fehlbetrag ? 'Fehlt' : 'Bleibt'} ${w.ausKalender ? 'im ' + monatsname(heute()) : 'jeden Monat'}${fehlbetrag ? '' : ' übrig'}</p><div class="gross">${euro(Math.abs(w.uebrig))}</div><p>${w.ausKalender ? 'Vor Steuern' : `${fehlbetrag ? 'Das sind' : 'Macht'} ${euro(Math.abs(w.uebrig) * 12)} im Jahr, vor Steuern`}</p>`}</header>
    ${w.fehlt.length && !da ? '' : `<h2>${w.fehlt.length ? 'Einnahmen im Monat' : 'Abrechnung im Monat'}</h2>
    <div class="karte">${w.fehlt.length ? '' : balken(w)}<dl class="werte">${zeilen(einnahmen)}${w.fehlt.length ? '' : `
      <div class="summe"><dt>Einnahmen</dt><dd>${euro(w.miete)}</dd></div>
      ${teile(w).filter(([k]) => k !== 'uebrig').map(([k, v]) => `<div><dt><i class="${k}"></i>${NAMEN[k]}</dt><dd>${euro(-v)}</dd></div>`).join('')}
      <div class="summe"><dt>${fehlbetrag ? '' : '<i class="uebrig"></i>'}${fehlbetrag ? 'Fehlt' : 'Bleibt übrig'}</dt><dd class="${fehlbetrag ? 'minus' : 'gut'}">${euro(Math.abs(w.uebrig))}</dd></div>`}</dl></div>`}
    ${w.tilgung >= .5 && !w.fehlt.length ? `<p class="hinweis">Die Tilgung ist nicht weg: Um ${euro(w.tilgung)} sinken diesen Monat deine Schulden.</p>` : ''}
    ${einzelne.length ? `<h2>Deine Wohnungen</h2>${werte(einzelne)}` : ''}
    ${o.ferien >= 1 ? kalender(o, 'ferien') : ''}${o.monteur >= 1 ? kalender(o, 'monteur') : ''}
    ${kredit.length ? `<h2>Kredit und Wert</h2>${werte(kredit)}` : ''}
    ${w.schuld > 0 ? `<p class="hinweis">Gerechnet ab ${euro(o.restschuld)} am ${datum(o.stand)}, bei gleichem Zins und gleicher Rate. Genau steht es auf dem Kontoauszug der Bank.</p>` : ''}
    ${o.notiz ? `<h2>Notiz</h2><div class="karte" style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(o.notiz)}</div>` : ''}
    <div class="knoepfe"><a class="knopf" href="${link}">Bearbeiten</a>${hatStrasse(o) ? `<a class="knopf still" href="https://maps.apple.com/?q=${encodeURIComponent(o.adresse)}" target="_blank" rel="noopener noreferrer">Auf der Karte zeigen</a>` : ''}</div>`;
}

/* ---------- Kalender der Ferienwohnungen und Monteurbetten ----------
   Preis eintragen, Einzug antippen, Auszug antippen, fertig. Gespeichert wird je Wohnung oder Bett: Nummer → Tag → Preis.
   Der Tag des Auszugs zählt nicht mit. `…Start` merkt sich die Einzugstage, damit zwei Buchungen direkt hintereinander getrennt bleiben. */
const monatsname = t => new Date(+t.slice(0, 4), t.slice(5, 7) - 1, 1).toLocaleDateString('de-DE', { month: 'long' });
const KAL = {
  ferien: { k: 'kalender', start: 'ferienStart', namen: 'ferienName', titel: 'Kalender Ferienwohnungen', eins: 'Wohnung', gruppe: 'Ferienwohnung', preis: 'Preis pro Nacht', tage: ['Nacht', 'Nächte'], ein: 'Anreise', aus: 'Abreise', die: 'die' },
  monteur: { k: 'monteurKalender', start: 'monteurStart', namen: 'monteurName', titel: 'Kalender Monteurbetten', eins: 'Bett', gruppe: 'Monteurbett', preis: 'Preis pro Bett und Tag', tage: ['Tag', 'Tage'], ein: 'Einzug', aus: 'Auszug', die: 'der' },
};
const tageWort = (n, art) => stueck(n, ...KAL[art].tage), belegtText = (n, art) => `${tageWort(n, art)} belegt`;
// Eigener Name, sonst „Wohnung 1“ oder „Bett 1“
const platzName = (o, art, nr) => o[art + 'Titel']?.[nr] || `${art === 'monteur' ? 'Bett' : 'Wohnung'} ${nr}`;
const viele = (o, art) => art === 'monteur' && o.monteur >= 2;
const anzahlVon = (o, art) => Math.min(60, Math.floor(o[art]));
const bisN = n => Array.from({ length: n }, (_, i) => i + 1);
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const tagPlus = (t, n) => iso(new Date(+t.slice(0, 4), t.slice(5, 7) - 1, +t.slice(8) + n));
const kurzTag = t => `${+t.slice(8)}.${+t.slice(5, 7)}.`;
const tageDazwischen = (von, bis) => { const l = []; for (let t = von; t < bis; t = tagPlus(t, 1)) l.push(t); return l; };
const monatPlus = (monat, n) => iso(new Date(+monat.slice(0, 4), monat.slice(5, 7) - 1 + n, 1)).slice(0, 7);
const tageIm = monat => { const [j, m] = monat.split('-').map(Number); return bisN(new Date(j, m, 0).getDate()).map(i => `${monat}-${String(i).padStart(2, '0')}`); };
const preisAm = (o, art, nr, t) => o[KAL[art].k]?.[nr]?.[t];
const belegteBetten = (o, t) => bisN(anzahlVon(o, 'monteur')).filter(nr => preisAm(o, 'monteur', nr, t) != null);
const tageText = (o, monat) => { const n = tageIm(monat).filter(t => belegteBetten(o, t).length).length; return n ? `an ${n} ${n === 1 ? 'Tag' : 'Tagen'} belegt` : 'nichts belegt'; };
// Ein gemeinsamer Preis, sonst null
const gleicherPreis = liste => liste.length && liste.every(p => p === liste[0]) ? liste[0] : null;
// Nummern lesbar: 1 bis 7, 9
const nummern = l => { const g = []; for (const n of l) { const z = g[g.length - 1]; if (z && z[1] === n - 1) z[1] = n; else g.push([n, n]); } return g.map(([a, b]) => a === b ? a : b === a + 1 ? `${a}, ${b}` : `${a} bis ${b}`).join(', '); };
let kale = {};
function kalStand(o, art) {
  if (kale.id !== o.id) kale = { id: o.id, ferien: { nr: 1, monat: heute().slice(0, 7) }, monteur: { nr: 1, monat: heute().slice(0, 7) } };
  const kal = kale[art], n = anzahlVon(o, art);
  if (kal.nr > n) kal.nr = 1;
  // zahl = wie viele Betten, wahl = bestimmte Betten (leer: die App nimmt freie)
  if (kal.zahl === undefined || kal.zahl > n) kal.zahl = n;
  kal.wahl = (kal.wahl || []).filter(x => x <= n);
  return kal;
}
// Die Buchungen an einem Tag: Betten mit gleichem Einzug und Auszug gehören zusammen
function buchungen(o, art, t, nummer = viele(o, art) ? belegteBetten(o, t) : [kalStand(o, art).nr]) {
  const namen = o[KAL[art].namen] || {}, start = o[KAL[art].start] || {}, da = (nr, x) => preisAm(o, art, nr, x) != null, g = {};
  if (!t) return [];
  for (const nr of nummer) {
    if (!da(nr, t)) continue;
    let von = t, bis = tagPlus(t, 1);
    while (!start[nr]?.[von] && da(nr, tagPlus(von, -1))) von = tagPlus(von, -1);
    while (da(nr, bis) && !start[nr]?.[bis]) bis = tagPlus(bis, 1);
    const name = namen[nr]?.[von] || '';
    (g[von + bis + name] ??= { von, bis, name, nrs: [] }).nrs.push(nr);
  }
  return Object.values(g);
}
// Belegung ändern und speichern. Klappt das Speichern nicht, bleibt alles wie vorher
function kalAendern(o, art, tun) {
  const { k, start, namen } = KAL[art], alt = { [k]: o[k], [start]: o[start], [namen]: o[namen] }, kopie = x => JSON.parse(JSON.stringify(x || {})), tage = kopie(o[k]), marken = kopie(o[start]), wer = kopie(o[namen]);
  tun(tage, marken, wer);
  for (const [name, x] of [[k, tage], [start, marken], [namen, wer]]) {
    for (const nr of Object.keys(x)) if (!Object.keys(x[nr]).length) delete x[nr];
    if (Object.keys(x).length) o[name] = x; else delete o[name];
  }
  if (speichern()) return true;
  for (const name of [k, start, namen]) if (alt[name]) o[name] = alt[name]; else delete o[name];
  return false;
}
function tageRaster(monat, knopf) {
  const [j, m] = monat.split('-').map(Number);
  return `<div class="monat"><button type="button" data-weiter="-1" aria-label="Voriger Monat">‹</button><strong>${monatsname(monat)} ${j}</strong><button type="button" data-weiter="1" aria-label="Nächster Monat">›</button></div>
    <div class="tage"><span>Mo</span><span>Di</span><span>Mi</span><span>Do</span><span>Fr</span><span>Sa</span><span>So</span>${'<i></i>'.repeat((new Date(j, m - 1, 1).getDay() + 6) % 7)}${tageIm(monat).map(knopf).join('')}</div>`;
}
function kalender(o, art) {
  const kal = kalStand(o, art), K = KAL[art], n = anzahlVon(o, art), mehr = viele(o, art);
  const eine = R.belegt(o, kal.monat, mehr ? 0 : kal.nr, art) || { naechte: 0, summe: 0 }, alle = R.belegt(o, kal.monat, 0, art) || eine;
  const raster = tageRaster(kal.monat, t => {
    const p = mehr ? null : preisAm(o, art, kal.nr, t), b = mehr ? belegteBetten(o, t).length : p != null ? 1 : 0;
    const klasse = [mehr && b && b < n && 'teil', t === heute() && 'heute', t === kal.tag && 'gewaehlt'].filter(Boolean).join(' ');
    return `<button type="button" data-tag="${t}" aria-pressed="${b > 0}"${klasse ? ` class="${klasse}"` : ''} aria-label="${+t.slice(8)}. ${monatsname(t)}, ${!b ? 'frei' : mehr ? `${b} von ${n} Betten belegt` : `belegt, ${euro(p)}`}">${+t.slice(8)}<small>${!b ? '' : mehr ? `${b}/${n}` : zahlText(Math.round(p)) + '\u00a0€'}</small></button>`;
  });
  const preise = bisN(n).map(nr => R.preis(o, art, nr)), preis = mehr ? kal.preis ?? gleicherPreis(preise) : R.preis(o, art, kal.nr);
  const preisFeld = feld('kalpreis' + (art === 'ferien' ? '' : 'M'), !mehr && n > 1 ? `${K.preis}, ${esc(platzName(o, art, kal.nr))}` : K.preis, '€', fuerFeld(preis, ''), mehr && preis == null && preise.some(x => x != null) ? 'Leer: Jedes Bett behält seinen eigenen Preis.' : '');
  return `<h2>${K.titel}</h2><div class="karte kalender" data-kal="${art}">
    ${mehr ? `<div class="paar zwei">${feld('bettenzahl', 'Wie viele Betten?', 'Betten', kal.zahl || '')}${preisFeld}</div>
    <details class="welche"${kal.wahl.length ? ' open' : ''}><summary>Bestimmte Betten auswählen</summary><p class="hinweis">Muss nicht sein. Ohne Auswahl nimmt die App Betten, die frei sind.</p><div class="wahl betten" role="group" aria-label="Bestimmte Betten">${bisN(n).map(i => `<button type="button" data-nr="${i}" aria-label="Bett ${i}" aria-pressed="${kal.wahl.includes(i)}">${i}</button>`).join('')}</div></details>`
    : `${n > 1 ? `<div class="wahl" role="group" aria-label="${K.gruppe}">${bisN(n).map(i => `<button type="button" data-nr="${i}" aria-pressed="${kal.nr === i}">${esc(platzName(o, art, i))}</button>`).join('')}</div>${art === 'ferien' ? `<a class="textlink" href="#/bearbeiten/${encodeURIComponent(o.id)}/ferien">Wohnungen umbenennen</a>` : ''}` : ''}${preisFeld}`}
    <button type="button" class="knopf voll" data-buchen>${K.ein} und ${K.aus} wählen</button>
    ${raster}
    <div class="tagfeld">${buchungen(o, art, kal.tag).map((g, i) => buchungKarte(o, art, g, i)).join('')}</div>
    <dl class="werte"><div class="summe"><dt>${mehr ? `${monatsname(kal.monat)}, alle Betten` : n > 1 ? esc(platzName(o, art, kal.nr)) : monatsname(kal.monat)}<small>${mehr ? tageText(o, kal.monat) : belegtText(eine.naechte, art)}</small></dt><dd class="gut">${euro(eine.summe)}</dd></div>
    ${!mehr && n > 1 ? `<div><dt>Alle ${n} zusammen<small>${belegtText(alle.naechte, art)}</small></dt><dd>${euro(alle.summe)}</dd></div>` : ''}</dl>
    <p class="hinweis">${mehr ? `${n - 1}/${n} heißt: ${n - 1} von ${n} Betten sind belegt. ` : ''}Tipp irgendeinen Tag einer Buchung an, um Preis, ${K.ein} oder ${K.aus} zu ändern oder sie zu entfernen. ${o[K.k] ? `Oben zählt, was im ${monatsname(heute())} im Kalender steht.` : 'Sobald hier etwas eingetragen ist, rechnet die App oben mit dem Kalender.'}</p></div>`;
}
// Unter dem Kalender: jede Buchung am angetippten Tag
function buchungKarte(o, art, g, i) {
  const K = KAL[art], t = kale[art].tag, dauer = tageDazwischen(g.von, g.bis).length, p = gleicherPreis(g.nrs.map(nr => preisAm(o, art, nr, t)));
  return `<div class="tagpreis" data-buchung="${i}" data-nrs="${g.nrs}" data-von="${g.von}" data-bis="${g.bis}"><p>${viele(o, art) ? `<b>${stueck(g.nrs.length, 'Bett', 'Betten')}</b> (${g.nrs.length === 1 ? 'Bett' : 'Betten'} ${nummern(g.nrs)})<br>` : ''}${K.ein} <b>${kurzTag(g.von)}</b>, ${K.aus} <b>${kurzTag(g.bis)}</b>, ${tageWort(dauer, art)}</p>
    ${ertragText(ertrag(g.nrs, g.von, g.bis, (nr, x) => preisAm(o, art, nr, x)), art)}
    ${textfeld(`wer${art === 'ferien' ? '' : 'M'}${i || ''}`, 'Wer zieht ein?', g.name, 'Name oder Firma')}
    ${feld(`tagpreis${art === 'ferien' ? '' : 'M'}${i || ''}`, `Preis${viele(o, art) ? ' pro Bett' : ''} am ${kurzTag(t)}`, '€', fuerFeld(p, ''), p == null ? 'Die Betten haben verschiedene Preise.' : '')}
    ${dauer > 1 ? `<button type="button" class="knopf still" data-ganz>Preis für alle ${tageWort(dauer, art)}</button>` : ''}
    <button type="button" class="knopf still" data-anfang>${K.ein} ändern</button><button type="button" class="knopf still" data-ende>${K.aus} ändern</button><button type="button" class="knopf still" data-frei>Eintrag entfernen</button></div>`;
}
// Seite neu zeichnen, aber der Kalender k bleibt stehen und bekommt nur einzelne Teile neu (sonst geht die Tastatur zu)
function rundherum(o, art, k, teile) {
  const t = document.createElement('template'); t.innerHTML = objektHtml(o);
  const nk = t.content.querySelector(`.kalender[data-kal=${art}]`), neue = [...t.content.children], i = neue.indexOf(nk), oben = k.getBoundingClientRect().top;
  [...seite.children].forEach(e => { if (e !== k) e.remove(); });
  k.before(...neue.slice(0, i)); k.after(...neue.slice(i + 1));
  scrollBy({ top: k.getBoundingClientRect().top - oben, behavior: 'instant' });
  for (const w of teile) { const x = w.replace('.kalender', ':scope'); k.querySelector(x).replaceWith(nk.querySelector(x)); }
  // Der andere Kalender wurde neu gezeichnet und muss wieder reagieren
  for (const a of Object.keys(KAL)) if (a !== art && o[a] >= 1) kalenderTippen(o, a);
}
const ertragText = (e, art) => `<dl class="werte ertrag"><div><dt>Pro Woche</dt><dd>${euro(e.woche)}</dd></div><div class="summe"><dt>Gesamt, ${tageWort(e.tage, art)}</dt><dd class="gut">${euro(e.summe)}</dd></div></dl>`;
// Was eine Buchung bringt: zusammen und auf eine Woche gerechnet
function ertrag(nrs, von, bis, preis) {
  const tage = tageDazwischen(von, bis), summe = nrs.reduce((s, nr) => s + tage.reduce((x, t) => x + preis(nr, t), 0), 0);
  return { tage: tage.length, summe, woche: summe / tage.length * 7 };
}
// Die Buchung, die in einer Karte steht
const ausKarte = (o, art, b) => { const { nrs, von, bis } = b.dataset; return { von, bis, nrs: nrs.split(',').map(Number), name: o[KAL[art].namen]?.[nrs.split(',')[0]]?.[von] || '' }; };
const benennen = (wer, nrs, von, name) => { for (const nr of nrs) if (name) (wer[nr] ??= {})[von] = name; else if (wer[nr]) delete wer[nr][von]; };
function kalenderTippen(o, art) {
  const K = KAL[art], kal = kalStand(o, art), mehr = viele(o, art), n = anzahlVon(o, art), da = `.kalender[data-kal=${art}]`, k = seite.querySelector(da), preis = k.querySelector('[id^=kalpreis]'), zahl = k.querySelector('#bettenzahl');
  // Neu zeichnen, ohne dass der Kalender unter dem Finger wegrutscht
  const neu = wahl => {
    const vorher = k.getBoundingClientRect().top; objektSeite(o);
    const x = seite.querySelector(da); scrollBy({ top: x.getBoundingClientRect().top - vorher, behavior: 'instant' });
    x.querySelector(wahl)?.focus({ preventScroll: true });
  };
  let ersterPreis = mehr && !(o.monteurPreis > 0);
  k.addEventListener('input', e => {
    const i = e.target, z = R.zahl(i.value);
    if (i === zahl) {
      const gut = Number.isInteger(z) && z >= 1 && z <= n; fehler(i, i.value.trim() && !gut ? `Es gibt ${n} Betten` : '');
      kal.zahl = gut ? z : 0; kal.wahl = []; k.querySelectorAll('[data-nr]').forEach(b => b.setAttribute('aria-pressed', false));
    } else if (i === preis) {
      fehler(i, ''); if (mehr) kal.preis = z > 0 ? z : null;
      if (!(z > 0)) return;
      if (mehr) { if (!ersterPreis) return; o.monteurPreis = z; }
      // Bei einer Wohnung gehört der Preis oben dazu und wird gleich gemerkt
      else if (o[art] === 1) o[art + 'Preis'] = z; else o[art + 'Preise'] = { ...o[art + 'Preise'], [kal.nr]: z };
      if (speichern()) rundherum(o, art, k, ['.tage', '.kalender > .werte']);
    } else if (i.id.startsWith('wer')) {
      const g = ausKarte(o, art, i.closest('[data-buchung]'));
      kalAendern(o, art, (x, s, wer) => { for (const nr of g.nrs) (s[nr] ??= {})[g.von] = 1; benennen(wer, g.nrs, g.von, i.value.trim().slice(0, 60)); });
    } else if (i.id.startsWith('tagpreis')) {
      if (z == null) { fehler(i, ''); return; }
      if (!(z >= 0)) { fehler(i, 'Bitte nur eine Zahl eingeben'); return; }
      fehler(i, ''); const g = ausKarte(o, art, i.closest('[data-buchung]'));
      if (kalAendern(o, art, x => { for (const nr of g.nrs) x[nr][kal.tag] = z; })) {
        rundherum(o, art, k, ['.tage', '.kalender > .werte']);
        i.closest('[data-buchung]').querySelector('.ertrag').outerHTML = ertragText(ertrag(g.nrs, g.von, g.bis, (nr, x) => preisAm(o, art, nr, x)), art);
      }
    }
  });
  // Leer gelassen: der alte Preis gilt weiter und steht wieder da
  k.addEventListener('focusout', e => {
    if (!e.target.id?.startsWith('tagpreis') || e.target.value.trim()) return;
    const g = ausKarte(o, art, e.target.closest('[data-buchung]')); e.target.value = fuerFeld(gleicherPreis(g.nrs.map(nr => preisAm(o, art, nr, kal.tag))), '');
  });
  const buchen = von => {
    if (mehr && !kal.wahl.length && !kal.zahl) { fehler(zahl, `Bitte 1 bis ${n} eintragen`); zahl.focus(); return; }
    const nrs = !mehr ? [kal.nr] : kal.wahl.length ? kal.wahl : bisN(n), wert = nr => mehr ? kal.preis ?? R.preis(o, art, nr) : R.zahl(preis.value);
    if (!nrs.every(nr => wert(nr) > 0)) { fehler(preis, `Erst den ${K.preis} eintragen`); preis.focus(); return; }
    zeitraum(o, art, { nrs, zahl: mehr && !kal.wahl.length ? kal.zahl : nrs.length, von, monat: kal.monat, preis: wert }, (a, b, frei, name) => {
      const ok = kalAendern(o, art, (x, s, wer) => { benennen(wer, frei, a, name); for (const nr of frei) { for (const t of tageDazwischen(a, b)) (x[nr] ??= {})[t] = wert(nr); (s[nr] ??= {})[a] = 1; if (x[nr][b] != null) s[nr][b] = 1; } });
      if (ok) { kal.tag = a; kal.monat = a.slice(0, 7); melden(`Eingetragen: ${mehr ? stueck(frei.length, 'Bett', 'Betten') + ', ' : ''}${kurzTag(a)} bis ${kurzTag(b)}`); }
      neu(`[data-tag="${a}"]`);
    });
  };
  k.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset;
    if (d.nr && mehr) {
      const nr = +d.nr; kal.wahl = kal.wahl.includes(nr) ? kal.wahl.filter(x => x !== nr) : [...kal.wahl, nr].sort((x, y) => x - y);
      b.setAttribute('aria-pressed', kal.wahl.includes(nr)); kal.zahl = kal.wahl.length || n; zahl.value = kal.zahl; fehler(zahl, ''); return;
    }
    if (d.nr) { kal.nr = +d.nr; kal.tag = null; return neu(`[data-nr="${kal.nr}"]`); }
    if (d.weiter) { kal.tag = null; kal.monat = monatPlus(kal.monat, +d.weiter); return neu(`[data-weiter="${d.weiter}"]`); }
    if ('buchen' in d) return buchen();
    if (d.tag) {
      // Belegter Tag: Buchung zeigen. Freier Tag: Das ist schon der Einzug
      if (buchungen(o, art, d.tag).length) { kal.tag = d.tag; return neu(`[data-tag="${d.tag}"]`); }
      return buchen(d.tag);
    }
    const karte = b.closest('[data-buchung]'); if (!karte) return;
    const g = ausKarte(o, art, karte);
    const weg = (x, s, wer) => { benennen(wer, g.nrs, g.von, ''); for (const nr of g.nrs) { for (const t of tageDazwischen(g.von, g.bis)) delete x[nr][t]; if (s[nr]) delete s[nr][g.von]; } };
    if ('ganz' in d) {
      const jeder = Object.fromEntries(g.nrs.map(nr => [nr, preisAm(o, art, nr, kal.tag)]));
      if (kalAendern(o, art, x => { for (const nr of g.nrs) for (const t of tageDazwischen(g.von, g.bis)) x[nr][t] = jeder[nr]; })) melden('Preis gilt für alle ' + K.tage[1]);
      neu(`[data-tag="${kal.tag}"]`);
    } else if ('frei' in d) {
      if (!await fragen(`${viele(o, art) ? stueck(g.nrs.length, 'Bett', 'Betten') + ' vom' : 'Buchung vom'} ${kurzTag(g.von)} bis ${kurzTag(g.bis)} entfernen?`, 'Entfernen')) return;
      if (kalAendern(o, art, weg)) melden('Wieder frei');
      const t = kal.tag; neu(`[data-tag="${t}"]`);
    } else if ('ende' in d || 'anfang' in d) {
      const vorn = 'anfang' in d;
      // Bisherige Tage behalten ihren Preis, neue bekommen den vom nächsten Tag der Buchung
      const alt = Object.fromEntries(g.nrs.map(nr => [nr, { ...o[K.k][nr] }])), wert = (nr, t) => alt[nr][t < g.von ? g.von : t < g.bis ? t : tagPlus(g.bis, -1)];
      zeitraum(o, art, { nrs: g.nrs, zahl: g.nrs.length, von: vorn ? null : g.von, fest: vorn ? g.bis : null, bisher: g, monat: (vorn ? g.von : g.bis).slice(0, 7), preis: wert }, (a, bis, nrs) => {
        if (kalAendern(o, art, (x, s, wer) => { weg(x, s, wer); benennen(wer, nrs, a, g.name); for (const nr of nrs) { x[nr] ??= {}; for (const t of tageDazwischen(a, bis)) x[nr][t] = wert(nr, t); (s[nr] ??= {})[a] = 1; if (x[nr][bis] != null) s[nr][bis] = 1; } })) melden(vorn ? `${K.ein} ist jetzt am ${kurzTag(a)}` : `${K.aus} ist jetzt am ${kurzTag(bis)}`);
        if (kal.tag < a || kal.tag >= bis) { kal.tag = a; kal.monat = a.slice(0, 7); }
        neu(`[data-tag="${kal.tag}"]`);
      });
    }
  });
}
// Fenster mit drei Schritten: Einzug, Auszug, dann was es bringt mit OK. Danach geht es zurück in den Gesamtkalender
function zeitraum(o, art, { nrs, zahl, von, fest, bisher, monat, preis }, fertig) {
  const K = KAL[art], mehr = viele(o, art), wer = mehr ? stueck(zahl, 'Bett', 'Betten') : anzahlVon(o, art) > 1 ? esc(platzName(o, art, nrs[0])) : '';
  const frei = (nr, t) => preisAm(o, art, nr, t) == null || !!bisher && t >= bisher.von && t < bisher.bis;
  let ein = von, ansicht = von && !bisher ? von.slice(0, 7) : monat;
  const freie = t => nrs.filter(nr => frei(nr, t));
  // Bis wann bleiben genug Betten durchgehend frei?
  const durch = (a, b) => nrs.filter(nr => tageDazwischen(a, b).every(t => frei(nr, t)));
  function grenze() { let l = nrs, t = ein; for (let i = 0; i < 730; i++) { l = l.filter(nr => frei(nr, t)); if (l.length < zahl) return t; t = tagPlus(t, 1); } return t; }
  // Nur den Einzug ändern (fest = bisheriger Auszug): wie weit davor ist noch frei?
  let frueh = fest && bisher.von; if (fest) for (let i = 0; i < 730 && nrs.every(nr => frei(nr, tagPlus(frueh, -1))); i++) frueh = tagPlus(frueh, -1);
  const zeichnen = wahl => {
    const letzter = ein && grenze(), knapp = ein && letzter < tagPlus(ein, 730);
    // Bei Monteuren sind 7 Tage der Normalfall: ein Knopf statt den Auszug zu suchen
    const woche = art === 'monteur' && ein && !fest ? tagPlus(ein, 7) : null;
    blatt.innerHTML = `<h2 id="blatt-titel" tabindex="-1">Wann ist ${K.die} ${ein ? K.aus : K.ein}?</h2>
      <p class="hinweis schritt">${ein ? `${wer ? wer + ', ' : ''}${K.ein} am ${kurzTag(ein)}<br>Der Tag ${art === 'ferien' ? 'der Abreise' : 'des Auszugs'} wird nicht berechnet.` : `${wer ? wer + (fest ? ', ' : '. ') : ''}${fest ? `${K.aus} bleibt am ${kurzTag(fest)}<br>` : ''}Tipp den ${fest ? 'neuen ' : ''}Tag an.`}</p>
      ${woche ? `<button type="button" class="knopf voll" data-woche${woche <= letzter ? '' : ' disabled'}>7 Tage buchen</button><p class="hinweis oder">${woche <= letzter ? `Auszug wäre dann der ${kurzTag(woche)}<br>Andere Dauer? Tipp den Auszug selbst an:` : '7 Tage gehen hier nicht. Tipp den Auszug selbst an:'}</p>` : ''}
      <div class="kalender waehlen" data-kal="${art}">${tageRaster(ansicht, t => {
        const f = ein ? 0 : freie(t).length, geht = fest ? t >= frueh && t < fest : ein ? t > ein && t <= letzter : f >= zahl, dran = !!ein && t === ein, jetzt = bisher && t === (fest ? bisher.von : bisher.bis);
        return `<button type="button" data-tag="${t}"${geht ? '' : ' disabled'} class="${dran ? 'ein ' : ''}${bisher && t >= bisher.von && t < bisher.bis && !dran ? 'dazwischen ' : ''}${jetzt ? 'gewaehlt ' : ''}${t === heute() ? 'heute' : ''}" aria-label="${+t.slice(8)}. ${monatsname(t)}${dran ? ', ' + K.ein : jetzt ? `, bisher ${fest ? K.ein : K.aus}` : geht ? '' : ', nicht möglich'}">${+t.slice(8)}<small>${!ein && !fest && f < nrs.length ? f ? f + ' frei' : 'belegt' : ''}</small></button>`;
      })}</div>
      ${knapp ? `<p class="hinweis">Spätestens am ${kurzTag(letzter)}, danach ist ${mehr ? 'nicht mehr genug frei' : 'schon belegt'}.</p>` : ''}
      <div class="knoepfe">${ein && !bisher ? `<button type="button" class="knopf still" data-zurueck>${K.ein} ändern</button>` : ''}<button type="button" class="knopf still" data-zu>Abbrechen</button></div>`;
    blatt.querySelector('[data-woche]')?.addEventListener('click', () => pruefSchritt(woche));
    blatt.querySelector('.kalender').onclick = e => {
      const b = e.target.closest('button'); if (!b || b.disabled) return;
      if (b.dataset.weiter) { ansicht = monatPlus(ansicht, +b.dataset.weiter); return zeichnen(`[data-weiter="${b.dataset.weiter}"]`); }
      if (!ein) { ein = b.dataset.tag; return fest ? pruefSchritt(fest) : zeichnen(); }
      pruefSchritt(b.dataset.tag);
    };
    blatt.querySelector('[data-zurueck]')?.addEventListener('click', () => { ansicht = ein.slice(0, 7); ein = null; zeichnen(); });
    blattAuf(); if (wahl) blatt.querySelector(wahl)?.focus({ preventScroll: true });
  };
  // Dritter Schritt: Woche und Gesamt ansehen, erst OK trägt ein
  let name = '';
  const pruefSchritt = aus => {
    const betten = durch(ein, aus).slice(0, zahl);
    blatt.innerHTML = `<h2 id="blatt-titel" tabindex="-1">Passt das?</h2>
      <p class="schritt">${wer ? `<b>${wer}</b><br>` : ''}${K.ein} <b>${kurzTag(ein)}</b>, ${K.aus} <b>${kurzTag(aus)}</b></p>
      ${ertragText(ertrag(betten, ein, aus, preis), art)}
      ${bisher ? '' : textfeld('werNeu', 'Wer zieht ein?', name, 'Name oder Firma, kann leer bleiben')}
      <p class="hinweis">Das sind deine Einnahmen, Kosten und Kredit sind noch nicht abgezogen.</p>
      <div class="knoepfe"><button type="button" class="knopf voll" data-ok>OK</button><button type="button" class="knopf still" data-zurueck>${fest ? K.ein : K.aus} ändern</button><button type="button" class="knopf still" data-zu>Abbrechen</button></div>`;
    blatt.querySelector('#werNeu')?.addEventListener('input', i => { name = i.target.value.trim().slice(0, 60); });
    blatt.querySelector('[data-ok]').onclick = () => { blatt.close(); fertig(ein, aus, betten, name); };
    blatt.querySelector('[data-zurueck]').onclick = () => { if (fest) ein = null; zeichnen(); };
    blattAuf();
  };
  // Getippter freier Tag reicht nicht für alle Betten: dann den Einzug neu wählen lassen
  if (ein && !bisher && freie(ein).length < zahl) ein = null;
  zeichnen();
}

/* ---------- Felder ---------- */
const fuerFeld = (n, k) => n == null ? '' : k === '%' ? String(n).replace('.', ',') : n.toLocaleString('de-DE', { maximumFractionDigits: 2 });
function feld(id, label, einheit, wert, hilfe = '') {
  return `<div class="feld"><label for="${id}">${label}</label><div class="eingabe"><input id="${id}" name="${id}" inputmode="decimal" autocomplete="off" data-zahl="${einheit}" value="${esc(wert)}"><span>${einheit}</span></div>${hilfe ? `<small>${hilfe}</small>` : ''}</div>`;
}
const textfeld = (id, label, wert, platz) => `<div class="feld"><label for="${id}">${label}</label><div class="eingabe"><input id="${id}" name="${id}" autocomplete="off" maxlength="120" placeholder="${platz}" value="${esc(wert)}"></div></div>`;
function lesen(input) {
  const n = R.zahl(input.value, input.dataset.zahl === '%');
  const schlecht = n != null && !(n >= 0), zuViel = input.name.endsWith('Tage') && n > 31;
  fehler(input, schlecht ? 'Bitte nur eine Zahl eingeben' : zuViel ? 'Höchstens 31' : '');
  return schlecht || zuViel ? NaN : n;
}
// Was noch gebraucht wird: leicht rot, mit „fehlt noch“ im leeren Feld, sonst am Namen
function fehltNoch(form, liste) {
  form.querySelectorAll('.feld').forEach(f => {
    const i = f.querySelector('input, select, textarea'), l = f.querySelector('label');
    if (!i || !l) return;
    const leer = !i.value.trim(), text = (leer || i.name === 'adresse') && liste[i.name], imFeld = text && leer && i.matches('input');
    f.classList.toggle('offen', !!text);
    if (i.matches('input')) { i.dataset.sonst ??= i.placeholder; i.placeholder = imFeld ? 'fehlt noch' : i.dataset.sonst; }
    if (text && !imFeld) l.dataset.fehlt = text; else delete l.dataset.fehlt;
    if (imFeld && text !== 'fehlt noch') f.dataset.tipp = text; else delete f.dataset.tipp;
  });
}
function fehler(input, text) {
  const f = input.closest('.feld'); let s = f.querySelector('.fehler');
  input.parentElement.classList.toggle('falsch', !!text); input.setAttribute('aria-invalid', !!text);
  if (!text) { s?.remove(); return; }
  if (!s) { s = document.createElement('small'); s.className = 'fehler'; f.append(s); }
  s.textContent = text;
}
// Beim Verlassen schön schreiben: 250000 -> 250.000
seite.addEventListener('focusout', e => {
  if (!e.target.dataset?.zahl) return;
  const n = lesen(e.target); if (n != null && !isNaN(n)) e.target.value = fuerFeld(n, e.target.dataset.zahl);
});

/* ---------- Eintragen und bearbeiten ---------- */
function formular(o, neu, teil = '') {
  const schluessel = neu ? 'neu' : o.id;
  if (neu && Object.keys(o).length) delete daten.entwuerfe.neu;
  const entwurf = daten.entwuerfe[schluessel];
  const f = (k, l, e, h) => feld(k, l, e, fuerFeld(o[k], e === '%' ? '%' : ''), h);
  // Alles Weitere ist zugeklappt, unter der Überschrift steht der Stand
  const block = (k, titel, inhalt) => `<details class="teil" data-teil="${k}"${k === teil ? ' open' : ''}><summary><span>${titel}<small></small></span></summary>${inhalt}</details>`;
  seite.innerHTML = `<div class="titel"><a class="zurueck" href="${neu ? '#/' : '#/objekt/' + encodeURIComponent(o.id)}">‹ Zurück</a><h1>${neu ? 'Objekt eintragen' : 'Objekt bearbeiten'}</h1><p>${neu ? 'Tipp eine Zeile an, um sie auszufüllen. Nur der Name muss sein.' : 'Tipp eine Zeile an, um sie zu ändern. Jede Änderung wird sofort gespeichert.'}</p></div>
    <form novalidate class="bloecke"><section>${textfeld('name', 'Name', o.name, 'z. B. Wohnung Lindenstraße')}${textfeld('adresse', 'Adresse', o.adresse, 'Straße, Ort')}</section>
    ${block('wohnungen', 'Wohnungen, fest vermietet', `${f('wohnungen', 'Wie viele?', 'Stück')}<div class="einzeln" data-art="wohnungen"></div>${f('miete', 'Kaltmiete im Monat', '€', 'Ohne Nebenkosten')}<p class="hinweis" id="mietsumme" role="status"></p>${f('eigen', 'Eigenbedarf', 'Stück', 'Wohnungen, in denen du selbst wohnst. Oben nicht mitzählen.')}`)}
    ${block('ferien', 'Ferienwohnungen', `${f('ferien', 'Wie viele?', 'Stück', 'Ist eine fest vermietet? Dann zähl sie oben bei den Wohnungen mit.')}<div class="paar">${f('ferienPreis', 'Preis pro Nacht', '€')}${f('ferienTage', 'Belegt im Monat', 'Nächte', 'Im Schnitt, pro Ferienwohnung')}</div><div class="einzeln" data-art="ferien"></div><p class="hinweis">Genauer geht es mit dem Kalender auf der Seite des Hauses.</p>`)}
    ${block('monteur', 'Bettvermietung (Monteure)', `${f('monteur', 'Wie viele Betten?', 'Stück', 'Alle Betten im Haus zusammen, nicht die Zimmer')}<div class="paar">${f('monteurPreis', 'Preis pro Tag', '€', 'Für ein Bett')}${f('monteurTage', 'Belegt im Monat', 'Tage', 'Im Schnitt, pro Bett')}</div><details class="welche" hidden><summary>Betten mit eigenem Preis</summary><div class="einzeln" data-art="monteur"></div></details><p class="hinweis">Genauer geht es mit dem Kalender auf der Seite des Hauses.</p>`)}
    ${block('park', 'Parkplätze', `<div class="paar zwei">${f('parkBelegt', 'Vermietet', 'Stück')}${f('parkFrei', 'Noch frei', 'Stück')}</div>${f('parkPreis', 'Preis für einen Parkplatz im Monat', '€', 'Kommt zur Miete dazu. Ist er schon in der Kaltmiete drin, trag 0 ein.')}`)}
    ${block('kredit', 'Kredit und Kosten', `${f('kosten', 'Kosten im Monat, die du selbst zahlst', '€', 'Zum Beispiel Verwaltung und Rücklage')}${f('rate', 'Kreditrate im Monat', '€', 'Zinsen und Tilgung zusammen')}<div class="paar">${f('restschuld', 'Restschuld', '€', '0, wenn abbezahlt')}<div class="feld"><label for="stand">Restschuld am</label><div class="eingabe"><input type="date" id="stand" name="stand" value="${esc(o.stand || heute())}" max="${heute()}"></div></div></div>
    <div class="paar">${f('zins', 'Zinssatz im Jahr', '%')}${f('tilgung', 'Tilgung im Monat', '€')}</div><p class="hinweis" id="tilginfo" role="status"></p>`)}
    ${block('wert', 'Kaufpreis und Wert', `<div class="paar">${f('kaufpreis', 'Kaufpreis', '€')}${f('wert', 'Heutiger Wert', '€', 'Leer lassen, wenn du ihn nicht kennst')}</div>`)}
    ${block('notizen', 'Notiz', `<div class="feld"><div class="eingabe"><textarea id="notiz" name="notiz" aria-label="Notiz" rows="3" maxlength="2000">${esc(o.notiz)}</textarea></div></div>`)}
    <div class="knoepfe"><button class="knopf">${neu ? 'Speichern' : 'Fertig'}</button>${neu ? '' : '<button type="button" class="knopf still" id="zurueck" hidden>Änderungen zurücknehmen</button><button type="button" class="knopf weg">Löschen</button>'}</div></form>`;
  const form = seite.querySelector('form');
  // Angefangenes bleibt erhalten, auch wenn die App geschlossen wird
  const merken = () => {
    if (!neu) return sofort();
    daten.entwuerfe[schluessel] = Object.fromEntries([...form.elements].filter(i => i.name).map(i => [i.name, i.value])); speichern();
  };
  // Eigene Immobilie bearbeiten: jede Änderung gilt sofort. Was keine gültige Zahl ist, lässt den alten Wert stehen
  const vorher = o;
  const sofort = () => {
    const { n } = auslesen(false), alt = daten.objekte;
    daten.objekte = alt.map(x => x.id === n.id ? n : x);
    if (!speichern()) { daten.objekte = alt; return false; }
    o = n; form.querySelector('#zurueck').hidden = false; return true;
  };
  // Ab zwei Wohnungen oder Betten: für jede ein eigenes Preisfeld
  const einzeln = (werte = {}) => form.querySelectorAll('.einzeln').forEach(b => {
    const a = b.dataset.art, n = R.zahl(form.elements[a].value), anzahl = n >= 2 ? Math.min(60, Math.floor(n)) : 0, mitName = a !== 'monteur';
    if (b.querySelectorAll('[data-zahl]').length !== anzahl) {
      const merk = JSON.parse(b.dataset.merk || '{}'); b.querySelectorAll('input').forEach(i => { merk[i.name] = i.value; }); b.dataset.merk = JSON.stringify(merk);
      const wert = nr => { const k = `${a}Preis_${nr}`; return werte[k] ?? merk[k] ?? fuerFeld(o[a + 'Preise']?.[nr], ''); };
      const name = nr => { const k = `${a}Titel_${nr}`; return werte[k] ?? merk[k] ?? o[a + 'Titel']?.[nr] ?? ''; };
      b.innerHTML = !anzahl ? '' : mitName ? `<div class="spalten" aria-hidden="true"><span>Name</span><span>${a === 'ferien' ? 'Eigener Preis' : 'Kaltmiete'}</span></div>${bisN(anzahl).map(nr => `<div class="platz">${textfeld(`${a}Titel_${nr}`, `Name von Wohnung ${nr}`, name(nr), `Wohnung ${nr}`).replace('maxlength="120"', 'maxlength="40"')}${feld(`${a}Preis_${nr}`, `${a === 'ferien' ? 'Eigener Preis' : 'Kaltmiete'} von Wohnung ${nr}`, '€', wert(nr))}</div>`).join('')}<p class="hinweis">${a === 'ferien' ? 'Ohne eigenen Preis gilt der Preis oben.' : 'Beim Namen zum Beispiel „Penthouse“ oder „Erdgeschoss links“. Steht eine leer, trag 0 ein.'}</p>`
        : `<p class="hinweis">Leer heißt: Der Preis oben gilt.</p><div class="paar">${bisN(anzahl).map(nr => feld(`${a}Preis_${nr}`, `Bett ${nr}`, '€', wert(nr))).join('')}</div>`;
    }
    if (!mitName) b.closest('details').hidden = !anzahl;
    b.querySelectorAll('[data-zahl]').forEach(i => { i.dataset.sonst = i.placeholder = form.elements[a + 'Preis']?.value || ''; });
  });
  // Rate = Zinsen + Tilgung: Eins von beiden reicht, das andere rechnet die App aus
  let fuehrt = 'rate';
  const kreditRechnen = feldName => {
    const el = form.elements, z = k => R.zahl(el[k].value, k === 'zins'), schuld = z('restschuld'), zinssatz = z('zins'), info = form.querySelector('#tilginfo');
    const zinsen = schuld > 0 && zinssatz >= 0 && zinssatz != null ? schuld * zinssatz / 1200 : null;
    if (feldName === 'rate') fuehrt = z('rate') == null && z('tilgung') != null ? 'tilgung' : 'rate';
    if (feldName === 'tilgung') fuehrt = z('tilgung') != null && (zinsen != null || z('rate') == null) ? 'tilgung' : 'rate';
    const setz = (k, n) => { if (document.activeElement !== el[k]) { el[k].value = fuerFeld(Math.round(n * 100) / 100, ''); fehler(el[k], ''); } };
    const zuKlein = zinsen != null && fuehrt === 'rate' && z('rate') != null && z('rate') < zinsen - .005;
    if (zinsen != null && fuehrt === 'tilgung' && z('tilgung') >= 0 && z('tilgung') != null) setz('rate', zinsen + z('tilgung'));
    else if (zinsen != null && fuehrt === 'rate' && z('rate') >= 0 && z('rate') != null) { if (zuKlein) { if (document.activeElement !== el.tilgung) el.tilgung.value = ''; } else setz('tilgung', z('rate') - zinsen); }
    const t = z('tilgung');
    info.classList.toggle('minus', zuKlein);
    info.textContent = zuKlein ? `Die Rate ist zu niedrig. Allein die Zinsen sind ${euro(zinsen)} im Monat.`
      : zinsen != null && t > 0 ? `${euro(zinsen)} Zinsen + ${euro(t)} Tilgung = ${euro(zinsen + t)} Rate im Monat. Die Tilgung sind ${zahlText(t * 1200 / schuld, 1)}\u00a0% im Jahr.`
      : 'Trag Restschuld, Zinssatz und entweder Rate oder Tilgung ein. Den Rest rechnet die App aus.';
  };
  if (entwurf) {
    for (const [k, v] of Object.entries(entwurf)) { const i = form.elements.namedItem(k); if (i) i.value = v; }
    form.insertAdjacentHTML('beforebegin', '<div class="entwurf"><p>' + (neu ? 'Deine angefangenen Eingaben sind noch da. Zum Übernehmen unten auf „Speichern“ tippen.' : 'Deine angefangenen Eingaben sind jetzt gespeichert.') + '</p><button type="button" class="knopf still">' + (neu ? 'Verwerfen' : 'Zurücknehmen') + '</button></div>');
    seite.querySelector('.entwurf button').onclick = () => { if (!neu) return form.querySelector('#zurueck').click(); delete daten.entwuerfe[schluessel]; speichern(); formular({}, neu); };
  } else if (neu && Object.keys(o).length) merken();
  einzeln(entwurf);
  if (!form.elements.rate.value) fuehrt = 'tilgung';
  kreditRechnen();
  form.addEventListener('input', e => { einzeln(); if (['rate', 'tilgung', 'restschuld', 'zins'].includes(e.target.name)) kreditRechnen(e.target.name); });
  form.addEventListener('input', merken);
  const offen = () => {
    const z = k => R.zahl(form.elements[k].value), l = { name: 'fehlt noch' }, da = k => z(k) > 0, noch = 'fehlt noch';
    if (!hatStrasse({ adresse: form.elements.adresse.value })) l.adresse = form.elements.adresse.value.trim() ? 'Straße fehlt noch' : noch;
    for (const a of ['ferien', 'monteur']) if ([a, a + 'Preis', a + 'Tage'].some(da) && !(o[KAL[a].k] && da(a))) for (const k of [a, a + 'Preis', a + 'Tage']) l[k] = noch;
    // Hat jede ihren eigenen Preis, braucht es den für alle nicht
    form.querySelectorAll('.einzeln').forEach(b => { const i = [...b.querySelectorAll('[data-zahl]')]; if (i.length && i.every(x => x.value.trim())) delete l[b.dataset.art + 'Preis']; });
    if (da('monteur') && z('miete') != null && !da('monteurPreis') && !da('monteurTage')) for (const k of ['monteur', 'monteurPreis', 'monteurTage']) delete l[k];
    const mieten = [...form.querySelectorAll('.einzeln[data-art=wohnungen] [data-zahl]')], volle = mieten.filter(i => R.zahl(i.value) >= 0 && i.value.trim()), alleDa = mieten.length > 0 && volle.length === mieten.length;
    const gesamt = form.elements.miete.closest('.feld'), msumme = volle.reduce((x, i) => x + R.zahl(i.value), 0);
    // Hat jede Wohnung ihre Miete, zählt die Summe. Vorher zählt die Miete für alle zusammen
    gesamt.hidden = alleDa || mieten.length > 0 && z('miete') == null && document.activeElement !== form.elements.miete;
    gesamt.querySelector('label').textContent = mieten.length ? 'Bisher: Kaltmiete für alle zusammen' : 'Kaltmiete im Monat';
    gesamt.querySelector('small').textContent = mieten.length ? 'Sie gilt, bis oben jede Wohnung ihre Miete hat.' : 'Ohne Nebenkosten';
    form.querySelector('#mietsumme').textContent = alleDa ? `Zusammen ${euro(msumme)} im Monat` : '';
    if (da('wohnungen')) { if (!mieten.length) l.miete = noch; else if (z('miete') == null) for (const i of mieten) l[i.name] = noch; }
    else if (!da('ferien') && !da('monteur') && !da('eigen')) l.miete = 'Oder unten Ferienwohnungen oder Bettvermietung eintragen';
    if (z('restschuld') !== 0) l.rate = l.restschuld = l.zins = noch;
    if (da('parkBelegt')) l.parkPreis = noch;
    fehltNoch(form, l);
    // Stand je Zeile, damit er nichts aufklappen muss
    const m = alleDa ? msumme : z('miete'), rate = z('rate');
    const stand = {
      wohnungen: [da('wohnungen') ? stueck(z('wohnungen'), 'Wohnung', 'Wohnungen') : '', m != null ? euro(m) : '', da('eigen') ? `${zahlText(z('eigen'))} Eigenbedarf` : ''],
      ferien: [da('ferien') ? stueck(z('ferien'), 'Wohnung', 'Wohnungen') : ''], monteur: [da('monteur') ? stueck(z('monteur'), 'Bett', 'Betten') : ''],
      park: [da('parkBelegt') ? `${zahlText(z('parkBelegt'))} vermietet` : '', da('parkFrei') ? `${zahlText(z('parkFrei'))} frei` : ''],
      kredit: [z('restschuld') === 0 ? 'Abbezahlt' : rate != null ? `Rate ${euro(rate)}` : '', da('kosten') ? `Kosten ${euro(z('kosten'))}` : ''],
      wert: [da('wert') ? euro(z('wert')) : da('kaufpreis') ? euro(z('kaufpreis')) : ''], notizen: [form.elements.notiz.value.trim().split('\n')[0].slice(0, 40)],
    };
    form.querySelectorAll('.teil').forEach(d => {
      const luecke = d.querySelector('.feld.offen:not([hidden])'), text = stand[d.dataset.teil].filter(Boolean).join(', '), s = d.querySelector('summary small');
      s.textContent = [text, luecke ? 'fehlt noch' + (text ? ' etwas' : '') : ''].filter(Boolean).join(', ') || 'Nichts eingetragen'; s.classList.toggle('minus', !!luecke);
    });
  };
  form.addEventListener('input', offen); offen();
  form.elements.miete.addEventListener('focusout', () => setTimeout(() => { if (form.isConnected) offen(); }));
  // Feld verlassen: ein geleertes Feld füllt sich aus den anderen wieder
  form.addEventListener('focusout', e => { if (['rate', 'tilgung', 'restschuld', 'zins'].includes(e.target.name)) setTimeout(() => { if (form.isConnected) { const vor = form.elements.rate.value + '|' + form.elements.tilgung.value; kreditRechnen(); if (vor !== form.elements.rate.value + '|' + form.elements.tilgung.value) { merken(); offen(); } } }); });
  // Wert beim Antippen des Feldes: Wird daraus Unsinn, gilt dieser weiter und nicht das halb Getippte
  const bisher = name => { const [art, nr] = name.split('Preis_'); return (nr ? o[art + 'Preise']?.[nr] : o[name]) ?? null; };
  let fokus = {};
  form.addEventListener('focusin', e => { if (e.target.name) fokus = { name: e.target.name, wert: bisher(e.target.name) }; });
  // Das ganze Formular als Objekt. streng = Fehler anzeigen und die erste falsche Stelle melden
  function auslesen(streng) {
    const n = { id: o.id || Date.now().toString(36) + Math.random().toString(36).slice(2, 6) }, el = form.elements, name = el.namedItem('name');
    let erstes = null;
    form.querySelectorAll('[data-zahl]').forEach(i => {
      const z = streng ? lesen(i) : R.zahl(i.value, i.dataset.zahl === '%'), zuViel = i.name.endsWith('Tage') && z > 31;
      n[i.name] = z != null && !(z >= 0) || zuViel ? NaN : z;
      if (Number.isNaN(n[i.name])) { erstes ??= i; if (!streng) n[i.name] = i.name === fokus.name ? fokus.wert : bisher(i.name); }
    });
    for (const a of ['wohnungen', 'ferien', 'monteur']) {
      const anzahl = n[a] >= 2 ? n[a] : 0, preise = Object.fromEntries(Object.entries(o[a + 'Preise'] || {}).filter(([nr]) => +nr > anzahl));
      for (const k of Object.keys(n)) if (k.startsWith(a + 'Preis_')) { if (n[k] != null) preise[k.split('_')[1]] = n[k]; delete n[k]; }
      if (Object.keys(preise).length) n[a + 'Preise'] = preise;
      const titel = Object.fromEntries(Object.entries(o[a + 'Titel'] || {}).filter(([nr]) => +nr > anzahl));
      form.querySelectorAll(`[name^=${a}Titel_]`).forEach(i => { if (i.value.trim()) titel[i.name.split('_')[1]] = i.value.trim(); });
      if (Object.keys(titel).length) n[a + 'Titel'] = titel;
    }
    // Ergibt sich die Tilgung aus den anderen Angaben, wird sie nicht extra gespeichert: Sie ändert sich jeden Monat
    if (n.tilgung == null || n.restschuld === 0 || n.restschuld > 0 && n.zins != null && n.rate != null) { if (!Number.isNaN(n.tilgung)) delete n.tilgung; }
    n.name = name.value.trim() || (streng ? '' : fokus.name === 'name' ? fokus.wert : o.name); n.adresse = el.adresse.value.trim(); n.notiz = el.notiz.value.trim();
    for (const { k, start, namen } of Object.values(KAL)) for (const x of [k, start, namen]) if (o[x]) n[x] = o[x];
    n.stand = el.stand.value && el.stand.value <= heute() ? el.stand.value : streng ? heute() : o.stand || heute();
    if (streng) { fehler(name, n.name ? '' : 'Bitte einen Namen eingeben'); if (!n.name) erstes = name; }
    return { n, erstes };
  }
  form.onsubmit = e => {
    e.preventDefault();
    const { n, erstes } = auslesen(true);
    if (erstes) { for (let zu = erstes.closest('details'); zu; zu = zu.parentElement.closest('details')) zu.open = true; erstes.focus(); return; }
    // Beim Bearbeiten ist alles schon gespeichert
    if (!neu) { location.replace('#/objekt/' + o.id); return; }
    const alt = daten.objekte;
    daten.objekte = [...alt, n];
    delete daten.entwuerfe[schluessel];
    if (!speichern()) { daten.objekte = alt; return; }
    vorlage = null; melden('Gespeichert'); location.replace('#/objekt/' + n.id);
  };
  if (!neu) {
    form.querySelector('#zurueck').onclick = () => {
      const alt = daten.objekte; daten.objekte = alt.map(x => x.id === vorher.id ? vorher : x);
      if (!speichern()) { daten.objekte = alt; return; }
      formular(vorher, false); scrollTo(0, 0); melden('Alles wieder wie vorher');
    };
    // Falsches gleich beim Verlassen des Feldes zeigen, denn es wird nicht gespeichert
    form.addEventListener('focusout', e => { const i = e.target; if (i.name === 'name') fehler(i, i.value.trim() ? '' : 'Bitte einen Namen eingeben'); });
    // Angefangenes aus der Zeit vor dem automatischen Speichern übernehmen
    if (entwurf && sofort()) { delete daten.entwuerfe[schluessel]; speichern(); }
  }
  form.querySelector('.weg')?.addEventListener('click', async () => {
    if (!await fragen(`„${o.name}“ löschen? Das lässt sich nicht rückgängig machen.`, 'Löschen')) return;
    const alt = daten.objekte; daten.objekte = alt.filter(x => x.id !== o.id); delete daten.entwuerfe[schluessel];
    if (!speichern()) { daten.objekte = alt; return; }
    melden('Gelöscht'); location.replace('#/');
  });
}

/* ---------- Aktuelle Zinsen (EZB, nur Abruf, es wird nichts von ihm gesendet) ---------- */
const EZB = 'https://data-api.ecb.europa.eu/service/data/', EZB_ENDE = '?lastNObservations=1&format=csvdata&detail=dataonly';
const BINDUNG = { O: '5 bis 10 Jahre', P: 'Länger als 10 Jahre', I: '1 bis 5 Jahre', F: 'Gar nicht (variabel)' };
const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
let markt = null, zinsFehler = false, zinsLaeuft = false, zinsNeu = () => {};
try { const m = JSON.parse(localStorage.getItem(KEY + '-zinsen')); if (m && m.bau && Number.isFinite(m.geholt)) markt = m; } catch {}
async function zinsenHolen() {
  if (zinsLaeuft || markt && Date.now() - markt.geholt < 12 * 3600e3 && Date.now() >= markt.geholt) return;
  zinsLaeuft = true; zinsFehler = false;
  const ab = new AbortController(), uhr = setTimeout(() => ab.abort(), 15000);
  const hol = async reihe => { const r = await fetch(EZB + reihe + EZB_ENDE, { signal: ab.signal }); if (!r.ok) throw Error(r.status); return R.ezb(await r.text()); };
  try {
    const [b, l] = await Promise.all([hol('MIR/M.DE.B.A2C.F+I+O+P.R.A.2250.EUR.N'), hol('FM/D.U2.EUR.4F.KR.DFR.LEV').catch(() => ({}))]);
    const bau = {};
    for (const k in BINDUNG) { const x = b[`MIR.M.DE.B.A2C.${k}.R.A.2250.EUR.N`]; if (x) bau[k] = x; }
    if (!Object.keys(bau).length) throw Error('leer');
    markt = { geholt: Date.now(), bau, leit: Object.values(l)[0] || markt?.leit || null };
    try { localStorage.setItem(KEY + '-zinsen', JSON.stringify(markt)); } catch {}
  } catch { zinsFehler = true; }
  clearTimeout(uhr); zinsLaeuft = false; zinsNeu();
}

/* ---------- Screenshots lesen: alles auf dem Gerät, die Bilder werden nirgends hingeschickt ---------- */
let leserSkript;
function leserLaden() {
  leserSkript ??= new Promise((ok, nein) => {
    const s = document.createElement('script'); s.src = 'ocr/tesseract.min.js'; s.onload = ok;
    s.onerror = () => { leserSkript = null; s.remove(); nein(Error('laden')); }; document.head.append(s);
  });
  return leserSkript;
}
// quelle: Bild oder Video, b × h: seine Größe
function vorbereiten(quelle, b, h, breite) {
  // Kleine Schrift vergrößern, riesige Bilder begrenzen (Grenze für Zeichenflächen auf dem iPhone)
  const f = Math.min(breite ? breite / b : b < 1000 ? 2 : b > 1800 ? 1800 / b : 1, Math.sqrt(12e6 / (b * h)));
  const c = document.createElement('canvas'); c.width = Math.round(b * f); c.height = Math.round(h * f);
  const x = c.getContext('2d', { willReadFrequently: true });
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(quelle, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height), p = d.data; let summe = 0;
  for (let i = 0; i < p.length; i += 4) { p[i] = p[i + 1] = p[i + 2] = p[i] * .3 + p[i + 1] * .59 + p[i + 2] * .11; summe += p[i]; }
  // Dunkle Screenshots umkehren: dunkle Schrift auf hell liest sich besser
  if (summe / (p.length / 4) < 115) for (let i = 0; i < p.length; i += 4) p[i] = p[i + 1] = p[i + 2] = 255 - p[i];
  x.putImageData(d, 0, 0);
  return c;
}
async function bildVorbereiten(datei, breite) {
  const url = URL.createObjectURL(datei);
  try { const bild = new Image(); bild.src = url; await bild.decode(); return vorbereiten(bild, bild.naturalWidth, bild.naturalHeight, breite); }
  finally { URL.revokeObjectURL(url); }
}
const istVideo = d => /^video\//.test(d.type) || /\.(?:mp4|mov|m4v)$/i.test(d.name);
// Video vom Durchscrollen: gibt immer dann ein Bild, wenn genug Neues zu sehen ist. Höchstens 3 Minuten und 40 Bilder
async function* ausVideo(datei) {
  const url = URL.createObjectURL(datei), v = document.createElement('video');
  const warten = (was, ms) => new Promise((ok, nein) => { const u = setTimeout(() => nein(Error(was)), ms); v.addEventListener(was, () => { clearTimeout(u); ok(); }, { once: true }); v.addEventListener('error', () => { clearTimeout(u); nein(Error('video')); }, { once: true }); });
  try {
    v.muted = v.playsInline = true; v.preload = 'auto'; const da = warten('loadeddata', 20000); v.src = url; v.load();
    // Das iPhone zeigt erst nach dem Abspielen ein Bild
    v.play().then(() => v.pause()).catch(() => {});
    await da; v.pause();
    const zu = async t => { const w = warten('seeked', 8000); v.currentTime = t; await w; if (v.requestVideoFrameCallback) await Promise.race([new Promise(r => v.requestVideoFrameCallback(r)), new Promise(r => setTimeout(r, 80))]); };
    if (!Number.isFinite(v.duration)) await zu(1e6);
    const dauer = Math.min(Number.isFinite(v.duration) ? v.duration : v.currentTime, 180), S = 16, H = 240, RAND = 30, klein = document.createElement('canvas'); klein.width = S; klein.height = H;
    const kx = klein.getContext('2d', { willReadFrequently: true });
    const muster = () => { kx.drawImage(v, 0, 0, S, H); const d = kx.getImageData(0, 0, S, H).data, m = new Float32Array(S * H); for (let i = 0; i < m.length; i++) m[i] = d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11; return m; };
    // Wie viele Zeilen ist b gegenüber a verschoben? Kopf- und Fußleiste zählen nicht mit
    const verschoben = (a, b) => {
      let best = { s: 0, d: 1e9 };
      for (let s = -140; s <= 140; s++) {
        let d = 0, n = 0;
        for (let y = Math.max(RAND, RAND - s); y < Math.min(H - RAND, H - RAND - s); y++) for (let x = 0; x < S; x++) { d += Math.abs(a[(y + s) * S + x] - b[y * S + x]); n++; }
        if (d / n < best.d - .01) best = { s, d: d / n };
      }
      return best;
    };
    let alt = null, vorig = null, t = 0, schritt = .35, letzte = 0, n = 0;
    while (n < 40) {
      const ende = t >= dauer - .05; await zu(Math.min(t, Math.max(0, dauer - .05)));
      const m = muster(), u = alt && verschoben(alt, m), fremd = u && u.d > 12;
      // Sehr schnell gescrollt: kleinere Schritte, damit nichts übersprungen wird
      if (fremd && schritt > .1) { schritt /= 2; t = letzte + schritt; continue; }
      // Seite wechselt oder ein Menü fährt weg: warten, bis das Bild wieder ruhig ist
      if (fremd && !ende && (!vorig || verschoben(vorig, m).d > 6)) { vorig = m; letzte = t; t = Math.min(dauer, t + schritt); continue; }
      vorig = m;
      if (!alt || fremd || Math.abs(u.s) > H * .3 || ende && Math.abs(u.s) > 4) { alt = m; n++; schritt = .35; yield { v, b: v.videoWidth, h: v.videoHeight, anteil: Math.min(1, t / dauer) }; }
      if (ende) break;
      letzte = t; t = Math.min(dauer, t + schritt);
    }
  } finally { v.pause(); v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); }
}
// Je Datei { fund, lagen, mini } oder null. lagen = erkannte Zeilen je Bildschirm, zum Zusammensetzen
async function bilderLesen(dateien, stand) {
  await leserLaden();
  const pfad = d => new URL('ocr/' + d, document.baseURI).href;
  let nr = 0, video = null;
  const leser = await Tesseract.createWorker('deu', 1, {
    workerPath: pfad('worker.min.js'), corePath: pfad('tesseract-core-simd-lstm.wasm.js'), langPath: pfad('').replace(/\/$/, ''), workerBlobURL: false, cacheMethod: 'none',
    logger: m => { if (m.status === 'recognizing text' && video == null) stand(nr, m.progress); },
  });
  const aus = [];
  try {
    await leser.setParameters({ tessedit_pageseg_mode: '11', preserve_interword_spaces: '1' });
    const lies = async c => {
      const { data } = await leser.recognize(c, {}, { blocks: true, text: false }), lage = { hoehe: c.height, breite: c.width };
      lage.zeilen = (data.blocks || []).flatMap(b => b.paragraphs).flatMap(p => p.lines).map(l => ({ worte: l.words.filter(w => w.confidence > 20).map(w => ({ t: w.text, c: w.confidence, ...w.bbox })) }));
      // „710 €“ wird manchmal zu „MNO€“, weil 7 und 1 sich fast berühren: solche Stellen breiter gezogen noch einmal lesen.
      // Übernommen wird nur, was in zwei Größen gleich herauskommt
      const unklar = [];
      for (const { worte } of lage.zeilen) worte.forEach((w, i) => {
        if (/^[^\s€]{2,8}€$/.test(w.t) && /[a-zäöü|]/i.test(w.t) && w.c < 75) unklar.push(w);
        else if (w.t === '€' && worte[i - 1]?.c < 60 && /^[^\s€]{2,8}$/.test(worte[i - 1].t) && /[a-zäöü|]/i.test(worte[i - 1].t)) unklar.push(worte[i - 1]);
      });
      if (unklar.length) {
        await leser.setParameters({ tessedit_pageseg_mode: '7' });
        for (const w of unklar.slice(0, 6)) {
          const r = 8, b = w.x1 - w.x0 + 2 * r, h = w.y1 - w.y0 + 2 * r, funde = [];
          for (const f of [2, 3]) {
            const k = document.createElement('canvas'), x = k.getContext('2d');
            k.width = b * f * 1.25 + 40; k.height = h * f + 40; x.fillStyle = '#fff'; x.fillRect(0, 0, k.width, k.height); x.drawImage(c, w.x0 - r, w.y0 - r, b, h, 20, 20, b * f * 1.25, h * f);
            funde.push((await leser.recognize(k)).data.text.replace(/\s/g, '').replace(/€$/, ''));
          }
          if (funde[0] === funde[1] && /^(?:[1-9]\d{1,3}|[1-9]\d{0,2}(?:\.\d{3})+)(?:,\d\d)?$/.test(funde[0])) { w.t = funde[0] + (/€$/.test(w.t) ? ' €' : ''); w.c = 90; }
        }
        await leser.setParameters({ tessedit_pageseg_mode: '11' });
      }
      c.width = c.height = 0; return lage;
    };
    for (nr = 0; nr < dateien.length; nr++) {
      stand(nr, 0);
      try {
        if (istVideo(dateien[nr])) {
          const lagen = []; let mini = null, preis = null; video = 0;
          for await (const { v, b, h, anteil } of ausVideo(dateien[nr])) {
            stand(nr, anteil); const lage = await lies(vorbereiten(v, b, h)); lagen.push(lage);
            // Vorschau: das erste Bild mit Kaufpreis, am Anfang ist die Anzeige oft noch nicht zu sehen
            const p = preis ? null : Auslesen.auslesen(lage.zeilen).kaufpreis; if (p || !mini) mini = miniaturAus(v, b, h); preis ??= p || null;
          }
          video = null; if (!lagen.length) throw Error('leer');
          const fund = Auslesen.auslesen(Auslesen.zusammen(lagen));
          aus.push({ fund: { ...fund, ...(preis ? { kaufpreis: preis } : {}) }, lagen, mini });
          continue;
        }
        const lage = await lies(await bildVorbereiten(dateien[nr])); let fund = Auslesen.auslesen(lage.zeilen);
        // Preis nicht gefunden, vielleicht zu klein geschrieben: noch einmal größer lesen
        if (!fund.kaufpreis) fund = { ...Auslesen.auslesen((await lies(await bildVorbereiten(dateien[nr], 2400))).zeilen), ...fund };
        aus.push({ fund, lagen: [lage] });
      } catch { video = null; aus.push(null); }
    }
  } finally { leser.terminate(); }
  return aus;
}

/* ---------- Verlauf der Rechnungen ---------- */
const zahlenAus = v => { const e = {}; for (const k of ['kaufpreis', 'miete', 'kosten', 'eigenkapital', 'wohnungen', 'flaeche']) e[k] = R.zahl(v[k]); for (const k of ['zins', 'tilgung', 'steuer', 'notar', 'makler']) e[k] = R.zahl(v[k], true); return e; };
const FEHLT = [['kaufpreis', 'Kaufpreis'], ['miete', 'Kaltmiete'], ['zins', 'Zinssatz'], ['tilgung', 'Tilgung'], ['steuer', 'Bundesland']];
const wasFehlt = e => FEHLT.filter(([k]) => e[k] == null || k === 'kaufpreis' && !e[k]).map(x => x[1]);
const allesZahlen = e => Object.values(e).every(n => n == null || n >= 0);
const rechenbar = v => { const e = zahlenAus(v); return allesZahlen(e) && !wasFehlt(e).length; };
const rechnungsName = v => v.titel?.trim() || (v.ort ? `Immobilie in ${v.ort}` : 'Ohne Namen');
// Legt die aktuelle Rechnung ab. Eine geöffnete wird aktualisiert statt verdoppelt.
function inVerlauf() {
  const r = daten.rechner; if (!rechenbar(r)) return false;
  const altV = daten.verlauf, altR = r.id, altG = r.gesichert, id = altR && altV.some(v => v.id === altR) ? altR : Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  r.id = id; r.gesichert = true;
  // Der Zins bleibt so stehen, wie gerechnet wurde
  const v = { id, datum: heute(), eingaben: { ...r, zinsAuto: false } };
  daten.verlauf = [v, ...altV.filter(x => x.id !== id)];
  if (speichern()) return true;
  daten.verlauf = altV; r.id = altR; r.gesichert = altG; return false;
}
const reiter = aktiv => `<div class="reiter"><a href="#/rechner"${aktiv === 'rechner' ? ' aria-current="page"' : ''}>Rechner</a><a href="#/verlauf"${aktiv === 'verlauf' ? ' aria-current="page"' : ''}>Verlauf${daten.verlauf.length ? ` (${daten.verlauf.length})` : ''}</a></div>`;
function verlauf() {
  seite.innerHTML = `<div class="titel"><h1>Deine Rechnungen</h1></div>${reiter('verlauf')}
    ${daten.verlauf.length ? `<ul class="liste">${daten.verlauf.map(v => {
      const e = zahlenAus(v.eingaben), geht = rechenbar(v.eingaben), k = geht && R.kauf(e), minus = geht && k.uebrig < -.5, id = esc(v.id);
      return `<li class="rechnung"><button type="button" class="auf" data-auf="${id}"><strong>${esc(rechnungsName(v.eingaben))}</strong><span>${v.eingaben.titel?.trim() && v.eingaben.ort ? esc(v.eingaben.ort) + ', ' : ''}${datum(v.datum)}</span></button>
        ${geht ? `<dl class="werte">${zeilen([['Kaufpreis', euro(e.kaufpreis)], ['Kostet zusammen', euro(k.gesamt)], ['Kredit von der Bank', euro(k.kredit)], ['Miete im Monat', euro(e.miete)], ['Kreditrate im Monat', euro(-k.rate)], ['Mietrendite netto', prozent(k.netto)]])}
        </dl><p class="urteil ${ton(k.uebrig)}"><span>${minus ? 'Fehlt im Monat' : 'Bleibt im Monat'}</span><b>${plus(k.uebrig)}</b></p>` : ''}
        <div class="knoepfe"><button type="button" class="knopf still" data-auf="${id}">Öffnen</button><button type="button" class="knopf weg" data-weg="${id}">Löschen</button></div></li>`;
    }).join('')}</ul>` : `<p class="hinweis">Hier landen deine Rechnungen. Rechne einen Kauf durch und tippe auf „Im Verlauf speichern“.</p><div class="knoepfe"><a class="knopf" href="#/rechner">Zum Rechner</a></div>`}`;
  seite.querySelectorAll('[data-auf]').forEach(b => b.onclick = () => {
    const v = daten.verlauf.find(x => x.id === b.dataset.auf); if (!v) return;
    if (daten.rechner.id !== v.id && !daten.rechner.gesichert) inVerlauf();
    daten.rechner = { ...v.eingaben, id: v.id, gesichert: true, zinsAuto: false };
    speichern(); location.hash = '#/rechner';
  });
  seite.querySelectorAll('[data-weg]').forEach(b => b.onclick = async () => {
    const v = daten.verlauf.find(x => x.id === b.dataset.weg); if (!v || !await fragen(`„${rechnungsName(v.eingaben)}“ aus dem Verlauf löschen?`, 'Löschen')) return;
    const alt = daten.verlauf; daten.verlauf = alt.filter(x => x.id !== v.id);
    if (!speichern()) daten.verlauf = alt; else { if (daten.rechner.id === v.id) { daten.rechner.gesichert = false; speichern(); } melden('Gelöscht'); }
    verlauf();
  });
}

/* ---------- Auswertung und Nachricht an den Makler ---------- */
const blatt = document.getElementById('blatt');
function auswertung(e, k) {
  const u = k.uebrig, rot = u < -.5, wert = R.wertNachRendite(e.miete), grenze = R.preisFuer(e, 0), warum = [];
  if (rot) {
    warum.push(k.kosten > e.miete ? `Schon deine Kosten sind höher als die Miete.` : `Die Bank will ${euro(k.rate)} im Monat. Von der Miete ${k.kosten ? `bleiben nach deinen Kosten nur ${euro(e.miete - k.kosten)}` : `kommen nur ${euro(e.miete)}`}.`);
    warum.push(`Die Immobilie bringt ${prozent(k.netto)} im Jahr, Zins und Tilgung kosten ${prozent(e.zins + e.tilgung)}.`);
    warum.push(grenze >= 1000 && grenze < e.kaufpreis ? `Auf null kommst du erst, wenn sie höchstens ${euro(Math.floor(grenze / 500) * 500)} kostet.` : 'Auch ein niedrigerer Kaufpreis bringt dich hier nicht auf null.');
  } else warum.push(k.rate ? `Die Miete zahlt die Bank${k.kosten ? ' und deine Kosten' : ''}${u >= .5 ? `, und ${euro(u)} bleiben übrig` : ', übrig bleibt nichts'}.` : 'Du brauchst keinen Kredit, die Miete bleibt nach Kosten bei dir.');
  if (e.miete > 0) warum.push(`Bei ${prozent(R.RENDITE)} Rendite ist sie ${euro(wert)} wert. Der Kaufpreis liegt ${Math.abs(e.kaufpreis - wert) < .5 ? 'genau dort' : `${euro(Math.abs(e.kaufpreis - wert))} ${e.kaufpreis > wert ? 'darüber' : 'darunter'}`}.`);
  if (k.tilgung >= .5) warum.push(`In der Rate stecken ${euro(k.tilgung)} Tilgung. Die sind nicht weg, sie senken deine Schulden.`);
  if (!k.kosten) warum.push('Kosten sind noch keine eingetragen. Mit Verwaltung und Rücklage bleibt weniger.');
  blatt.innerHTML = `<div class="blattkopf ${ton(u)}"><h2 id="blatt-titel" tabindex="-1">${rot ? 'Finger weg bei diesem Preis' : u < .5 ? 'Geht genau auf' : 'Lohnt sich'}</h2><p><b>${plus(u)}</b> im Monat</p></div>
    <dl class="werte">${zeilen([['Miete', plus(e.miete)], ['Kreditrate', euro(-k.rate)], ['Kosten', euro(-k.kosten)]])}<div class="summe"><dt>Im Monat</dt><dd class="${rot ? 'minus' : 'gut'}">${plus(u)}</dd></div></dl>
    <h3>Warum?</h3><ul>${warum.map(t => `<li>${t}</li>`).join('')}</ul>
    <div class="knoepfe fest"><button type="button" class="knopf" id="anMakler">Nachricht an den Makler</button><button type="button" class="knopf still" data-zu>Schließen</button></div>`;
  document.getElementById('anMakler').onclick = () => nachricht(e, k);
  blattAuf();
}
function blattAuf() {
  blatt.querySelector('[data-zu]').onclick = () => blatt.close();
  if (!blatt.open) blatt.showModal();
  blatt.scrollTop = 0; document.getElementById('blatt-titel').focus({ preventScroll: true });
}
blatt.onclick = e => { if (e.target === blatt) { const r = blatt.getBoundingClientRect(); if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) blatt.close(); } };
// Kurz und geschäftlich: nur Objekt, Angebot, Bitte um Antwort. Nichts über Miete, Rechnung oder Wunsch-Plus
const unterschrift = () => daten.unterschrift ?? daten.name;
function maklerText(e, angebot) {
  const wo = daten.rechner.ort ? ` in ${daten.rechner.ort}` : '';
  return `Guten Tag,

ich habe Interesse an der Immobilie${wo} (Kaufpreis ${euro(e.kaufpreis)}).

${angebot >= e.kaufpreis ? 'Der Preis passt für mich. Wann kann ich die Immobilie besichtigen?' : `Mein Angebot: ${euro(angebot)}.

Wenn das für Sie passt, freue ich mich über Ihre Rückmeldung und einen Besichtigungstermin.`}

Freundliche Grüße${unterschrift() ? '\n' + unterschrift() : ''}`.replace(/\u00a0/g, ' ');
}
function nachricht(e, k) {
  blatt.innerHTML = `<h2 id="blatt-titel" tabindex="-1">Nachricht an den Makler</h2>
    ${feld('wunsch', 'So viel soll dir im Monat bleiben', '€', daten.rechner.wunsch ?? '200')}<div id="angebot" role="status"></div>
    <div id="schreiben">${textfeld('unterschrift', 'Dein Name unter der Nachricht', unterschrift(), 'Vor- und Nachname')}<div class="feld"><label for="text">Nachricht, du kannst sie ändern</label><div class="eingabe"><textarea id="text" rows="14"></textarea></div></div>
    <div class="knoepfe"><button type="button" class="knopf" id="kopieren">Kopieren</button><button type="button" class="knopf" id="schicken">Verschicken</button></div></div>
    <div class="knoepfe"><button type="button" class="knopf still" id="zurAuswertung">Zurück</button><button type="button" class="knopf still" data-zu>Schließen</button></div>`;
  const wunsch = blatt.querySelector('#wunsch'), text = blatt.querySelector('#text'), info = blatt.querySelector('#angebot'), schreiben = blatt.querySelector('#schreiben');
  let alt = null, geaendert = false;
  const neu = () => {
    const w = R.zahl(wunsch.value), gut = w != null && w >= 0, max = gut ? R.preisFuer(e, w) : null;
    // Immer abrunden, damit der Wunsch sicher übrig bleibt, und nie mehr bieten als verlangt
    const angebot = max == null ? 0 : Math.min(e.kaufpreis, max >= e.kaufpreis ? e.kaufpreis : Math.floor(max / 500) * 500), geht = angebot >= 1000 || angebot === e.kaufpreis;
    schreiben.hidden = !gut || !geht;
    if (!gut) { info.innerHTML = '<p class="minus">Trag einen Betrag ein, zum Beispiel 200.</p>'; return; }
    daten.rechner.wunsch = wunsch.value; if (!ladefehler) speichern();
    if (!geht) { info.innerHTML = `<p class="minus"><b>${euro(w)} im Monat sind hier zu keinem Kaufpreis drin.</b> Die Miete ist dafür zu niedrig.</p>`; return; }
    const weniger = e.kaufpreis - angebot, anteil = weniger / e.kaufpreis * 100, bleibt = R.kauf({ ...e, kaufpreis: angebot }).uebrig;
    info.innerHTML = weniger ? `<p>Dein Angebot</p><b class="gross">${euro(angebot)}</b><p>${euro(weniger)} weniger als verlangt (${zahlText(anteil)}\u00a0%). Dir bleiben dann ${plus(bleibt)} im Monat.</p>${anteil > 25 ? '<p class="minus">Das ist weit unter dem Preis. Der Verkäufer sagt wahrscheinlich nein.</p>' : ''}`
      : `<p>Dein Angebot</p><b class="gross">${euro(angebot)}</b><p>Schon beim verlangten Preis bleiben dir ${plus(bleibt)} im Monat.</p>`;
    // Eigene Änderungen am Text behalten, nur den Preis austauschen
    const p = n => euro(n).replace(/\u00a0/g, ' ');
    if (geaendert && alt && alt < e.kaufpreis && weniger && text.value.includes(p(alt))) text.value = text.value.replaceAll(p(alt), p(angebot));
    else if (alt !== angebot) { text.value = maklerText(e, angebot); geaendert = false; }
    alt = angebot;
  };
  // Der Name wird nur auf diesem Handy gemerkt
  blatt.querySelector('#unterschrift').oninput = i => {
    const vorher = unterschrift(); daten.unterschrift = i.target.value.trim(); if (!ladefehler) speichern();
    if (!geaendert) text.value = maklerText(e, alt);
    else if (vorher ? text.value.trimEnd().endsWith(vorher) : /Grüße\s*$/.test(text.value)) text.value = (vorher ? text.value.trimEnd().slice(0, -vorher.length) : text.value.trimEnd() + '\n') + daten.unterschrift;
  };
  wunsch.oninput = neu; text.oninput = () => { geaendert = true; };
  blatt.querySelector('#zurAuswertung').onclick = () => auswertung(e, k);
  const kopieren = async () => {
    try { await navigator.clipboard.writeText(text.value); }
    catch { text.select(); if (!document.execCommand('copy')) return false; }
    return true;
  };
  const kopf = blatt.querySelector('#kopieren');
  kopf.onclick = async () => { const ok = await kopieren(); kopf.textContent = ok ? 'Kopiert' : 'Text markieren und kopieren'; setTimeout(() => { kopf.textContent = 'Kopieren'; }, 2500); };
  blatt.querySelector('#schicken').onclick = async () => {
    if (navigator.share) { try { await navigator.share({ text: text.value }); return; } catch (x) { if (x.name === 'AbortError') return; } }
    location.href = `mailto:?subject=${encodeURIComponent('Kaufangebot' + (daten.rechner.ort ? ` Immobilie in ${daten.rechner.ort}` : ''))}&body=${encodeURIComponent(text.value.replace(/\n/g, '\r\n'))}`;
  };
  neu(); blattAuf();
}

/* ---------- Kaufrechner ---------- */
// Kleine Vorschau zum Speichern, das große Bild wird nicht aufgehoben
function miniaturAus(quelle, b, h) {
  const c = document.createElement('canvas'); c.width = 216; c.height = 312;
  const f = Math.max(216 / b, 312 / h), x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, 216, 312); x.drawImage(quelle, (216 - b * f) / 2, 0, b * f, h * f);
  return c.toDataURL('image/jpeg', .6);
}
async function miniatur(datei) {
  const url = URL.createObjectURL(datei);
  try { const b = new Image(); b.src = url; await b.decode(); return miniaturAus(b, b.naturalWidth, b.naturalHeight); }
  catch { return null; } finally { URL.revokeObjectURL(url); }
}
function rechner() {
  const r = { notar: '2', makler: '0', tilgung: '2', bindung: 'O', ...daten.rechner };
  // Der Zins folgt dem Durchschnitt, bis er selbst einen eintippt
  let auto = r.zinsAuto ?? !r.zins;
  const f = (k, l, e, h) => feld(k, l, e, r[k] ?? '', h);
  seite.className = 'mit-ergebnis';
  seite.innerHTML = `<div class="titel"><h1>Lohnt sich der Kauf?</h1></div>${reiter('rechner')}
    <form novalidate class="bloecke"><section><h2>Anzeige einlesen</h2><p class="hinweis" style="margin:-.5rem 0 1rem">Die App liest Preis, Miete und mehr aus Screenshots oder einem Video und trägt es ein.</p>
      <div id="bilder" class="bilder"></div><label class="knopf voll" id="bildknopf" tabindex="0"><span>Screenshots oder Video</span><input type="file" id="bild" accept="image/*,video/*" multiple hidden></label><details class="welche" id="soVideo"><summary>Passt nicht alles auf ein Bild?</summary><p class="hinweis">Mach ein Video vom Bildschirm:</p><ol class="schritte"><li>Öffne die Anzeige, ganz oben.</li><li>Wisch vom Bildschirmrand oben rechts nach unten und tipp auf den runden Aufnahme-Knopf.</li><li>Scroll langsam bis zum Ende der Anzeige.</li><li>Tipp oben auf das rote Zeichen und beende die Aufnahme.</li><li>Tipp hier auf „Screenshots oder Video“ und wähl das Video aus.</li></ol><p class="hinweis">Kein Aufnahme-Knopf da? Tipp im selben Menü oben links auf das Plus, dann auf „Steuerelement hinzufügen“ und such „Bildschirmaufnahme“.</p></details><div id="gelesen" role="status"></div></section>
    <section>${textfeld('titel', 'Name der Rechnung', r.titel, 'Kann leer bleiben')}${f('kaufpreis', 'Kaufpreis', '€')}${textfeld('lage', 'Ort oder Postleitzahl', r.lage ?? [r.plz, r.ort].filter(Boolean).join(' '), 'Zum Beispiel Lahr')}
      <div class="paar zwei">${f('wohnungen', 'Wohnungen', 'Stück')}${f('flaeche', 'Wohnfläche', 'm²')}</div><details class="teil jede" id="jede" hidden><summary><span>Jede Wohnung einzeln<small></small></span></summary><div></div></details>${f('miete', 'Kaltmiete im Monat', '€', 'Bei mehreren Wohnungen: alle zusammen')}<div id="empfohlen" class="empfohlen" role="status"></div>${f('kosten', 'Kosten im Monat, die du selbst zahlst', '€', 'Zum Beispiel Verwaltung und Rücklage')}</section>
    <section><h2>Kredit</h2>${f('eigenkapital', 'Eigenkapital', '€', 'Geld, das du selbst mitbringst')}<div class="feld"><label for="bindung">Zins fest für</label><div class="eingabe"><select id="bindung" name="bindung">${Object.entries(BINDUNG).map(([k, t]) => `<option value="${k}"${k === r.bindung ? ' selected' : ''}>${t}</option>`).join('')}</select></div></div>
    <div class="paar">${f('zins', 'Zinssatz', '%')}${f('tilgung', 'Tilgung am Anfang', '%')}</div><div id="zinsinfo" class="zinsinfo"></div></section>
    <section><h2>Kaufnebenkosten</h2><div class="feld"><label for="land">Bundesland</label><div class="eingabe"><select id="land" name="land"><option value="">Bitte wählen</option>${Object.keys(R.STEUER).map(l => `<option${l === r.land ? ' selected' : ''}>${l}</option>`).join('')}</select></div></div>
    <p class="hinweis" id="nebenkosten"></p><details class="welche" id="neben"><summary>Prozente ändern</summary><div class="paar">${f('steuer', 'Grunderwerbsteuer', '%')}${f('notar', 'Notar, Grundbuch', '%')}${f('makler', 'Makler', '%', 'Nur, wenn er nicht im Kaufpreis steckt')}</div></details></section></form>
    <section id="ergebnis"></section><div class="unten" id="kurz"></div>`;
  const form = seite.querySelector('form');
  // Jede Wohnung einzeln: em1, em2 … = Kaltmiete, ef1, ef2 … = Größe. Sind alle da, ist das Feld oben ihre Summe
  const rat = (m2, o) => Math.round(m2 * o.preis / 10) * 10;
  const jede = () => {
    const n = R.zahl(form.elements.wohnungen.value), nrs = n >= 2 && n <= 20 && n % 1 === 0 ? bisN(n) : [];
    const alle = (a, min) => nrs.length > 0 && nrs.every(nr => { const z = R.zahl(form.elements[a + nr]?.value || ''); return z != null && z >= min; });
    return { nrs, mieten: alle('em', 0), groessen: alle('ef', 10) };
  };
  const jedeZeigen = () => {
    const box = document.getElementById('jede'), el = form.elements, innen = box.lastElementChild, { nrs } = jede(), alt = daten.rechner;
    if (+innen.dataset.n !== nrs.length) {
      innen.dataset.n = nrs.length; box.hidden = !nrs.length;
      innen.innerHTML = nrs.map(nr => `<h3>Wohnung ${nr}</h3><div class="paar zwei">${feld('ef' + nr, 'Größe', 'm²', alt['ef' + nr] ?? '')}${feld('em' + nr, 'Kaltmiete', '€', alt['em' + nr] ?? '')}</div><p class="hinweis" data-rat="${nr}"></p>`).join('');
    }
    const w = jede(), o = el.lage.value.trim() ? Mieten.finde(el.lage.value.trim()) : null, wert = (a, nr) => R.zahl(el[a + nr].value);
    for (const [a, k, voll] of [['em', 'miete', w.mieten], ['ef', 'flaeche', w.groessen]]) {
      // Eine frühere Summe verschwindet, wenn wieder etwas fehlt. Selbst Getipptes bleibt
      const summe = voll ? fuerFeld(Math.round(w.nrs.reduce((s, nr) => s + wert(a, nr), 0) * 100) / 100) : '';
      if (voll || nrs.length && alt[k + 'Summe'] && el[k].value === alt[k + 'Summe']) { if (el[k].value !== summe) { el[k].value = summe; fehler(el[k], ''); el[k].closest('.eingabe').classList.remove('erkannt'); } }
      if (nrs.length) alt[k + 'Summe'] = summe || undefined; alt[k] = el[k].value; el[k].readOnly = voll; el[k].closest('.eingabe').classList.toggle('summe', voll);
    }
    el.miete.closest('.feld').querySelector('small:not(.fehler)').textContent = w.mieten ? 'Die App zählt die Wohnungen zusammen' : 'Bei mehreren Wohnungen: alle zusammen';
    nrs.forEach(nr => { const m2 = wert('ef', nr); innen.querySelector(`[data-rat="${nr}"]`).textContent = o?.preis && m2 >= 10 ? `Empfohlen: rund ${euro(rat(m2, o))}` : ''; });
    const da = nrs.filter(nr => el['em' + nr].value.trim()), klein = box.querySelector('small');
    klein.textContent = w.mieten ? nrs.length === 2 ? 'Beide Mieten eingetragen' : `Alle ${nrs.length} Mieten eingetragen` : da.length ? `Miete fehlt noch bei Wohnung ${nrs.filter(nr => !da.includes(nr)).join(', ')}` : 'Jede hat eine andere Größe oder Miete? Hier eintragen';
    klein.classList.toggle('minus', da.length > 0 && !w.mieten);
  };
  // Empfohlene Miete: Wohnfläche × Miete der Gemeinde (Ortenau und 60 km darum), sonst Durchschnitt des Kreises
  const empfehlen = () => {
    const box = document.getElementById('empfohlen'), el = form.elements, lage = el.lage.value.trim(), m2 = R.zahl(el.flaeche.value), miete = R.zahl(el.miete.value), da = m2 >= 10, o = lage ? Mieten.finde(lage) : null;
    const satz = !lage && !da ? 'Trag Ort und Wohnfläche ein, dann schlägt dir die App eine Miete vor.' : !lage ? 'Trag noch den Ort ein, dann schlägt dir die App eine Miete vor.'
      : !o ? 'Diesen Ort kennt die App nicht. Versuch es mit der Postleitzahl. Zahlen gibt es für Baden-Württemberg.' : o.fern ? 'Eine empfohlene Miete gibt es nur für Orte in Baden-Württemberg.' : o.unklar ? (lage.match(/^\d{5}$/) ? `Zu dieser Postleitzahl gehören mehrere Orte: ${esc(o.orte.slice(0, 4).join(', '))}${o.orte.length > 4 ? ' und weitere' : ''}. Schreib den Ort dazu.` : `Diesen Ort gibt es mehrmals: ${esc(o.orte.slice(0, 4).join(', '))}${o.orte.length > 4 ? ' und weitere' : ''}. Trag die Postleitzahl ein.`) : !da ? 'Trag noch die Wohnfläche ein, dann schlägt dir die App eine Miete vor.' : '';
    if (satz) { box.innerHTML = `<p>${satz}</p>`; return; }
    const n = R.zahl(el.wohnungen.value), w = jede(), teile = w.groessen ? w.nrs.map(nr => rat(R.zahl(el['ef' + nr].value), o)) : null;
    const summe = teile ? teile.reduce((a, b) => a + b, 0) : rat(m2, o), ab = miete - summe;
    box.innerHTML = `<p class="vorschlag"><span>Empfohlene Miete</span><b>rund ${euro(summe)}</b></p><p>${zahlText(m2, m2 % 1 ? 1 : 0)} m² × ${zahlText(o.preis, 2)} €, ${o.genau ? `Miete in ${esc(o.gemeinde)}${o.ort === o.gemeinde ? '' : ` mit ${esc(o.ort)}`}` : `Durchschnitt ${esc(o.kreis)}`}${teile ? `. ${teile.map((t, i) => `Wohnung ${i + 1}: ${euro(t)}`).join(', ')}` : n >= 2 ? `. Pro Wohnung rund ${euro(summe / n)}` : ''}</p>
      ${miete > 0 ? `<p><b>${Math.abs(ab) < summe * .03 ? 'Deine Miete passt dazu.' : `Deine Miete liegt ${euro(Math.abs(ab))} ${ab > 0 ? 'darüber' : 'darunter'}.`}</b></p>` : ''}${miete === summe || w.mieten && !teile ? '' : `<button type="button" class="knopf still" id="nimmMiete">${teile ? 'Diese Mieten einsetzen' : 'Diese Miete einsetzen'}</button>`}
      <details class="welche"><summary>Wie sicher ist das?</summary><p>Es ist ein grober Richtwert. ${o.genau ? 'Grundlage sind die Mieten aus Wohnungsanzeigen in dieser Gemeinde von 2022 und 2023, auf 2026 hochgerechnet (plus 11 %). Bei kleinen Orten mit wenigen Anzeigen ist der Wert geschätzt.' : `Es ist der amtliche Durchschnitt von ${Mieten.STAND} für neu vermietete Wohnungen im ganzen Kreis.`} Lage, Zustand und Größe ändern den Preis. Ist die Wohnung schon vermietet, gilt die Miete aus dem Mietvertrag. Schau vor dem Vermieten in den Mietspiegel der Stadt.</p><p>Quelle: ${o.genau ? 'Gutachten zur Mietpreisbremse Baden-Württemberg 2026, eigene Hochrechnung' : 'BBSR, Bundestags-Drucksache 21/2478'}. Orte: © OpenStreetMap-Mitwirkende (ODbL)</p></details>`;
    document.getElementById('nimmMiete')?.addEventListener('click', () => {
      if (teile) teile.forEach((t, i) => { const x = el['em' + (i + 1)]; x.value = fuerFeld(t); fehler(x, ''); });
      el.miete.value = fuerFeld(summe); el.miete.closest('.eingabe').classList.remove('erkannt'); fehler(el.miete, ''); merken(); });
  };
  const rechne = () => {
    jedeZeigen(); empfehlen();
    const e = {}; let falsch = false;
    form.querySelectorAll('[data-zahl]').forEach(i => { const n = R.zahl(i.value, i.dataset.zahl === '%'); e[i.name] = n; if (n != null && !(n >= 0)) falsch = true; });
    const fehlen = wasFehlt(e), offen = Object.fromEntries(FEHLT.map(([k]) => [k === 'steuer' ? 'land' : k, 'fehlt noch']));
    if (e.steuer != null) delete offen.land;
    fehltNoch(form, offen);
    document.getElementById('nebenkosten').textContent = `Steuer ${e.steuer == null ? 'je nach Bundesland' : fuerFeld(e.steuer, '%') + '\u00a0%'}, Notar ${fuerFeld(e.notar || 0, '%')}\u00a0%, Makler ${fuerFeld(e.makler || 0, '%')}\u00a0%`;
    const kurz = document.getElementById('kurz'), erg = document.getElementById('ergebnis');
    kurz.className = 'unten';
    if (falsch || fehlen.length) {
      kurz.innerHTML = `<span role="status">${falsch ? 'Eine Eingabe ist keine Zahl' : 'Fehlt noch: ' + fehlen.join(', ')}</span>`; erg.innerHTML = ''; return;
    }
    const k = R.kauf(e);
    kurz.className = `unten urteilt ${ton(k.uebrig)}`;
    kurz.innerHTML = `<p role="status"><span>${k.uebrig < -.5 ? 'Fehlt im Monat' : 'Bleibt im Monat'}</span><b>${plus(k.uebrig)}</b></p><button type="button" class="knopf" id="auswerten">Auswertung</button>`;
    document.getElementById('auswerten').onclick = () => auswertung(e, k);
    erg.innerHTML = `<h2>${k.uebrig < -.5 ? 'Die Miete trägt den Kredit nicht' : 'Die Miete trägt den Kredit'}</h2>${mietbalken(k)}
      <h2>Der Kauf</h2>${werte([['Kaufpreis', euro(e.kaufpreis)], ['Grunderwerbsteuer', euro(k.steuer)], ['Notar, Grundbuch', euro(k.notar)], ['Makler', euro(k.makler)], ['Kostet zusammen', euro(k.gesamt)], ['Kredit von der Bank', euro(k.kredit)]])}
      ${e.wohnungen >= 2 ? `<h2>Pro Wohnung</h2>${werte([['Kaufpreis', euro(e.kaufpreis / e.wohnungen)], ...(jede().mieten ? jede().nrs.map(nr => [`Miete Wohnung ${nr}${e['ef' + nr] > 0 ? ` (${zahlText(e['ef' + nr], e['ef' + nr] % 1 ? 1 : 0)}\u00a0m²)` : ''}`, euro(e['em' + nr])]) : [['Kaltmiete im Monat', euro(e.miete / e.wohnungen)]]), [k.uebrig < -.5 ? 'Fehlt im Monat' : 'Bleibt im Monat', euro(Math.abs(k.uebrig) / e.wohnungen)]])}<p class="hinweis">${jede().mieten ? 'Kaufpreis und Rest im Schnitt' : 'Im Schnitt'}, bei ${zahlText(e.wohnungen)} Wohnungen.</p>` : ''}
      <h2>Kennzahlen</h2>${werte([['Kreditrate im Monat', euro(k.rate)], ['Trägt sich ab einer Miete von', euro(Math.ceil(k.noetig - 1e-6))], ['Mietrendite brutto', prozent(k.brutto)], ['Mietrendite netto', prozent(k.netto)], ['Kaufpreis in Jahresmieten', k.faktor == null ? '–' : zahlText(k.faktor, 1)], ['Kredit abbezahlt in', dauer(k.restMonate)]])}
      <p class="hinweis">Netto heißt: nach deinen Kosten und mit Kaufnebenkosten. Gerechnet vor Steuern, bei gleichem Zins bis zum Ende und ohne Leerstand oder Reparaturen.</p>
      <div class="knoepfe"><button class="knopf" id="sichernR"${daten.rechner.gesichert ? ' disabled' : ''}>${daten.rechner.gesichert ? 'Im Verlauf gespeichert' : 'Im Verlauf speichern'}</button><button class="knopf still" id="leeren">Neue Rechnung</button><button class="knopf still" id="uebernehmen">Gekauft: in den Überblick</button></div>`;
    document.getElementById('sichernR').onclick = () => { merken(false); if (inVerlauf()) { melden('Im Verlauf gespeichert'); seite.querySelector('.reiter').outerHTML = reiter('rechner'); rechne(); } };
    document.getElementById('uebernehmen').onclick = () => {
      const c = n => Math.round(n * 100) / 100;
      vorlage = { name: daten.rechner.titel || '', adresse: [daten.rechner.plz, daten.rechner.ort].filter(Boolean).join(' '), kaufpreis: e.kaufpreis, wohnungen: e.wohnungen, miete: e.miete, ...(jede().mieten ? { wohnungenPreise: Object.fromEntries(jede().nrs.map(nr => [nr, e['em' + nr]])) } : {}), kosten: e.kosten, rate: c(k.rate), zins: e.zins, restschuld: c(k.kredit), stand: heute() };
      location.hash = '#/neu';
    };
    document.getElementById('leeren').onclick = async () => {
      if (!await fragen('Neue Rechnung anfangen? Die jetzige bleibt im Verlauf.', 'Neu anfangen')) return;
      if (!daten.rechner.gesichert) { merken(false); if (!inVerlauf()) return; }
      neueRechnung(); scrollTo(0, 0);
    };
  };
  const zinsStand = () => {
    const m = markt?.bau[form.elements.bindung.value], info = document.getElementById('zinsinfo');
    if (auto && m && document.activeElement !== form.elements.zins) { form.elements.zins.value = fuerFeld(m.wert, '%'); fehler(form.elements.zins, ''); }
    const [j, mo] = m ? m.zeit.split('-') : [];
    info.innerHTML = m ? `<p>${auto ? 'Automatisch eingesetzt: ' : 'Aktueller Durchschnitt: '}<b>${zahlText(m.wert, 2)}\u00a0%</b> zahlen Käufer in Deutschland im Schnitt (${MONATE[mo - 1]} ${j}, neueste Zahl der EZB). Deine Bank kann mehr oder weniger verlangen.</p>
      ${markt.leit ? `<p>Leitzins der EZB: <b>${zahlText(markt.leit.wert, 2)}\u00a0%</b> (Einlagezins, ${datum(markt.leit.zeit)})</p>` : ''}${zinsFehler ? '<p>Gerade nicht abrufbar. Das ist der letzte bekannte Stand.</p>' : ''}
      ${auto ? '' : '<button type="button" class="knopf still" id="schnitt">Durchschnitt einsetzen</button>'}`
      : `<p>${zinsFehler ? 'Der aktuelle Zins ließ sich nicht abrufen. Trag ihn selbst ein.' : 'Aktueller Zins wird nachgeschaut …'}</p>`;
    document.getElementById('schnitt')?.addEventListener('click', () => { auto = true; zinsStand(); merken(); });
  };
  const merken = (geaendert = true) => {
    const { id, ort, plz, gesichert, bilder, wunsch, mieteSumme, flaecheSumme } = daten.rechner;
    // Gerade nicht sichtbare Wohnungen merken, zum Beispiel während er die Anzahl neu tippt
    const einzel = Object.entries(daten.rechner).filter(([k]) => /^e[mf]\d+$/.test(k));
    daten.rechner = Object.fromEntries(einzel.concat([...form.elements].filter(i => i.name).map(i => [i.name, i.value])));
    Object.assign(daten.rechner, { id, ort, plz, bilder, wunsch, mieteSumme, flaecheSumme, gesichert: geaendert ? false : gesichert, zinsAuto: auto });
    rechne(); if (!ladefehler) speichern();
  };
  // Eigenkapital, Tilgung und Zinsbindung sind bei jeder Immobilie gleich und bleiben stehen
  const neueRechnung = () => {
    const { eigenkapital, tilgung, bindung, notar, wunsch } = daten.rechner;
    daten.rechner = Object.fromEntries(Object.entries({ eigenkapital, tilgung, bindung, notar, wunsch }).filter(x => x[1] != null));
    speichern(); rechner();
  };
  // Das Bundesland ergibt sich aus dem Ort. Selbst Gewähltes bleibt
  const landSetzen = () => {
    const el = form.elements, o = Mieten.finde(el.lage.value), land = o?.ort || o?.unklar ? 'Baden-Württemberg' : daten.rechner.plz && Auslesen.landZuPlz(daten.rechner.plz);
    if (land && !el.land.value) { el.land.value = land; el.steuer.value = fuerFeld(R.STEUER[land], '%'); }
  };
  form.oninput = e => {
    if (e.target.id === 'bild') return;
    e.target.closest('.eingabe')?.classList.remove('erkannt');
    if (e.target.id === 'land' && R.STEUER[e.target.value] != null) form.elements.steuer.value = fuerFeld(R.STEUER[e.target.value], '%');
    if (e.target.id === 'lage') {
      const o = Mieten.finde(e.target.value), wort = e.target.value.replace(/\d+/g, ' ').trim();
      daten.rechner.ort = o?.ort || wort || undefined; daten.rechner.plz = (e.target.value.match(/(?<!\d)\d{5}(?!\d)/) || [])[0];
    }
    if (e.target.id === 'zins') { auto = false; zinsStand(); }
    if (e.target.id === 'bindung') zinsStand();
    merken();
  };
  // Erst wenn der Ort fertig getippt ist: „Ulm“ ist noch nicht „Ulmen“
  form.elements.lage.addEventListener('change', () => { landSetzen(); merken(); });
  form.onsubmit = e => { e.preventDefault(); document.activeElement.blur(); };
  const bilderZeigen = () => { const vorschau = (Array.isArray(daten.rechner.bilder) ? daten.rechner.bilder : []).filter(u => /^data:image\//.test(u)); document.getElementById('bilder').innerHTML = vorschau.map(u => `<img src="${esc(u)}" alt="Hinzugefügter Screenshot">`).join(''); form.querySelector('#bildknopf span').textContent = vorschau.length ? 'Weitere hinzufügen' : 'Screenshots oder Video'; };
  bilderZeigen(); leserLaden().catch(() => {});
  document.getElementById('bild').onchange = async ev => {
    const dateien = [...ev.target.files].slice(0, 10), knopf = document.getElementById('bildknopf'), info = document.getElementById('gelesen'); ev.target.value = '';
    if (!dateien.length || knopf.classList.contains('aus')) return;
    knopf.classList.add('aus'); knopf.querySelector('input').disabled = true;
    info.innerHTML = '<p>Wird gelesen …</p><progress max="1"></progress>';
    let gelesen;
    try {
      gelesen = await bilderLesen(dateien, (nr, p) => { info.querySelector('p').textContent = (istVideo(dateien[nr]) ? 'Video wird gelesen, das dauert etwas. Lass die App offen …' : dateien.length > 1 ? `Bild ${nr + 1} von ${dateien.length} wird gelesen …` : 'Bild wird gelesen …'); info.querySelector('progress').value = (nr + p) / dateien.length; });
    } catch { gelesen = null; }
    const funde = gelesen?.map(x => x?.fund || null), minis = gelesen ? (await Promise.all(dateien.map((d, i) => istVideo(d) ? gelesen[i]?.mini : miniatur(d)))).filter(Boolean) : [];
    if (!form.isConnected) return;
    knopf.classList.remove('aus'); knopf.querySelector('input').disabled = false;
    if (!funde) { info.innerHTML = '<p class="minus">Das hat nicht geklappt. Beim allerersten Mal braucht die App dafür Internet.</p>'; return; }
    // Mehrere Bilder ergänzen sich, das erste mit einem Wert gilt
    const preis = funde.find(x => x?.kaufpreis)?.kaufpreis, andere = funde.filter(x => x?.kaufpreis && x.kaufpreis !== preis).length;
    const gleiche = gelesen.filter(x => x && (!x.fund.kaufpreis || x.fund.kaufpreis === preis));
    let fund = Object.assign({}, ...gleiche.map(x => x.fund).reverse());
    // Zusammengesetzt findet er auch, was über zwei Bilder verteilt ist, und zählt Wohnungen nicht doppelt
    if (gleiche.length > 1) { const ganz = Auslesen.auslesen(Auslesen.zusammen(gleiche.flatMap(x => x.lagen))); if (ganz.einzeln) { delete fund.flaeche; delete fund.miete; delete fund.jahresmiete; } fund = { ...fund, ...ganz, ...(preis ? { kaufpreis: preis } : {}) }; }
    const el = form.elements, alt = R.zahl(el.kaufpreis.value);
    if (fund.kaufpreis && alt && alt !== fund.kaufpreis && await fragen(`Im Bild steht ein anderer Kaufpreis: ${euro(fund.kaufpreis)}. Ist das eine neue Immobilie?`, 'Ja, neue Rechnung', 'Nein, gleiche')) {
      if (!daten.rechner.gesichert) inVerlauf();
      daten.rechner.bilder = [];
      for (const k of Object.keys(daten.rechner)) if (/^e[mf]\d+$|^(miete|flaeche)Summe$/.test(k)) delete daten.rechner[k];
      const innen = document.getElementById('jede').lastElementChild; innen.innerHTML = ''; delete innen.dataset.n; el.miete.readOnly = el.flaeche.readOnly = false;
      for (const k of ['titel', 'lage', 'kaufpreis', 'wohnungen', 'flaeche', 'miete', 'kosten', 'steuer', 'land']) el.namedItem(k).value = '';
      el.makler.value = '0'; daten.rechner.id = daten.rechner.ort = daten.rechner.plz = undefined;
      form.querySelectorAll('.erkannt').forEach(x => x.classList.remove('erkannt'));
    }
    daten.rechner.bilder = [...(daten.rechner.bilder || []), ...minis].slice(-6); bilderZeigen();
    const drin = [], setz = (k, wert, name, zeig) => { const i = el.namedItem(k); if (i.value && i.value !== wert) return; i.value = wert; i.closest('.eingabe').classList.add('erkannt'); if (i.dataset.zahl) fehler(i, ''); drin.push(`${name} ${zeig}`); };
    if (fund.kaufpreis) setz('kaufpreis', fuerFeld(fund.kaufpreis), 'Kaufpreis', euro(fund.kaufpreis));
    if (fund.wohnungen) setz('wohnungen', String(fund.wohnungen), 'Wohnungen:', fund.wohnungen);
    if (fund.einzeln && R.zahl(el.wohnungen.value) >= fund.einzeln.length) {
      jedeZeigen();
      // Hat er schon eine andere Summe eingetragen, bleibt seine stehen
      const frei = k => { const i = el[k], s = fund.einzeln.reduce((n, x) => n + (x[k] || 0), 0); return !i.value || i.readOnly || Math.abs(R.zahl(i.value) - s) < 1 || fund.einzeln.some(x => x[k] == null); };
      const darf = { flaeche: frei('flaeche'), miete: frei('miete') };
      for (const x of fund.einzeln) {
        const neu = [['ef', 'flaeche'], ['em', 'miete']].filter(([a, k]) => {
          const i = el[a + x.nr]; if (!i || x[k] == null || !darf[k] || i.value) return false;
          i.value = fuerFeld(x[k]); i.closest('.eingabe').classList.add('erkannt'); return true;
        });
        if (neu.length) drin.push(`Wohnung ${x.nr}${x.name ? ` (${x.name})` : ''}: ${neu.map(([, k]) => k === 'miete' ? euro(x.miete) + ' Kaltmiete' : zahlText(x.flaeche, x.flaeche % 1 ? 1 : 0) + '\u00a0m²').join(', ')}`);
      }
      jedeZeigen(); if (drin.some(t => /^Wohnung \d/.test(t))) document.getElementById('jede').open = true;
    }
    if (fund.flaeche) setz('flaeche', fuerFeld(fund.flaeche), 'Wohnfläche', zahlText(fund.flaeche, fund.flaeche % 1 ? 1 : 0) + '\u00a0m²');
    if (fund.miete) setz('miete', fuerFeld(fund.miete), 'Kaltmiete', euro(fund.miete) + (fund.jahresmiete ? ` (${euro(fund.jahresmiete)} im Jahr geteilt durch 12)` : ''));
    if (fund.kosten) setz('kosten', fuerFeld(fund.kosten), 'Kosten', euro(fund.kosten));
    if (fund.land && (!el.land.value || el.land.value === fund.land)) { setz('land', fund.land, 'Bundesland', fund.land); el.steuer.value = fuerFeld(R.STEUER[fund.land], '%'); }
    if (fund.ort && !el.lage.value.trim()) { daten.rechner.ort = fund.ort; daten.rechner.plz = fund.plz; setz('lage', `${fund.plz} ${fund.ort}`, 'Ort', `${fund.plz} ${fund.ort}`); }
    const offen = [['kaufpreis', 'Kaufpreis'], ['miete', 'Kaltmiete'], ['land', 'Bundesland']].filter(([k]) => !el.namedItem(k).value).map(x => x[1]);
    if (fund.makler) document.getElementById('neben').open = true;
    const kaputt = funde.filter(x => !x).length;
    info.innerHTML = `${drin.length ? `<p><b>Eingetragen, bitte kurz prüfen:</b></p><ul>${drin.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : '<p><b>Keine neuen Zahlen gefunden.</b> Am besten klappt ein Screenshot, auf dem Preis und Miete groß zu lesen sind.</p>'}
      ${fund.hausgeld ? `<p>Hausgeld laut Anzeige: ${euro(fund.hausgeld)}. Trag bei den Kosten nur den Teil ein, den der Mieter nicht zahlt.</p>` : ''}${fund.makler && R.zahl(el.makler.value, true) !== fund.makler ? `<p>Im Bild steht Makler ${fuerFeld(fund.makler, '%')}\u00a0%. Gerechnet wird mit ${esc(el.makler.value || '0')}\u00a0%. Kommt er extra dazu, trag ihn unten bei den Kaufnebenkosten ein.</p>` : ''}${offen.length ? `<p>Steht nicht im Bild: ${offen.join(', ')}</p>` : ''}${andere ? `<p class="minus">Die Bilder zeigen verschiedene Kaufpreise. Eingetragen ist nur die Immobilie für ${euro(preis)}. Füg die andere danach einzeln hinzu.</p>` : ''}${kaputt ? `<p class="minus">${kaputt === 1 ? (istVideo(dateien[gelesen.indexOf(null)]) ? 'Das Video ließ' : 'Ein Bild ließ') : kaputt + ' Dateien ließen'} sich nicht lesen.</p>` : ''}`;
    merken(drin.length > 0);
  };
  zinsNeu = () => { if (form.isConnected) { zinsStand(); rechne(); } };
  zinsNeu(); zinsenHolen();
}

/* ---------- Seiten ---------- */
function zeigen() {
  const [, art = '', id = '', teil = ''] = location.hash.split('/');
  const o = daten.objekte.find(x => x.id === decodeURIComponent(id));
  seite.className = ''; if (blatt.open) blatt.close();
  if (ladefehler) ueberblick();
  else if (art === 'rechner') rechner();
  else if (art === 'verlauf') verlauf();
  else if (art === 'neu') { formular(vorlage || {}, true); vorlage = null; }
  else if (art === 'objekt' && o) objektSeite(o);
  else if (art === 'bearbeiten' && o) formular(o, false, teil);
  else ueberblick();
  document.querySelectorAll('#leiste a').forEach(a => { if ((a.dataset.tab === 'rechner') === (art === 'rechner' || art === 'verlauf')) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  scrollTo(0, 0);
  if (springe && art === 'objekt' && o?.id === springe.id) seite.querySelector(`.kalender[data-kal=${springe.art}] .monat`)?.scrollIntoView({ block: 'start', behavior: 'instant' });
  springe = null;
  if (teil) seite.querySelector('.teil[open]')?.scrollIntoView({ block: 'start', behavior: 'instant' });
}
addEventListener('hashchange', zeigen);
// Über Mitternacht offen gelassen: Restschuld neu rechnen, aber kein Formular stören
addEventListener('online', zinsenHolen);
document.addEventListener('visibilitychange', () => { if (!document.hidden) zinsenHolen(); if (!document.hidden && !seite.querySelector('form')) { const y = scrollY; zeigen(); scrollTo(0, y); } });
zeigen(); zinsenHolen();
if ('serviceWorker' in navigator && !TEST) navigator.serviceWorker.register('sw.js').catch(() => {});
