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
function pruefen(d) {
  if (!d || !Array.isArray(d.objekte) || d.objekte.some(o => !o || typeof o.name !== 'string')) throw Error('Format');
  const zahlen = ['kaufpreis', 'wert', 'miete', 'kosten', 'rate', 'zins', 'restschuld', 'wohnungen', 'ferien', 'ferienPreis', 'ferienTage', 'monteur', 'monteurPreis', 'monteurTage', 'eigen'];
  return {
    name: typeof d.name === 'string' ? d.name.slice(0, 40) : '',
    ...Object.fromEntries(['erinnern', 'gesichertAm'].filter(k => /^\d{4}-\d\d-\d\d$/.test(d[k])).map(k => [k, d[k]])),
    ...(typeof d.gesichert === 'string' ? { gesichert: d.gesichert } : {}),
    ...(typeof d.unterschrift === 'string' ? { unterschrift: d.unterschrift.slice(0, 80) } : {}),
    ...(d.betten === true ? { betten: true } : {}),
    rechner: d.rechner && typeof d.rechner === 'object' ? d.rechner : {},
    entwuerfe: d.entwuerfe && typeof d.entwuerfe === 'object' && !Array.isArray(d.entwuerfe) ? d.entwuerfe : {},
    verlauf: (Array.isArray(d.verlauf) ? d.verlauf : []).filter(v => v && v.id && v.eingaben && typeof v.eingaben === 'object')
      .map(v => ({ id: String(v.id), datum: /^\d{4}-\d\d-\d\d$/.test(v.datum) ? v.datum : heute(), eingaben: v.eingaben })),
    objekte: d.objekte.map((o, i) => {
      const n = { id: String(o.id || Date.now() + '-' + i), name: o.name, adresse: String(o.adresse || ''), notiz: String(o.notiz || ''), stand: /^\d{4}-\d\d-\d\d$/.test(o.stand) ? o.stand : heute() };
      for (const z of zahlen) n[z] = Number.isFinite(o[z]) ? o[z] : null;
      // Nur wenn sie sich nicht aus Rate, Restschuld und Zins ergibt
      if (Number.isFinite(o.tilgung) && o.tilgung >= 0) n.tilgung = o.tilgung;
      for (const a of ['ferienPreise', 'monteurPreise']) {
        const gut = Object.entries(o[a] && typeof o[a] === 'object' ? o[a] : {}).filter(([nr, p]) => /^[1-9]\d*$/.test(nr) && Number.isFinite(p) && p >= 0);
        if (gut.length) n[a] = Object.fromEntries(gut);
      }
      for (const a of ['kalender', 'monteurKalender']) {
        const k = {};
        for (const [nr, tage] of Object.entries(o[a] && typeof o[a] === 'object' ? o[a] : {})) {
          const gut = Object.entries(tage && typeof tage === 'object' ? tage : {}).filter(([t, p]) => /^\d{4}-\d\d-\d\d$/.test(t) && Number.isFinite(p) && p >= 0);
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
      <div class="strasse" aria-hidden="true">${daten.objekte.slice(0, 6).map(o => haus(o)).join('')}</div></header>
      ${vf && fertig.length ? `<p class="hinweis">Bei ${vf} ${vf === 1 ? 'Objekt fehlt' : 'Objekten fehlen'} Wert oder Restschuld.</p>` : ''}
      ${erinnerung()}<h2>Deine Immobilien</h2>
      <ul class="liste">${alle.map(({ o, w }) => `<li><a href="#/objekt/${encodeURIComponent(o.id)}"><div class="oben">${haus(o)}<div><strong>${esc(o.name)}</strong><span>${ort(o)}</span><div class="arten">${einheiten(o)}</div></div></div>
        ${w.fehlt.length ? `<div class="fuss offen"><span>Fehlt noch: ${w.fehlt.join(', ')}</span><b aria-hidden="true">›</b></div>`
        : `<div class="fuss zahlen"><span>Einnahmen<b>${euro(w.miete)}</b></span><span>Abzüge<b>${euro(-(w.kosten + w.rate))}</b></span><span>${Math.round(w.uebrig) < 0 ? 'Fehlt' : 'Bleibt übrig'}<b class="${Math.round(w.uebrig) < 0 ? 'minus' : 'gut'}">${euro(Math.abs(w.uebrig))}</b></span></div>`}</a></li>`).join('')}</ul>
      <div class="knoepfe"><a class="knopf" href="#/neu">Objekt eintragen</a></div>${sicherung()}`;
  }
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
  try { neu = betten(pruefen(JSON.parse(await datei.text()))); } catch { melden('Das ist keine gültige Sicherung'); return; }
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
    ...(o.wohnungen > 0 || o.miete != null ? [[o.wohnungen > 0 ? stueck(o.wohnungen, 'Wohnung', 'Wohnungen') : 'Feste Miete', euro(o.miete)]] : []),
    ...(w.ferien !== 0 || o.ferien > 0 ? [w.kalender ? [`${stueck(o.ferien, 'Ferienwohnung', 'Ferienwohnungen')}<small>${monatsname(heute())} laut Kalender: ${belegtText(w.kalender.naechte, 'ferien')}</small>`, euro(w.ferien)] : kurz(o, 'ferien', 'Ferienwohnung', 'Ferienwohnungen', 'Nächte', w.ferien)] : []),
    ...(w.monteur !== 0 || o.monteur > 0 ? [!w.kalenderM && R.nurMiete(o) ? [stueck(o.monteur, 'Monteurbett', 'Monteurbetten'), 'feste Miete'] : w.kalenderM ? [`${stueck(o.monteur, 'Monteurbett', 'Monteurbetten')}<small>${monatsname(heute())} laut Kalender: ${viele(o, 'monteur') ? tageText(o, heute().slice(0, 7)) : belegtText(w.kalenderM.naechte, 'monteur')}</small>`, euro(w.monteur)] : kurz(o, 'monteur', 'Monteurbett', 'Monteurbetten', 'Tage', w.monteur)] : [])];
  if (o.eigen > 0) einnahmen.push([stueck(o.eigen, 'Wohnung Eigenbedarf', 'Wohnungen Eigenbedarf'), 'ohne Miete']);
  const da = einnahmen.some(x => x[1] !== 'fehlt');
  const kredit = [['Kreditrate im Monat', w.fehlt.includes('Kreditrate') ? 'fehlt' : euro(w.rate)], ['Davon Tilgung', w.tilgung == null || !w.rate ? 'fehlt' : euro(w.tilgung)], ['Noch offen (heute, gerechnet)', euro(w.schuld)], ['Zinssatz', o.zins == null ? 'fehlt' : zahlText(o.zins, 2) + ' %'], ['Abbezahlt in', dauer(w.restMonate)], ['Kaufpreis', euro(o.kaufpreis)], ['Heutiger Wert', euro(o.wert)], ['Gehört schon dir', euro(w.vermoegen)]].filter(x => x[1] !== 'fehlt');
  const link = `#/bearbeiten/${encodeURIComponent(o.id)}`;
  return `<header class="kopf"><a class="zurueck" href="#/">‹ Überblick</a><div class="oben">${haus(o)}<div><h1>${esc(o.name)}</h1><p>${ort(o)}</p></div></div>
    ${w.fehlt.length ? `<p class="was">Wie viel bleibt übrig?</p><p>Dafür fehlt noch: ${w.fehlt.join(', ')}.</p><div class="knoepfe"><a class="knopf hell" href="${link}">Angaben ergänzen</a></div>`
    : `<p class="was">${fehlbetrag ? 'Fehlt' : 'Bleibt'} ${w.ausKalender ? 'im ' + monatsname(heute()) : 'jeden Monat'}${fehlbetrag ? '' : ' übrig'}</p><div class="gross">${euro(Math.abs(w.uebrig))}</div><p>${w.ausKalender ? 'Vor Steuern' : `${fehlbetrag ? 'Das sind' : 'Macht'} ${euro(Math.abs(w.uebrig) * 12)} im Jahr, vor Steuern`}</p>`}</header>
    ${w.fehlt.length && !da ? '' : `<h2>${w.fehlt.length ? 'Einnahmen im Monat' : 'Abrechnung im Monat'}</h2>
    <div class="karte">${w.fehlt.length ? '' : balken(w)}<dl class="werte">${zeilen(einnahmen)}${w.fehlt.length ? '' : `
      <div class="summe"><dt>Einnahmen</dt><dd>${euro(w.miete)}</dd></div>
      ${teile(w).filter(([k]) => k !== 'uebrig').map(([k, v]) => `<div><dt><i class="${k}"></i>${NAMEN[k]}</dt><dd>${euro(-v)}</dd></div>`).join('')}
      <div class="summe"><dt>${fehlbetrag ? '' : '<i class="uebrig"></i>'}${fehlbetrag ? 'Fehlt' : 'Bleibt übrig'}</dt><dd class="${fehlbetrag ? 'minus' : 'gut'}">${euro(Math.abs(w.uebrig))}</dd></div>`}</dl></div>`}
    ${w.tilgung >= .5 && !w.fehlt.length ? `<p class="hinweis">Die Tilgung ist nicht weg: Um ${euro(w.tilgung)} sinken diesen Monat deine Schulden.</p>` : ''}
    ${o.ferien >= 1 ? kalender(o, 'ferien') : ''}${o.monteur >= 1 ? kalender(o, 'monteur') : ''}
    ${kredit.length ? `<h2>Kredit und Wert</h2>${werte(kredit)}` : ''}
    ${w.schuld > 0 ? `<p class="hinweis">Gerechnet ab ${euro(o.restschuld)} am ${datum(o.stand)}, bei gleichem Zins und gleicher Rate. Genau steht es auf dem Kontoauszug der Bank.</p>` : ''}
    ${o.notiz ? `<h2>Notiz</h2><div class="karte" style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(o.notiz)}</div>` : ''}
    <div class="knoepfe"><a class="knopf" href="${link}">Bearbeiten</a>${hatStrasse(o) ? `<a class="knopf still" href="https://maps.apple.com/?q=${encodeURIComponent(o.adresse)}" target="_blank" rel="noopener noreferrer">Auf der Karte zeigen</a>` : ''}</div>`;
}

/* ---------- Kalender der Ferienwohnungen und Monteurbetten ---------- */
const monatsname = t => new Date(+t.slice(0, 4), t.slice(5, 7) - 1, 1).toLocaleDateString('de-DE', { month: 'long' });
const KAL = {
  ferien: { k: 'kalender', titel: 'Kalender Ferienwohnungen', eins: 'Wohnung', gruppe: 'Ferienwohnung', preis: 'Preis pro Nacht', tage: ['Nacht', 'Nächte'] },
  monteur: { k: 'monteurKalender', titel: 'Kalender Monteurbetten', eins: 'Bett', gruppe: 'Monteurbett', preis: 'Preis pro Tag', tage: ['Tag', 'Tage'] },
};
const belegtText = (n, art) => `${n} ${KAL[art].tage[n === 1 ? 0 : 1]} belegt`;
let kale = {};
function kalender(o, art) {
  if (kale.id !== o.id) kale = { id: o.id, ferien: { nr: 1, monat: heute().slice(0, 7) }, monteur: { nr: 1, monat: heute().slice(0, 7) } };
  if (viele(o, art)) return bettenKalender(o);
  const kal = kale[art], K = KAL[art];
  if (kal.nr > o[art]) kal.nr = 1;
  const [j, m] = kal.monat.split('-').map(Number), tage = o[K.k]?.[kal.nr] || {}, zahl = Math.min(60, Math.floor(o[art]));
  const leer = (new Date(j, m - 1, 1).getDay() + 6) % 7, letzter = new Date(j, m, 0).getDate();
  const eine = R.belegt(o, kal.monat, kal.nr, art) || { naechte: 0, summe: 0 }, alle = R.belegt(o, kal.monat, 0, art) || eine;
  const felder = Array.from({ length: letzter }, (_, i) => {
    const t = `${kal.monat}-${String(i + 1).padStart(2, '0')}`, p = tage[t], da = p != null;
    return `<button type="button" data-tag="${t}" aria-pressed="${da}"${t === heute() || t === kal.tag ? ` class="${t === heute() ? 'heute ' : ''}${t === kal.tag ? 'gewaehlt' : ''}"` : ''} aria-label="${i + 1}. ${monatsname(t)}, ${da ? `belegt, ${euro(p)}` : 'frei'}">${i + 1}<small>${da ? zahlText(Math.round(p)) + '\u00a0€' : ''}</small></button>`;
  }).join('');
  if (tage[kal.tag] == null) kal.tag = null;
  return `<h2>${K.titel}</h2><div class="karte kalender" data-kal="${art}">
    ${zahl > 1 ? `<div class="wahl" role="group" aria-label="${K.gruppe}">${Array.from({ length: zahl }, (_, i) => `<button type="button" data-nr="${i + 1}" aria-pressed="${kal.nr === i + 1}">${K.eins} ${i + 1}</button>`).join('')}</div>` : ''}
    ${feld('kalpreis' + (art === 'ferien' ? '' : 'M'), zahl > 1 ? `${K.preis}, ${K.eins} ${kal.nr}` : K.preis, '€', fuerFeld(R.preis(o, art, kal.nr), ''), 'Wird beim Antippen eingesetzt. Danach kannst du jeden Tag einzeln ändern.')}
    <div class="monat"><button type="button" data-weiter="-1" aria-label="Voriger Monat">‹</button><strong>${monatsname(kal.monat)} ${j}</strong><button type="button" data-weiter="1" aria-label="Nächster Monat">›</button></div>
    <div class="tage"><span>Mo</span><span>Di</span><span>Mi</span><span>Do</span><span>Fr</span><span>Sa</span><span>So</span>${'<i></i>'.repeat(leer)}${felder}</div>
    ${kal.tag ? `<div class="tagpreis">${feld('tagpreis' + (art === 'ferien' ? '' : 'M'), `Preis am ${+kal.tag.slice(8)}.${+kal.tag.slice(5, 7)}.`, '€', fuerFeld(tage[kal.tag], ''))}<button type="button" class="knopf still" data-frei>Wieder frei</button></div>` : ''}
    <dl class="werte"><div class="summe"><dt>${zahl > 1 ? `${K.eins} ${kal.nr}` : monatsname(kal.monat)}<small>${belegtText(eine.naechte, art)}</small></dt><dd class="gut">${euro(eine.summe)}</dd></div>
    ${zahl > 1 ? `<div><dt>Alle ${zahl} zusammen<small>${belegtText(alle.naechte, art)}</small></dt><dd>${euro(alle.summe)}</dd></div>` : ''}</dl>
    <p class="hinweis">Tipp auf einen Tag, dann ist er belegt. Tipp ihn noch mal an, um seinen Preis zu ändern oder ihn wieder frei zu machen. ${o[K.k] ? `Oben zählt, was im ${monatsname(heute())} im Kalender steht.` : 'Sobald hier etwas eingetragen ist, rechnet die App oben mit dem Kalender.'}</p></div>`;
}
// Seite neu zeichnen, aber der Kalender k bleibt stehen und bekommt nur einzelne Teile neu (sonst geht die Tastatur zu)
function rundherum(o, art, k, teile) {
  const t = document.createElement('template'); t.innerHTML = objektHtml(o);
  const nk = t.content.querySelector(`.kalender[data-kal=${art}]`), neue = [...t.content.children], i = neue.indexOf(nk), oben = k.getBoundingClientRect().top;
  [...seite.children].forEach(e => { if (e !== k) e.remove(); });
  k.before(...neue.slice(0, i)); k.after(...neue.slice(i + 1));
  scrollBy({ top: k.getBoundingClientRect().top - oben, behavior: 'instant' });
  for (const w of teile) k.querySelector(w).replaceWith(nk.querySelector(w));
  // Der andere Kalender wurde neu gezeichnet und muss wieder reagieren
  for (const a of Object.keys(KAL)) if (a !== art && o[a] >= 1) kalenderTippen(o, a);
}
function kalenderTippen(o, art) {
  if (viele(o, art)) return bettenTippen(o);
  const K = KAL[art], kal = kale[art], da = `.kalender[data-kal=${art}]`, k = seite.querySelector(da), preis = k.querySelector('[id^=kalpreis]');
  // Neu zeichnen, ohne dass der Kalender unter dem Finger wegrutscht
  const neu = wahl => {
    const vorher = k.getBoundingClientRect().top; objektSeite(o);
    const n = seite.querySelector(da); scrollBy({ top: n.getBoundingClientRect().top - vorher, behavior: 'instant' });
    n.querySelector(wahl)?.focus({ preventScroll: true });
  };
  // Der Preis oben gehört zur gewählten Wohnung und wird gleich gemerkt
  preis.addEventListener('input', () => {
    const p = R.zahl(preis.value); fehler(preis, '');
    if (!(p > 0)) return;
    if (o[art] === 1) o[art + 'Preis'] = p; else o[art + 'Preise'] = { ...o[art + 'Preise'], [kal.nr]: p };
    if (speichern()) auffrischen();
  });
  const sichernOder = alt => { if (speichern()) return true; if (alt) o[K.k] = alt; else delete o[K.k]; return false; };
  // Preis eines Tages: Summen laufen beim Tippen mit, das Feld selbst bleibt stehen (sonst geht die Tastatur zu)
  const einer = k.querySelector('[id^=tagpreis]');
  einer?.addEventListener('input', () => {
    const p = R.zahl(einer.value);
    if (p == null) { fehler(einer, ''); return; }
    if (!(p >= 0)) { fehler(einer, 'Bitte nur eine Zahl eingeben'); return; }
    fehler(einer, ''); const alt = o[K.k];
    o[K.k] = { ...alt, [kal.nr]: { ...alt[kal.nr], [kal.tag]: p } };
    if (sichernOder(alt)) auffrischen();
  });
  // Leer gelassen: der alte Preis gilt weiter und steht wieder da
  einer?.addEventListener('blur', () => { if (!einer.value.trim() && kal.tag) einer.value = fuerFeld(o[K.k][kal.nr][kal.tag], ''); });
  function auffrischen() { rundherum(o, art, k, ['.tage', '.werte']); }
  k.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.nr) { kal.nr = +b.dataset.nr; kal.tag = null; return neu(`[data-nr="${kal.nr}"]`); }
    if (b.dataset.weiter) {
      const [j, m] = kal.monat.split('-').map(Number), d = new Date(j, m - 1 + +b.dataset.weiter, 1);
      kal.tag = null; kal.monat = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; return neu(`[data-weiter="${b.dataset.weiter}"]`);
    }
    const frei = 'frei' in b.dataset, t = frei ? kal.tag : b.dataset.tag, alt = o[K.k], kopie = JSON.parse(JSON.stringify(alt || {})), tage = kopie[kal.nr] ??= {};
    if (frei) { delete tage[t]; kal.tag = null; }
    else if (tage[t] != null) { kal.tag = t; return neu(`[data-tag="${t}"]`); }
    else {
      const p = R.zahl(preis.value);
      if (!(p > 0)) { fehler(preis, `Erst den ${K.preis} eintragen`); preis.focus(); return; }
      tage[t] = p; kal.tag = t;
    }
    if (!Object.keys(tage).length) delete kopie[kal.nr];
    if (Object.keys(kopie).length) o[K.k] = kopie; else delete o[K.k];
    sichernOder(alt);
    neu(`[data-tag="${t}"]`);
  });
}

/* Betten: viele auf einmal. Anzahl und Tage wählen, ersten Tag antippen, fertig. */
const viele = (o, art) => art === 'monteur' && o.monteur >= 2;
const bettenZahl = o => Math.min(60, Math.floor(o.monteur));
const tagPlus = (t, n) => { const d = new Date(+t.slice(0, 4), t.slice(5, 7) - 1, +t.slice(8) + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const kurzTag = t => `${+t.slice(8)}.${+t.slice(5, 7)}.`;
const bettenWort = n => stueck(n, 'Bett', 'Betten'), tageWort = n => stueck(n, 'Tag', 'Tage');
// Belegte Betten an einem Tag: [Nummer, Preis]
const belegteBetten = (o, t) => Array.from({ length: bettenZahl(o) }, (_, i) => [i + 1, o.monteurKalender?.[i + 1]?.[t]]).filter(x => x[1] != null);
const tageText = (o, monat) => { const [j, m] = monat.split('-').map(Number), n = Array.from({ length: new Date(j, m, 0).getDate() }, (_, i) => belegteBetten(o, `${monat}-${String(i + 1).padStart(2, '0')}`)).filter(x => x.length).length; return n ? `an ${n} ${n === 1 ? 'Tag' : 'Tagen'} belegt` : 'nichts belegt'; };
// Ein gemeinsamer Preis, sonst null
const gleicherPreis = liste => liste.length && liste.every(p => p === liste[0]) ? liste[0] : null;
// Nummern lesbar: 1 bis 7, 9
const nummern = l => { const g = []; for (const n of l) { const z = g[g.length - 1]; if (z && z[1] === n - 1) z[1] = n; else g.push([n, n]); } return g.map(([a, b]) => a === b ? a : b === a + 1 ? `${a}, ${b}` : `${a} bis ${b}`).join(', '); };
function bettenWahl(o) {
  const kal = kale.monteur, n = bettenZahl(o);
  kal.wahl = (kal.wahl || Array.from({ length: n }, (_, i) => i + 1)).filter(x => x <= n); kal.dauer ??= 1;
  return kal;
}
function bettenKalender(o) {
  const kal = bettenWahl(o), n = bettenZahl(o), [j, m] = kal.monat.split('-').map(Number);
  const leer = (new Date(j, m - 1, 1).getDay() + 6) % 7, letzter = new Date(j, m, 0).getDate(), summe = R.belegt(o, kal.monat, 0, 'monteur')?.summe || 0;
  const felder = Array.from({ length: letzter }, (_, i) => {
    const t = `${kal.monat}-${String(i + 1).padStart(2, '0')}`, b = belegteBetten(o, t).length;
    return `<button type="button" data-tag="${t}" aria-pressed="${b > 0}" class="${b && b < n ? 'teil ' : ''}${t === heute() ? 'heute ' : ''}${t === kal.tag ? 'gewaehlt' : ''}" aria-label="${i + 1}. ${monatsname(t)}, ${b ? `${b} von ${n} Betten belegt` : 'frei'}">${i + 1}<small>${b ? `${b}/${n}` : ''}</small></button>`;
  }).join('');
  const preise = kal.wahl.map(nr => R.preis(o, 'monteur', nr)), p = gleicherPreis(preise);
  return `<h2>${KAL.monteur.titel}</h2><div class="karte kalender" data-kal="monteur">
    <div class="paar zwei">${feld('bettenzahl', 'Wie viele Betten?', 'Betten', kal.wahl.length || '')}${feld('bettentage', 'Wie viele Tage?', 'Tage', kal.dauer || '')}</div>
    <div><p class="welche">Welche Betten?</p><div class="wahl betten" role="group" aria-label="Welche Betten?">${Array.from({ length: n }, (_, i) => `<button type="button" data-nr="${i + 1}" aria-label="Bett ${i + 1}" aria-pressed="${kal.wahl.includes(i + 1)}">${i + 1}</button>`).join('')}</div></div>
    ${feld('kalpreisM', 'Preis pro Bett und Tag', '€', fuerFeld(p, ''))}
    <p class="hinweis los"><b>Jetzt den ersten Tag antippen.</b> Dann ist alles auf einmal eingetragen.</p>
    <div class="monat"><button type="button" data-weiter="-1" aria-label="Voriger Monat">‹</button><strong>${monatsname(kal.monat)} ${j}</strong><button type="button" data-weiter="1" aria-label="Nächster Monat">›</button></div>
    <div class="tage"><span>Mo</span><span>Di</span><span>Mi</span><span>Do</span><span>Fr</span><span>Sa</span><span>So</span>${'<i></i>'.repeat(leer)}${felder}</div>
    <div class="tagfeld">${bettenTag(o)}</div>
    <dl class="werte"><div class="summe"><dt>${monatsname(kal.monat)}, alle Betten<small>${tageText(o, kal.monat)}</small></dt><dd class="gut">${euro(summe)}</dd></div></dl>
    <p class="hinweis">${n - 1}/${n} heißt: ${n - 1} von ${n} Betten sind belegt. Tipp einen belegten Tag an, um den Preis zu ändern oder Betten wieder frei zu machen. ${o.monteurKalender ? `Oben zählt, was im ${monatsname(heute())} im Kalender steht.` : 'Sobald hier etwas eingetragen ist, rechnet die App oben mit dem Kalender.'}</p></div>`;
}
// Alle Tage ab dem gewählten, für die gewählten Betten: was ist belegt, was frei?
function bettenBereich(o, kal) {
  const alle = kal.wahl.flatMap(nr => Array.from({ length: kal.dauer }, (_, i) => [nr, tagPlus(kal.tag, i)]));
  return { belegt: alle.filter(([nr, t]) => o.monteurKalender?.[nr]?.[t] != null), frei: alle.filter(([nr, t]) => o.monteurKalender?.[nr]?.[t] == null) };
}
const spanne = kal => kal.dauer > 1 ? `${kurzTag(kal.tag)} bis ${kurzTag(tagPlus(kal.tag, kal.dauer - 1))}` : kurzTag(kal.tag);
// Feld unter dem Kalender für den angetippten Tag
function bettenTag(o) {
  const kal = kale.monteur, da = kal.tag ? belegteBetten(o, kal.tag) : [];
  if (!da.length) { kal.tag = null; return ''; }
  const kopf = `<p><b>${kurzTag(kal.tag)}: ${da.length} von ${bettenZahl(o)} Betten belegt</b><br>${da.length === 1 ? 'Bett' : 'Betten'} ${nummern(da.map(x => x[0]))}</p>`;
  if (!kal.wahl.length || !kal.dauer) return `<div class="tagpreis">${kopf}</div>`;
  const { belegt, frei } = bettenBereich(o, kal), zahl = l => new Set(l.map(x => x[0])).size, preise = belegt.map(([nr, t]) => o.monteurKalender[nr][t]);
  return `<div class="tagpreis">${kopf}
    ${belegt.length ? feld('tagpreisM', `Preis pro Bett, ${spanne(kal)}`, '€', fuerFeld(gleicherPreis(preise), ''), gleicherPreis(preise) == null ? 'Die Betten haben verschiedene Preise. Was du hier eintippst, gilt für alle gewählten.' : '') : ''}
    ${frei.length ? `<button type="button" class="knopf still" data-dazu>${bettenWort(zahl(frei))} dazu eintragen</button>` : ''}
    ${belegt.length ? `<button type="button" class="knopf still" data-frei>${bettenWort(zahl(belegt))} frei machen</button>` : ''}</div>`;
}
function bettenTippen(o) {
  const kal = bettenWahl(o), n = bettenZahl(o), k = seite.querySelector('.kalender[data-kal=monteur]'), f = id => k.querySelector('#' + id), preis = f('kalpreisM');
  // Alles neu außer den Feldern oben, damit die Tastatur offen bleibt
  const frisch = (mitTag = true) => { rundherum(o, 'monteur', k, ['.monat', '.tage', '.werte', ...(mitTag ? ['.tagfeld'] : [])]); };
  const wahlZeigen = () => {
    k.querySelectorAll('[data-nr]').forEach(b => b.setAttribute('aria-pressed', kal.wahl.includes(+b.dataset.nr)));
    const p = kal.wahl.map(nr => R.preis(o, 'monteur', nr));
    preis.value = fuerFeld(gleicherPreis(p), ''); preis.placeholder = p.some(x => x != null) && gleicherPreis(p) == null ? 'je nach Bett' : ''; fehler(preis, '');
    k.querySelector('.tagfeld').innerHTML = bettenTag(o);
  };
  const aendern = tun => {
    const alt = o.monteurKalender, kopie = JSON.parse(JSON.stringify(alt || {}));
    tun(kopie); for (const nr of Object.keys(kopie)) if (!Object.keys(kopie[nr]).length) delete kopie[nr];
    if (Object.keys(kopie).length) o.monteurKalender = kopie; else delete o.monteurKalender;
    if (speichern()) return true;
    if (alt) o.monteurKalender = alt; else delete o.monteurKalender;
    return false;
  };
  const eintragen = t => {
    if (!kal.wahl.length) { fehler(f('bettenzahl'), `Bitte 1 bis ${n} eintragen`); f('bettenzahl').focus(); return; }
    if (!kal.dauer) { fehler(f('bettentage'), 'Bitte 1 bis 366 eintragen'); f('bettentage').focus(); return; }
    if (kal.wahl.some(nr => !(R.preis(o, 'monteur', nr) > 0))) { fehler(preis, 'Erst den Preis pro Bett und Tag eintragen'); preis.focus(); return; }
    kal.tag = t; const { frei, belegt } = bettenBereich(o, kal);
    // Was schon belegt ist, behält seinen Preis
    if (aendern(x => { for (const [nr, tag] of frei) (x[nr] ??= {})[tag] = R.preis(o, 'monteur', nr); })) melden(belegt.length ? 'Eingetragen. Schon Belegtes blieb, wie es war.' : `${bettenWort(kal.wahl.length)} für ${tageWort(kal.dauer)} eingetragen`);
    frisch();
  };
  wahlZeigen();
  k.addEventListener('input', e => {
    const i = e.target, z = R.zahl(i.value);
    if (i.id === 'bettenzahl') {
      const gut = Number.isInteger(z) && z >= 1 && z <= n; fehler(i, i.value.trim() && !gut ? `Es gibt ${n} Betten` : '');
      kal.wahl = gut ? Array.from({ length: z }, (_, x) => x + 1) : []; wahlZeigen();
    } else if (i.id === 'bettentage') {
      const gut = Number.isInteger(z) && z >= 1 && z <= 366; fehler(i, i.value.trim() && !gut ? 'Bitte 1 bis 366 eintragen' : '');
      kal.dauer = gut ? z : 0; k.querySelector('.tagfeld').innerHTML = bettenTag(o);
    } else if (i.id === 'kalpreisM') {
      fehler(i, ''); if (!(z > 0) || !kal.wahl.length) return;
      // Alle Betten: Preis für alle. Nur einige: eigener Preis für diese
      if (kal.wahl.length === n) { o.monteurPreis = z; const rest = Object.entries(o.monteurPreise || {}).filter(([nr]) => +nr > n); if (rest.length) o.monteurPreise = Object.fromEntries(rest); else delete o.monteurPreise; }
      else o.monteurPreise = { ...o.monteurPreise, ...Object.fromEntries(kal.wahl.map(nr => [nr, z])) };
      if (speichern()) frisch(false);
    } else if (i.id === 'tagpreisM') {
      if (z == null) { fehler(i, ''); return; }
      if (!(z >= 0)) { fehler(i, 'Bitte nur eine Zahl eingeben'); return; }
      fehler(i, ''); const { belegt } = bettenBereich(o, kal);
      if (aendern(x => { for (const [nr, t] of belegt) x[nr][t] = z; })) frisch(false);
    }
  });
  k.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    let fokus;
    if (b.dataset.nr) {
      const nr = +b.dataset.nr; kal.wahl = kal.wahl.includes(nr) ? kal.wahl.filter(x => x !== nr) : [...kal.wahl, nr].sort((a, c) => a - c);
      f('bettenzahl').value = kal.wahl.length || ''; fehler(f('bettenzahl'), ''); wahlZeigen(); return;
    }
    if (b.dataset.weiter) {
      const [j, m] = kal.monat.split('-').map(Number), d = new Date(j, m - 1 + +b.dataset.weiter, 1);
      kal.tag = null; kal.monat = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; frisch(); fokus = `[data-weiter="${b.dataset.weiter}"]`;
    } else if (b.dataset.tag) {
      // Freier Tag: gleich eintragen. Belegter Tag: nur zeigen, damit nichts aus Versehen dazukommt
      const t = b.dataset.tag; fokus = `[data-tag="${t}"]`;
      if (belegteBetten(o, t).length) { kal.tag = t; frisch(); } else { eintragen(t); if (document.activeElement?.matches('input')) return; }
    } else if ('dazu' in b.dataset) { eintragen(kal.tag); if (document.activeElement?.matches('input')) return; }
    else if ('frei' in b.dataset) {
      const { belegt } = bettenBereich(o, kal); fokus = `[data-tag="${kal.tag}"]`;
      if (aendern(x => { for (const [nr, t] of belegt) delete x[nr][t]; })) melden('Wieder frei');
      frisch();
    }
    if (fokus) k.querySelector(fokus)?.focus({ preventScroll: true });
  });
}

/* ---------- Felder ---------- */
const fuerFeld = (n, k) => n == null ? '' : k === '%' ? String(n).replace('.', ',') : n.toLocaleString('de-DE', { maximumFractionDigits: 2 });
function feld(id, label, einheit, wert, hilfe = '') {
  return `<div class="feld"><label for="${id}">${label}</label><div class="eingabe"><input id="${id}" name="${id}" inputmode="decimal" autocomplete="off" data-zahl="${einheit}" value="${esc(wert)}"><span>${einheit}</span></div>${hilfe ? `<small>${hilfe}</small>` : ''}</div>`;
}
const textfeld = (id, label, wert, platz) => `<div class="feld"><label for="${id}">${label}</label><div class="eingabe"><input id="${id}" name="${id}" autocomplete="off" maxlength="120" placeholder="${platz}" value="${esc(wert)}"></div></div>`;
function lesen(input) {
  const n = R.zahl(input.value, input.dataset.zahl === '%');
  const schlecht = n != null && !(n >= 0);
  fehler(input, schlecht ? 'Bitte nur eine Zahl eingeben' : '');
  return schlecht ? NaN : n;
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
function formular(o, neu) {
  const schluessel = neu ? 'neu' : o.id;
  if (neu && Object.keys(o).length) delete daten.entwuerfe.neu;
  const entwurf = daten.entwuerfe[schluessel];
  const f = (k, l, e, h) => feld(k, l, e, fuerFeld(o[k], e === '%' ? '%' : ''), h);
  seite.innerHTML = `<div class="titel"><a class="zurueck" href="${neu ? '#/' : '#/objekt/' + encodeURIComponent(o.id)}">‹ Zurück</a><h1>${neu ? 'Objekt eintragen' : 'Objekt bearbeiten'}</h1><p>Nur der Name muss sein. Den Rest kannst du später ergänzen.</p></div>
    <form novalidate class="bloecke"><section>${textfeld('name', 'Name', o.name, 'z. B. Wohnung Lindenstraße')}${textfeld('adresse', 'Adresse', o.adresse, 'Straße, Ort')}</section>
    <section><h2>Wohnungen, fest vermietet</h2><div class="paar">${f('wohnungen', 'Anzahl', 'Stück')}${f('miete', 'Kaltmiete im Monat', '€', 'Alle zusammen, ohne Nebenkosten')}</div>${f('eigen', 'Eigenbedarf', 'Stück', 'Wohnungen, in denen du selbst wohnst. Oben nicht mitzählen.')}</section>
    <details${o.ferien > 0 ? ' open' : ''}><summary>Ferienwohnungen</summary>${f('ferien', 'Anzahl', 'Stück', 'Ist eine fest vermietet? Dann zähl sie oben bei den Wohnungen mit.')}<div class="paar">${f('ferienPreis', 'Preis pro Nacht', '€')}${f('ferienTage', 'Belegt im Monat', 'Nächte', 'Im Schnitt, pro Ferienwohnung')}</div><div class="einzeln" data-art="ferien"></div><p class="hinweis">Genauer geht es mit dem Kalender. Du findest ihn nach dem Speichern auf der Seite des Hauses.</p></details>
    <details${o.monteur > 0 ? ' open' : ''}><summary>Bettvermietung (Monteure)</summary>${f('monteur', 'Anzahl Betten', 'Stück', 'Alle Betten im Haus zusammen, nicht die Zimmer')}<div class="paar">${f('monteurPreis', 'Preis pro Tag', '€', 'Für ein Bett')}${f('monteurTage', 'Belegt im Monat', 'Tage', 'Im Schnitt, pro Bett')}</div><div class="einzeln" data-art="monteur"></div><p class="hinweis">Genauer geht es mit dem Kalender. Du findest ihn nach dem Speichern auf der Seite des Hauses.</p></details>
    <section><h2>Ausgaben im Monat</h2>${f('kosten', 'Kosten, die du selbst zahlst', '€', 'Zum Beispiel Verwaltung und Rücklage')}${f('rate', 'Kreditrate an die Bank', '€', 'Zinsen und Tilgung zusammen')}</section>
    <section><h2>Kredit</h2><div class="paar">${f('restschuld', 'Restschuld', '€', '0, wenn abbezahlt')}<div class="feld"><label for="stand">Restschuld am</label><div class="eingabe"><input type="date" id="stand" name="stand" value="${esc(o.stand || heute())}" max="${heute()}"></div></div></div>
    <div class="paar">${f('zins', 'Zinssatz im Jahr', '%')}${f('tilgung', 'Tilgung im Monat', '€')}</div><p class="hinweis" id="tilginfo" role="status"></p></section>
    <section><h2>Wert</h2><div class="paar">${f('kaufpreis', 'Kaufpreis', '€')}${f('wert', 'Heutiger Wert', '€', 'Leer lassen, wenn du ihn nicht kennst')}</div></section>
    <section><div class="feld"><label for="notiz">Notiz</label><div class="eingabe"><textarea id="notiz" name="notiz" rows="3" maxlength="2000">${esc(o.notiz)}</textarea></div></div></section>
    <div class="knoepfe"><button class="knopf">Speichern</button>${neu ? '' : '<button type="button" class="knopf weg">Löschen</button>'}</div></form>`;
  const form = seite.querySelector('form');
  // Angefangenes bleibt erhalten, auch wenn die App geschlossen wird
  const merken = () => { daten.entwuerfe[schluessel] = Object.fromEntries([...form.elements].filter(i => i.name).map(i => [i.name, i.value])); speichern(); };
  // Ab zwei Wohnungen oder Betten: für jede ein eigenes Preisfeld
  const einzeln = (werte = {}) => form.querySelectorAll('.einzeln').forEach(b => {
    const a = b.dataset.art, n = R.zahl(form.elements[a].value), anzahl = n >= 2 ? Math.min(60, Math.floor(n)) : 0;
    if (b.querySelectorAll('input').length !== anzahl) {
      const merk = JSON.parse(b.dataset.merk || '{}'); b.querySelectorAll('input').forEach(i => { merk[i.name] = i.value; }); b.dataset.merk = JSON.stringify(merk);
      const wert = nr => { const k = `${a}Preis_${nr}`; return werte[k] ?? merk[k] ?? fuerFeld(o[a + 'Preise']?.[nr], ''); };
      b.innerHTML = !anzahl ? '' : `<h3>Eigener Preis je ${a === 'ferien' ? 'Wohnung' : 'Bett'}</h3><p class="hinweis">Leer heißt: Der Preis oben gilt.</p><div class="paar">${Array.from({ length: anzahl }, (_, i) => feld(`${a}Preis_${i + 1}`, `${a === 'ferien' ? 'Wohnung' : 'Bett'} ${i + 1}`, '€', wert(i + 1))).join('')}</div>`;
    }
    b.querySelectorAll('input').forEach(i => { i.dataset.sonst = i.placeholder = form.elements[a + 'Preis'].value; });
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
    form.querySelectorAll('details').forEach(d => { if ([...d.querySelectorAll('input')].some(i => i.value)) d.open = true; });
    form.insertAdjacentHTML('beforebegin', '<div class="entwurf"><p>Deine angefangenen Eingaben sind noch da. Zum Übernehmen unten auf „Speichern“ tippen.</p><button type="button" class="knopf still">Verwerfen</button></div>');
    seite.querySelector('.entwurf button').onclick = () => { delete daten.entwuerfe[schluessel]; speichern(); formular(neu ? {} : o, neu); };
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
    form.querySelectorAll('.einzeln').forEach(b => { const i = [...b.querySelectorAll('input')]; if (i.length && i.every(x => x.value.trim())) delete l[b.dataset.art + 'Preis']; });
    if (da('monteur') && z('miete') != null && !da('monteurPreis') && !da('monteurTage')) for (const k of ['monteur', 'monteurPreis', 'monteurTage']) delete l[k];
    if (da('wohnungen')) l.miete = noch;
    else if (!da('ferien') && !da('monteur') && !da('eigen')) l.miete = 'Oder unten Ferienwohnungen oder Bettvermietung eintragen';
    if (z('restschuld') !== 0) l.rate = l.restschuld = l.zins = noch;
    fehltNoch(form, l);
  };
  form.addEventListener('input', offen); offen();
  // Feld verlassen: ein geleertes Feld füllt sich aus den anderen wieder
  form.addEventListener('focusout', e => { if (['rate', 'tilgung', 'restschuld', 'zins'].includes(e.target.name)) setTimeout(() => { if (form.isConnected) { const vor = form.elements.rate.value + '|' + form.elements.tilgung.value; kreditRechnen(); if (vor !== form.elements.rate.value + '|' + form.elements.tilgung.value) { merken(); offen(); } } }); });
  form.onsubmit = e => {
    e.preventDefault();
    const n = { id: o.id || Date.now().toString(36) + Math.random().toString(36).slice(2, 6) };
    let erstes = null;
    form.querySelectorAll('[data-zahl]').forEach(i => { n[i.name] = lesen(i); if (i.name.endsWith('Tage') && n[i.name] > 31) { fehler(i, 'Höchstens 31'); n[i.name] = NaN; } if (Number.isNaN(n[i.name])) erstes ??= i; });
    for (const a of ['ferien', 'monteur']) {
      const anzahl = n[a] >= 2 ? n[a] : 0, preise = Object.fromEntries(Object.entries(o[a + 'Preise'] || {}).filter(([nr]) => +nr > anzahl));
      for (const k of Object.keys(n)) if (k.startsWith(a + 'Preis_')) { if (n[k] != null) preise[k.split('_')[1]] = n[k]; delete n[k]; }
      if (Object.keys(preise).length) n[a + 'Preise'] = preise;
    }
    // Ergibt sich die Tilgung aus den anderen Angaben, wird sie nicht extra gespeichert: Sie ändert sich jeden Monat
    if (n.tilgung == null || n.restschuld === 0 || n.restschuld > 0 && n.zins != null && n.rate != null) { if (!Number.isNaN(n.tilgung)) delete n.tilgung; }
    const el = form.elements, name = el.namedItem('name');
    n.name = name.value.trim(); n.adresse = el.adresse.value.trim(); n.notiz = el.notiz.value.trim();
    for (const { k } of Object.values(KAL)) if (o[k]) n[k] = o[k];
    n.stand = el.stand.value && el.stand.value <= heute() ? el.stand.value : heute();
    fehler(name, n.name ? '' : 'Bitte einen Namen eingeben'); if (!n.name) erstes = name;
    if (erstes) { const zu = erstes.closest('details'); if (zu) zu.open = true; erstes.focus(); return; }
    const alt = daten.objekte;
    daten.objekte = neu ? [...alt, n] : alt.map(x => x.id === n.id ? n : x);
    delete daten.entwuerfe[schluessel];
    if (!speichern()) { daten.objekte = alt; return; }
    vorlage = null; melden('Gespeichert'); location.replace('#/objekt/' + n.id);
  };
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
async function bildVorbereiten(datei, breite) {
  const url = URL.createObjectURL(datei);
  try {
    const bild = new Image(); bild.src = url; await bild.decode();
    const b = bild.naturalWidth, h = bild.naturalHeight;
    // Kleine Schrift vergrößern, riesige Bilder begrenzen (Grenze für Zeichenflächen auf dem iPhone)
    const f = Math.min(breite ? breite / b : b < 1000 ? 2 : b > 1800 ? 1800 / b : 1, Math.sqrt(12e6 / (b * h)));
    const c = document.createElement('canvas'); c.width = Math.round(b * f); c.height = Math.round(h * f);
    const x = c.getContext('2d', { willReadFrequently: true });
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bild, 0, 0, c.width, c.height);
    const d = x.getImageData(0, 0, c.width, c.height), p = d.data; let summe = 0;
    for (let i = 0; i < p.length; i += 4) { p[i] = p[i + 1] = p[i + 2] = p[i] * .3 + p[i + 1] * .59 + p[i + 2] * .11; summe += p[i]; }
    // Dunkle Screenshots umkehren: dunkle Schrift auf hell liest sich besser
    if (summe / (p.length / 4) < 115) for (let i = 0; i < p.length; i += 4) p[i] = p[i + 1] = p[i + 2] = 255 - p[i];
    x.putImageData(d, 0, 0);
    return c;
  } finally { URL.revokeObjectURL(url); }
}
async function bilderLesen(dateien, stand) {
  await leserLaden();
  const pfad = d => new URL('ocr/' + d, document.baseURI).href;
  let nr = 0;
  const leser = await Tesseract.createWorker('deu', 1, {
    workerPath: pfad('worker.min.js'), corePath: pfad('tesseract-core-simd-lstm.wasm.js'), langPath: pfad('').replace(/\/$/, ''), workerBlobURL: false, cacheMethod: 'none',
    logger: m => { if (m.status === 'recognizing text') stand(nr, m.progress); },
  });
  const aus = [];
  try {
    await leser.setParameters({ tessedit_pageseg_mode: '11', preserve_interword_spaces: '1' });
    for (nr = 0; nr < dateien.length; nr++) {
      stand(nr, 0);
      try {
        const lies = async breite => {
          const { data } = await leser.recognize(await bildVorbereiten(dateien[nr], breite), {}, { blocks: true, text: false });
          return Auslesen.auslesen(
            (data.blocks || []).flatMap(b => b.paragraphs).flatMap(p => p.lines).map(l => ({ worte: l.words.filter(w => w.confidence > 20).map(w => ({ t: w.text, ...w.bbox })) })));
        };
        let fund = await lies();
        // Preis nicht gefunden, vielleicht zu klein geschrieben: noch einmal größer lesen
        if (!fund.kaufpreis) fund = { ...await lies(2400), ...fund };
        aus.push(fund);
      } catch { aus.push(null); }
    }
  } finally { leser.terminate(); }
  return aus;
}

/* ---------- Verlauf der Rechnungen ---------- */
const zahlenAus = v => { const e = {}; for (const k of ['kaufpreis', 'miete', 'kosten', 'eigenkapital']) e[k] = R.zahl(v[k]); for (const k of ['zins', 'tilgung', 'steuer', 'notar', 'makler']) e[k] = R.zahl(v[k], true); return e; };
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
async function miniatur(datei) {
  const url = URL.createObjectURL(datei);
  try {
    const b = new Image(); b.src = url; await b.decode();
    const c = document.createElement('canvas'); c.width = 216; c.height = 312;
    const f = Math.max(216 / b.naturalWidth, 312 / b.naturalHeight), x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, 216, 312); x.drawImage(b, (216 - b.naturalWidth * f) / 2, 0, b.naturalWidth * f, b.naturalHeight * f);
    return c.toDataURL('image/jpeg', .6);
  } catch { return null; } finally { URL.revokeObjectURL(url); }
}
function rechner() {
  const r = { notar: '2', makler: '3,57', tilgung: '2', bindung: 'O', ...daten.rechner };
  // Der Zins folgt dem Durchschnitt, bis er selbst einen eintippt
  let auto = r.zinsAuto ?? !r.zins;
  const f = (k, l, e, h) => feld(k, l, e, r[k] ?? '', h);
  seite.className = 'mit-ergebnis';
  seite.innerHTML = `<div class="titel"><h1>Lohnt sich der Kauf?</h1></div>${reiter('rechner')}
    <form novalidate class="bloecke"><section><h2>Anzeige als Screenshot</h2><p class="hinweis" style="margin:-.5rem 0 1rem">Die App liest Preis, Miete und mehr aus dem Bild und trägt es ein. Du kannst auch mehrere Bilder auswählen.</p>
      <div id="bilder" class="bilder"></div><label class="knopf voll" id="bildknopf" tabindex="0"><span>Screenshots hinzufügen</span><input type="file" id="bild" accept="image/*" multiple hidden></label><div id="gelesen" role="status"></div></section>
    <section>${textfeld('titel', 'Name der Rechnung', r.titel, 'Kann leer bleiben')}${f('kaufpreis', 'Kaufpreis', '€')}${f('miete', 'Kaltmiete im Monat', '€')}${f('kosten', 'Kosten im Monat, die du selbst zahlst', '€', 'Zum Beispiel Verwaltung und Rücklage')}</section>
    <section><h2>Kredit</h2>${f('eigenkapital', 'Eigenkapital', '€', 'Geld, das du selbst mitbringst')}<div class="feld"><label for="bindung">Zins fest für</label><div class="eingabe"><select id="bindung" name="bindung">${Object.entries(BINDUNG).map(([k, t]) => `<option value="${k}"${k === r.bindung ? ' selected' : ''}>${t}</option>`).join('')}</select></div></div>
    <div class="paar">${f('zins', 'Zinssatz', '%')}${f('tilgung', 'Tilgung am Anfang', '%')}</div><div id="zinsinfo" class="zinsinfo"></div></section>
    <section><h2>Kaufnebenkosten</h2><div class="feld"><label for="land">Bundesland</label><div class="eingabe"><select id="land" name="land"><option value="">Bitte wählen</option>${Object.keys(R.STEUER).map(l => `<option${l === r.land ? ' selected' : ''}>${l}</option>`).join('')}</select></div></div>
    <div class="paar">${f('steuer', 'Grunderwerbsteuer', '%')}${f('notar', 'Notar, Grundbuch', '%')}${f('makler', 'Makler', '%', '0, wenn ohne Makler')}</div></section></form>
    <section id="ergebnis"></section><div class="unten" id="kurz"></div>`;
  const form = seite.querySelector('form');
  const rechne = () => {
    const e = {}; let falsch = false;
    form.querySelectorAll('[data-zahl]').forEach(i => { const n = R.zahl(i.value, i.dataset.zahl === '%'); e[i.name] = n; if (n != null && !(n >= 0)) falsch = true; });
    const fehlen = wasFehlt(e), offen = Object.fromEntries(FEHLT.map(([k]) => [k === 'steuer' ? 'land' : k, 'fehlt noch']));
    if (e.steuer != null) delete offen.land;
    fehltNoch(form, offen);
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
      <h2>Kennzahlen</h2>${werte([['Kreditrate im Monat', euro(k.rate)], ['Trägt sich ab einer Miete von', euro(Math.ceil(k.noetig - 1e-6))], ['Mietrendite brutto', prozent(k.brutto)], ['Mietrendite netto', prozent(k.netto)], ['Kaufpreis in Jahresmieten', k.faktor == null ? '–' : zahlText(k.faktor, 1)], ['Kredit abbezahlt in', dauer(k.restMonate)]])}
      <p class="hinweis">Netto heißt: nach deinen Kosten und mit Kaufnebenkosten. Gerechnet vor Steuern, bei gleichem Zins bis zum Ende und ohne Leerstand oder Reparaturen.</p>
      <div class="knoepfe"><button class="knopf" id="sichernR"${daten.rechner.gesichert ? ' disabled' : ''}>${daten.rechner.gesichert ? 'Im Verlauf gespeichert' : 'Im Verlauf speichern'}</button><button class="knopf still" id="leeren">Neue Rechnung</button><button class="knopf still" id="uebernehmen">Gekauft: in den Überblick</button></div>`;
    document.getElementById('sichernR').onclick = () => { merken(false); if (inVerlauf()) { melden('Im Verlauf gespeichert'); seite.querySelector('.reiter').outerHTML = reiter('rechner'); rechne(); } };
    document.getElementById('uebernehmen').onclick = () => {
      const c = n => Math.round(n * 100) / 100;
      vorlage = { name: daten.rechner.titel || '', adresse: [daten.rechner.plz, daten.rechner.ort].filter(Boolean).join(' '), kaufpreis: e.kaufpreis, miete: e.miete, kosten: e.kosten, rate: c(k.rate), zins: e.zins, restschuld: c(k.kredit), stand: heute() };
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
    const { id, ort, plz, gesichert, bilder, wunsch } = daten.rechner;
    daten.rechner = Object.fromEntries([...form.elements].filter(i => i.name).map(i => [i.name, i.value]));
    Object.assign(daten.rechner, { id, ort, plz, bilder, wunsch, gesichert: geaendert ? false : gesichert, zinsAuto: auto });
    if (!ladefehler) speichern(); rechne();
  };
  // Eigenkapital, Tilgung und Zinsbindung sind bei jeder Immobilie gleich und bleiben stehen
  const neueRechnung = () => {
    const { eigenkapital, tilgung, bindung, notar, wunsch } = daten.rechner;
    daten.rechner = Object.fromEntries(Object.entries({ eigenkapital, tilgung, bindung, notar, wunsch }).filter(x => x[1] != null));
    speichern(); rechner();
  };
  form.oninput = e => {
    if (e.target.id === 'bild') return;
    e.target.closest('.eingabe')?.classList.remove('erkannt');
    if (e.target.id === 'land' && R.STEUER[e.target.value] != null) form.elements.steuer.value = fuerFeld(R.STEUER[e.target.value], '%');
    if (e.target.id === 'zins') { auto = false; zinsStand(); }
    if (e.target.id === 'bindung') zinsStand();
    merken();
  };
  form.onsubmit = e => { e.preventDefault(); document.activeElement.blur(); };
  const bilderZeigen = () => { const vorschau = (Array.isArray(daten.rechner.bilder) ? daten.rechner.bilder : []).filter(u => /^data:image\//.test(u)); document.getElementById('bilder').innerHTML = vorschau.map(u => `<img src="${esc(u)}" alt="Hinzugefügter Screenshot">`).join(''); form.querySelector('#bildknopf span').textContent = vorschau.length ? 'Weitere Screenshots hinzufügen' : 'Screenshots hinzufügen'; };
  bilderZeigen(); leserLaden().catch(() => {});
  document.getElementById('bild').onchange = async ev => {
    const dateien = [...ev.target.files].slice(0, 10), knopf = document.getElementById('bildknopf'), info = document.getElementById('gelesen'); ev.target.value = '';
    if (!dateien.length || knopf.classList.contains('aus')) return;
    knopf.classList.add('aus'); knopf.querySelector('input').disabled = true;
    info.innerHTML = '<p>Bilder werden gelesen …</p><progress max="1"></progress>';
    let funde;
    try {
      funde = await bilderLesen(dateien, (nr, p) => { info.querySelector('p').textContent = dateien.length > 1 ? `Bild ${nr + 1} von ${dateien.length} wird gelesen …` : 'Bild wird gelesen …'; info.querySelector('progress').value = (nr + p) / dateien.length; });
    } catch { funde = null; }
    const minis = funde ? (await Promise.all(dateien.map(miniatur))).filter(Boolean) : [];
    if (!form.isConnected) return;
    knopf.classList.remove('aus'); knopf.querySelector('input').disabled = false;
    if (!funde) { info.innerHTML = '<p class="minus">Das hat nicht geklappt. Beim allerersten Mal braucht die App dafür Internet.</p>'; return; }
    // Mehrere Bilder ergänzen sich, das erste mit einem Wert gilt
    const preis = funde.find(x => x?.kaufpreis)?.kaufpreis, andere = funde.filter(x => x?.kaufpreis && x.kaufpreis !== preis).length;
    const fund = Object.assign({}, ...funde.filter(x => x && (!x.kaufpreis || x.kaufpreis === preis)).reverse());
    const el = form.elements, alt = R.zahl(el.kaufpreis.value);
    if (fund.kaufpreis && alt && alt !== fund.kaufpreis && await fragen(`Im Bild steht ein anderer Kaufpreis: ${euro(fund.kaufpreis)}. Ist das eine neue Immobilie?`, 'Ja, neue Rechnung', 'Nein, gleiche')) {
      if (!daten.rechner.gesichert) inVerlauf();
      daten.rechner.bilder = [];
      for (const k of ['titel', 'kaufpreis', 'miete', 'kosten', 'steuer', 'land']) el.namedItem(k).value = '';
      el.makler.value = '3,57'; daten.rechner.id = daten.rechner.ort = daten.rechner.plz = undefined;
      form.querySelectorAll('.erkannt').forEach(x => x.classList.remove('erkannt'));
    }
    daten.rechner.bilder = [...(daten.rechner.bilder || []), ...minis].slice(-6); bilderZeigen();
    const drin = [], setz = (k, wert, name, zeig) => { const i = el.namedItem(k); if (i.value && i.value !== wert && !(k === 'makler' && i.value === '3,57')) return; i.value = wert; i.closest('.eingabe').classList.add('erkannt'); if (i.dataset.zahl) fehler(i, ''); drin.push(`${name} ${zeig}`); };
    if (fund.kaufpreis) setz('kaufpreis', fuerFeld(fund.kaufpreis), 'Kaufpreis', euro(fund.kaufpreis));
    if (fund.miete) setz('miete', fuerFeld(fund.miete), 'Kaltmiete', euro(fund.miete) + (fund.jahresmiete ? ` (${euro(fund.jahresmiete)} im Jahr geteilt durch 12)` : ''));
    if (fund.kosten) setz('kosten', fuerFeld(fund.kosten), 'Kosten', euro(fund.kosten));
    if (fund.makler != null) setz('makler', fuerFeld(fund.makler, '%'), 'Makler', fuerFeld(fund.makler, '%') + '\u00a0%');
    if (fund.land && (!el.land.value || el.land.value === fund.land)) { setz('land', fund.land, 'Bundesland', fund.land); el.steuer.value = fuerFeld(R.STEUER[fund.land], '%'); }
    if (fund.ort && !daten.rechner.ort) { daten.rechner.ort = fund.ort; daten.rechner.plz = fund.plz; }
    const offen = [['kaufpreis', 'Kaufpreis'], ['miete', 'Kaltmiete'], ['land', 'Bundesland']].filter(([k]) => !el.namedItem(k).value).map(x => x[1]);
    const kaputt = funde.filter(x => !x).length;
    info.innerHTML = `${drin.length ? `<p><b>Eingetragen, bitte kurz prüfen:</b></p><ul>${drin.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : '<p><b>Keine neuen Zahlen gefunden.</b> Am besten klappt ein Screenshot, auf dem Preis und Miete groß zu lesen sind.</p>'}
      ${fund.hausgeld ? `<p>Hausgeld laut Anzeige: ${euro(fund.hausgeld)}. Trag bei den Kosten nur den Teil ein, den der Mieter nicht zahlt.</p>` : ''}${offen.length ? `<p>Steht nicht im Bild: ${offen.join(', ')}</p>` : ''}${andere ? `<p class="minus">Die Bilder zeigen verschiedene Kaufpreise. Eingetragen ist nur die Immobilie für ${euro(preis)}. Füg die andere danach einzeln hinzu.</p>` : ''}${kaputt ? `<p class="minus">${kaputt === 1 ? 'Ein Bild ließ' : kaputt + ' Bilder ließen'} sich nicht lesen.</p>` : ''}`;
    merken(drin.length > 0);
  };
  zinsNeu = () => { if (form.isConnected) { zinsStand(); rechne(); } };
  zinsNeu(); zinsenHolen();
}

/* ---------- Seiten ---------- */
function zeigen() {
  const [, art = '', id = ''] = location.hash.split('/');
  const o = daten.objekte.find(x => x.id === decodeURIComponent(id));
  seite.className = ''; if (blatt.open) blatt.close();
  if (ladefehler) ueberblick();
  else if (art === 'rechner') rechner();
  else if (art === 'verlauf') verlauf();
  else if (art === 'neu') { formular(vorlage || {}, true); vorlage = null; }
  else if (art === 'objekt' && o) objektSeite(o);
  else if (art === 'bearbeiten' && o) formular(o, false);
  else ueberblick();
  document.querySelectorAll('#leiste a').forEach(a => { if ((a.dataset.tab === 'rechner') === (art === 'rechner' || art === 'verlauf')) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  scrollTo(0, 0);
}
addEventListener('hashchange', zeigen);
// Über Mitternacht offen gelassen: Restschuld neu rechnen, aber kein Formular stören
addEventListener('online', zinsenHolen);
document.addEventListener('visibilitychange', () => { if (!document.hidden) zinsenHolen(); if (!document.hidden && !seite.querySelector('form')) { const y = scrollY; zeigen(); scrollTo(0, y); } });
zeigen(); zinsenHolen();
if ('serviceWorker' in navigator && !TEST) navigator.serviceWorker.register('sw.js').catch(() => {});
