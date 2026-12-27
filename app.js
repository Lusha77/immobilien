const R = window.Rechnen;
const TEST = new URLSearchParams(location.search).has('test');
const KEY = TEST ? 'immobilien-test' : 'immobilien-v1';
const seite = document.getElementById('seite');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const heute = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const zahlText = (n, st = 0) => n.toLocaleString('de-DE', { minimumFractionDigits: st, maximumFractionDigits: st });
const euro = n => n == null ? 'fehlt' : `${Math.round(n) < 0 ? '−' : ''}${zahlText(Math.abs(Math.round(n)))}\u00a0€`;
const prozent = n => n == null ? '–' : zahlText(n, 1) + ' %';
const datum = s => s.split('-').reverse().join('.');
const dauer = m => m == null ? 'fehlt' : m === Infinity ? 'nie, Rate zu niedrig' : m === 0 ? 'abbezahlt' : m < 12 ? `${m} Monate` : `${zahlText(Math.floor(m / 12))} J. ${m % 12} Mon.`;

/* ---------- Speicher ---------- */
let daten = { objekte: [], rechner: {}, verlauf: [], entwuerfe: {} }, ladefehler = false, vorlage = null;
try {
  const roh = localStorage.getItem(KEY);
  if (roh) daten = pruefen(JSON.parse(roh));
} catch { ladefehler = true; }
function pruefen(d) {
  if (!d || !Array.isArray(d.objekte) || d.objekte.some(o => !o || typeof o.name !== 'string')) throw Error('Format');
  const zahlen = ['kaufpreis', 'wert', 'miete', 'kosten', 'rate', 'zins', 'restschuld', 'wohnungen', 'ferien', 'ferienPreis', 'ferienTage', 'monteur', 'monteurPreis', 'monteurTage', 'eigen'];
  return {
    name: typeof d.name === 'string' ? d.name.slice(0, 40) : '',
    ...Object.fromEntries(['erinnern', 'gesichertAm'].filter(k => /^\d{4}-\d\d-\d\d$/.test(d[k])).map(k => [k, d[k]])),
    ...(typeof d.gesichert === 'string' ? { gesichert: d.gesichert } : {}),
    rechner: d.rechner && typeof d.rechner === 'object' ? d.rechner : {},
    entwuerfe: d.entwuerfe && typeof d.entwuerfe === 'object' && !Array.isArray(d.entwuerfe) ? d.entwuerfe : {},
    verlauf: (Array.isArray(d.verlauf) ? d.verlauf : []).filter(v => v && v.id && v.eingaben && typeof v.eingaben === 'object')
      .map(v => ({ id: String(v.id), datum: /^\d{4}-\d\d-\d\d$/.test(v.datum) ? v.datum : heute(), eingaben: v.eingaben })),
    objekte: d.objekte.map((o, i) => {
      const n = { id: String(o.id || Date.now() + '-' + i), name: o.name, adresse: String(o.adresse || ''), notiz: String(o.notiz || ''), stand: /^\d{4}-\d\d-\d\d$/.test(o.stand) ? o.stand : heute() };
      for (const z of zahlen) n[z] = Number.isFinite(o[z]) ? o[z] : null;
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
const zeilen = liste => liste.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('');
const werte = liste => `<dl class="karte werte">${zeilen(liste)}</dl>`;

const stueck = (n, ein, viele) => `${zahlText(n)} ${n === 1 ? ein : viele}`;
const ARTEN = [['wohnungen', 'Wohnung', 'Wohnungen'], ['ferien', 'Ferienwohnung', 'Ferienwohnungen'], ['monteur', 'Monteurzimmer', 'Monteurzimmer'], ['eigen', 'Wohnung Eigenbedarf', 'Wohnungen Eigenbedarf']];
const einheiten = o => ARTEN.filter(([k]) => o[k] > 0).map(([k, a, b]) => `<span class="art"><i class="f-${k}"></i>${stueck(o[k], a, b)}</span>`).join('');
// Eine Postleitzahl allein ist noch keine Straße mit Hausnummer
const hatStrasse = o => /\d/.test(o.adresse.replace(/\b\d{5}\b/, ''));
const ort = o => !o.adresse ? 'Adresse fehlt noch' : hatStrasse(o) ? esc(o.adresse).replace(/,\s*/, '<br>') : `${esc(o.adresse)}<br>Straße fehlt noch`;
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
  if (!ein && !rate && !kosten) return `<div class="gesamt"><div class="kopfzeile"><span>Einnahmen im Monat</span><b>fehlen noch</b></div><div class="balken leerer"></div></div>`;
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
    seite.innerHTML = `<header class="kopf"><div class="gruss"><h1>Hallo${daten.name ? ' ' + esc(daten.name) : ''}</h1>${LOEWE}</div>${fertig.length ? `<p class="was">${u < -.5 ? 'Fehlt jeden Monat' : 'Bleibt jeden Monat übrig'}</p>
      <div class="gross">${euro(Math.abs(u))}</div><p>aus ${fertig.length < alle.length ? fertig.length + ' von ' : ''}${alle.length} ${alle.length === 1 ? 'Objekt' : 'Objekten'}, vor Steuern</p>${gesamtbalken(summe('miete'), summe('rate'), summe('kosten'), u)}`
      : `${gesamtbalken(0, 0, 0, 0)}<p class="was">${alle.length === 1 ? 'Dein Objekt ist' : `Deine ${alle.length} Objekte sind`} eingetragen.</p><p>Tipp eins an und ergänze Einnahmen und Kredit. Dann siehst du hier, was jeden Monat übrig bleibt.</p>`}
      ${fertig.length && !(sf && vf) ? `<dl>
      ${sf ? '' : `<div><dt>Noch offen</dt><dd>${euro(summe('schuld'))}</dd></div>`}${vf ? '' : `<div><dt>Gehört schon dir</dt><dd>${euro(summe('vermoegen'))}</dd></div>`}</dl>` : ''}
      <div class="strasse" aria-hidden="true">${daten.objekte.slice(0, 6).map(o => haus(o)).join('')}</div></header>
      ${vf && fertig.length ? `<p class="hinweis">Bei ${vf} ${vf === 1 ? 'Objekt fehlt' : 'Objekten fehlen'} Wert oder Restschuld.</p>` : ''}
      ${erinnerung()}<h2>Deine Immobilien</h2>
      <ul class="liste">${alle.map(({ o, w }) => `<li><a href="#/objekt/${encodeURIComponent(o.id)}"><div class="oben">${haus(o)}<div><strong>${esc(o.name)}</strong><span>${ort(o)}</span><div class="arten">${einheiten(o)}</div></div></div>
        ${w.fehlt.length ? `<div class="fuss">Angaben ergänzen<b aria-hidden="true">›</b></div>`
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
const inhalt = () => { let h = 0; for (const c of JSON.stringify([daten.objekte, daten.verlauf])) h = Math.imul(h, 31) + c.charCodeAt(0) | 0; return String(h); };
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
  try { neu = pruefen(JSON.parse(await datei.text())); } catch { melden('Das ist keine gültige Sicherung'); return; }
  if ((daten.objekte.length || ladefehler) && !await fragen(`Die Sicherung enthält ${neu.objekte.length} ${neu.objekte.length === 1 ? 'Objekt' : 'Objekte'}. Sie ersetzt alles, was jetzt in der App steht.`, 'Ersetzen')) return;
  const alt = daten, altFehler = ladefehler;
  daten = neu; ladefehler = false; daten.erinnern = inTagen(7); daten.gesichert = inhalt();
  if (speichern()) melden('Sicherung geladen'); else { daten = alt; ladefehler = altFehler; }
  zeigen();
}

/* ---------- Ein Objekt ---------- */
const kurz = (n, ein, viele, preis, tage, wort, summe) => [`${n == null ? viele : stueck(n, ein, viele)}${summe == null ? '' : `<small>je ${zahlText(preis, preis % 1 ? 2 : 0)}\u00a0€, ${zahlText(tage, tage % 1 ? 1 : 0)} ${wort} belegt</small>`}`, summe == null ? 'fehlt' : 'rund ' + euro(summe)];
function objektSeite(o) {
  const w = R.objekt(o, heute());
  const fehlbetrag = Math.round(w.uebrig) < 0, einnahmen = [
    ...(o.wohnungen > 0 || o.miete != null ? [[o.wohnungen > 0 ? stueck(o.wohnungen, 'Wohnung', 'Wohnungen') : 'Feste Miete', euro(o.miete)]] : []),
    ...(w.ferien !== 0 || o.ferien > 0 ? [kurz(o.ferien, 'Ferienwohnung', 'Ferienwohnungen', o.ferienPreis, o.ferienTage, 'Nächte', w.ferien)] : []),
    ...(w.monteur !== 0 || o.monteur > 0 ? [kurz(o.monteur, 'Monteurzimmer', 'Monteurzimmer', o.monteurPreis, o.monteurTage, 'Tage', w.monteur)] : [])];
  if (o.eigen > 0) einnahmen.push([stueck(o.eigen, 'Wohnung Eigenbedarf', 'Wohnungen Eigenbedarf'), 'ohne Miete']);
  const da = einnahmen.some(x => x[1] !== 'fehlt');
  const kredit = [['Kreditrate im Monat', w.fehlt.includes('Kreditrate') ? 'fehlt' : euro(w.rate)], ['Noch offen (heute, gerechnet)', euro(w.schuld)], ['Zinssatz', o.zins == null ? 'fehlt' : zahlText(o.zins, 2) + ' %'], ['Abbezahlt in', dauer(w.restMonate)], ['Kaufpreis', euro(o.kaufpreis)], ['Heutiger Wert', euro(o.wert)], ['Gehört schon dir', euro(w.vermoegen)]].filter(x => x[1] !== 'fehlt');
  const link = `#/bearbeiten/${encodeURIComponent(o.id)}`;
  seite.innerHTML = `<header class="kopf"><a class="zurueck" href="#/">‹ Überblick</a><div class="oben">${haus(o)}<div><h1>${esc(o.name)}</h1><p>${ort(o)}</p></div></div>
    ${w.fehlt.length ? `<p class="was">Wie viel bleibt übrig?</p><p>Dafür fehlt noch: ${w.fehlt.join(', ')}.</p><div class="knoepfe"><a class="knopf hell" href="${link}">Angaben ergänzen</a></div>`
    : `<p class="was">${fehlbetrag ? 'Fehlt jeden Monat' : 'Bleibt jeden Monat übrig'}</p><div class="gross">${euro(Math.abs(w.uebrig))}</div><p>${fehlbetrag ? 'Das sind' : 'Macht'} ${euro(Math.abs(w.uebrig) * 12)} im Jahr, vor Steuern</p>`}</header>
    ${w.fehlt.length && !da ? '' : `<h2>${w.fehlt.length ? 'Einnahmen im Monat' : 'Abrechnung im Monat'}</h2>
    <div class="karte">${w.fehlt.length ? '' : balken(w)}<dl class="werte">${zeilen(einnahmen)}${w.fehlt.length ? '' : `
      <div class="summe"><dt>Einnahmen</dt><dd>${euro(w.miete)}</dd></div>
      ${teile(w).filter(([k]) => k !== 'uebrig').map(([k, v]) => `<div><dt><i class="${k}"></i>${NAMEN[k]}</dt><dd>${euro(-v)}</dd></div>`).join('')}
      <div class="summe"><dt>${fehlbetrag ? '' : '<i class="uebrig"></i>'}${fehlbetrag ? 'Fehlt' : 'Bleibt übrig'}</dt><dd class="${fehlbetrag ? 'minus' : 'gut'}">${euro(Math.abs(w.uebrig))}</dd></div>`}</dl></div>`}
    ${w.tilgung >= .5 && !w.fehlt.length ? `<p class="hinweis">Die Tilgung ist nicht weg: Um ${euro(w.tilgung)} sinken diesen Monat deine Schulden.</p>` : ''}
    ${kredit.length ? `<h2>Kredit und Wert</h2>${werte(kredit)}` : ''}
    ${w.schuld > 0 ? `<p class="hinweis">Gerechnet ab ${euro(o.restschuld)} am ${datum(o.stand)}, bei gleichem Zins und gleicher Rate. Genau steht es auf dem Kontoauszug der Bank.</p>` : ''}
    ${o.notiz ? `<h2>Notiz</h2><div class="karte" style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(o.notiz)}</div>` : ''}
    <div class="knoepfe"><a class="knopf" href="${link}">Bearbeiten</a>${hatStrasse(o) ? `<a class="knopf still" href="https://maps.apple.com/?q=${encodeURIComponent(o.adresse)}" target="_blank" rel="noopener noreferrer">Auf der Karte zeigen</a>` : ''}</div>`;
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
    <details${o.ferien > 0 ? ' open' : ''}><summary>Ferienwohnungen</summary>${f('ferien', 'Anzahl', 'Stück', 'Ist eine fest vermietet? Dann zähl sie oben bei den Wohnungen mit.')}<div class="paar">${f('ferienPreis', 'Preis pro Nacht', '€', 'Für eine Ferienwohnung')}${f('ferienTage', 'Belegt im Monat', 'Nächte', 'Im Schnitt, pro Ferienwohnung')}</div></details>
    <details${o.monteur > 0 ? ' open' : ''}><summary>Monteurzimmer</summary>${f('monteur', 'Anzahl', 'Stück', 'Zimmer oder Betten, je nachdem, was du einzeln abrechnest')}<div class="paar">${f('monteurPreis', 'Preis pro Tag', '€', 'Für ein Zimmer oder Bett')}${f('monteurTage', 'Belegt im Monat', 'Tage', 'Im Schnitt, pro Zimmer oder Bett')}</div></details>
    <section><h2>Ausgaben im Monat</h2>${f('kosten', 'Kosten, die du selbst zahlst', '€', 'Zum Beispiel Verwaltung und Rücklage')}${f('rate', 'Kreditrate an die Bank', '€', 'Zinsen und Tilgung zusammen')}</section>
    <section><h2>Kredit</h2><div class="paar">${f('restschuld', 'Restschuld', '€', '0, wenn abbezahlt')}<div class="feld"><label for="stand">Restschuld am</label><div class="eingabe"><input type="date" id="stand" name="stand" value="${esc(o.stand || heute())}" max="${heute()}"></div></div></div>
    ${f('zins', 'Zinssatz im Jahr', '%', 'Damit rechnet die App die Restschuld jeden Monat weiter.')}</section>
    <section><h2>Wert</h2><div class="paar">${f('kaufpreis', 'Kaufpreis', '€')}${f('wert', 'Heutiger Wert', '€', 'Leer lassen, wenn du ihn nicht kennst')}</div></section>
    <section><div class="feld"><label for="notiz">Notiz</label><div class="eingabe"><textarea id="notiz" name="notiz" rows="3" maxlength="2000">${esc(o.notiz)}</textarea></div></div></section>
    <div class="knoepfe"><button class="knopf">Speichern</button>${neu ? '' : '<button type="button" class="knopf weg">Löschen</button>'}</div></form>`;
  const form = seite.querySelector('form');
  // Angefangenes bleibt erhalten, auch wenn die App geschlossen wird
  const merken = () => { daten.entwuerfe[schluessel] = Object.fromEntries([...form.elements].filter(i => i.name).map(i => [i.name, i.value])); speichern(); };
  if (entwurf) {
    for (const [k, v] of Object.entries(entwurf)) { const i = form.elements.namedItem(k); if (i) i.value = v; }
    form.querySelectorAll('details').forEach(d => { if ([...d.querySelectorAll('input')].some(i => i.value)) d.open = true; });
    form.insertAdjacentHTML('beforebegin', '<div class="entwurf"><p>Deine angefangenen Eingaben sind noch da. Zum Übernehmen unten auf „Speichern“ tippen.</p><button type="button" class="knopf still">Verwerfen</button></div>');
    seite.querySelector('.entwurf button').onclick = () => { delete daten.entwuerfe[schluessel]; speichern(); formular(neu ? {} : o, neu); };
  } else if (neu && Object.keys(o).length) merken();
  form.addEventListener('input', merken);
  form.onsubmit = e => {
    e.preventDefault();
    const n = { id: o.id || Date.now().toString(36) + Math.random().toString(36).slice(2, 6) };
    let erstes = null;
    form.querySelectorAll('[data-zahl]').forEach(i => { n[i.name] = lesen(i); if (i.name.endsWith('Tage') && n[i.name] > 31) { fehler(i, 'Höchstens 31'); n[i.name] = NaN; } if (Number.isNaN(n[i.name])) erstes ??= i; });
    const el = form.elements, name = el.namedItem('name');
    n.name = name.value.trim(); n.adresse = el.adresse.value.trim(); n.notiz = el.notiz.value.trim();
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
        <div class="summe"><dt>${minus ? 'Fehlt im Monat' : 'Bleibt im Monat'}</dt><dd class="${minus ? 'minus' : 'gut'}">${euro(Math.abs(k.uebrig))}</dd></div></dl>` : ''}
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
    <section id="ergebnis"></section><div class="unten" role="status" id="kurz"></div>`;
  const form = seite.querySelector('form');
  const rechne = () => {
    const e = {}; let falsch = false;
    form.querySelectorAll('[data-zahl]').forEach(i => { const n = R.zahl(i.value, i.dataset.zahl === '%'); e[i.name] = n; if (n != null && !(n >= 0)) falsch = true; });
    const fehlen = wasFehlt(e);
    const kurz = document.getElementById('kurz'), erg = document.getElementById('ergebnis');
    if (falsch || fehlen.length) {
      kurz.innerHTML = `<span>${falsch ? 'Eine Eingabe ist keine Zahl' : 'Fehlt noch: ' + fehlen.join(', ')}</span>`; erg.innerHTML = ''; return;
    }
    const k = R.kauf(e);
    kurz.innerHTML = `<span>${k.uebrig < -.5 ? 'Fehlt im Monat' : 'Bleibt im Monat'}</span><b>${euro(Math.abs(k.uebrig))}</b>`;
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
    const { id, ort, plz, gesichert, bilder } = daten.rechner;
    daten.rechner = Object.fromEntries([...form.elements].filter(i => i.name).map(i => [i.name, i.value]));
    Object.assign(daten.rechner, { id, ort, plz, bilder, gesichert: geaendert ? false : gesichert, zinsAuto: auto });
    if (!ladefehler) speichern(); rechne();
  };
  // Eigenkapital, Tilgung und Zinsbindung sind bei jeder Immobilie gleich und bleiben stehen
  const neueRechnung = () => {
    const { eigenkapital, tilgung, bindung, notar } = daten.rechner;
    daten.rechner = Object.fromEntries(Object.entries({ eigenkapital, tilgung, bindung, notar }).filter(x => x[1] != null));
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
  seite.className = '';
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
