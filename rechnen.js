// Alle Formeln der App. Keine Oberfläche, damit sie sich einzeln testen lassen (test.js).
(function (root) {
  // "250.000" -> 250000, "3,5" und "3.5" -> 3.5. Leer -> null, unlesbar -> NaN.
  function zahl(text, prozent) {
    let t = String(text ?? '').replace(/[\s€%]/g, '');
    if (!t) return null;
    if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
    else if (!prozent && /^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
    return /^-?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : NaN;
  }

  // Volle Monate zwischen zwei Tagen (JJJJ-MM-TT)
  function monate(von, bis) {
    const [a, b, c] = von.split('-').map(Number), [x, y, z] = bis.split('-').map(Number);
    return Math.max(0, (x - a) * 12 + (y - b) - (z < c ? 1 : 0));
  }

  // Restschuld nach n Monatsraten
  function restNach(schuld, zins, rate, n) {
    const i = zins / 1200;
    for (let k = 0; k < n && schuld > 0; k++) schuld = Math.max(0, schuld * (1 + i) - rate);
    return schuld;
  }

  // Monate bis zur letzten Rate; Infinity, wenn die Rate nur die Zinsen deckt
  function laufzeit(schuld, zins, rate) {
    if (schuld <= 0) return 0;
    const i = zins / 1200;
    if (rate <= schuld * i || rate <= 0) return Infinity;
    return i === 0 ? Math.ceil(schuld / rate) : Math.ceil(-Math.log(1 - schuld * i / rate) / Math.log(1 + i));
  }

  // Preis einer Ferienwohnung oder eines Monteurbetts: eigener Preis (ferienPreise = { '2': 95 }), sonst der für alle
  function preis(o, art, nr) {
    const eigen = o[art + 'Preise']?.[nr], alle = o[art + 'Preis'];
    return (o[art] === 1 ? alle ?? eigen : eigen ?? alle) ?? null;
  }

  const nurMiete = o => o.monteur > 0 && o.miete != null && o.monteurPreis == null && o.monteurTage == null && !Object.keys(o.monteurPreise || {}).length;

  // Monteurhaus: was als Ferienwohnung oder Wohnung eingetragen war, wird zu Betten. Es wird nur umbenannt, kein Wert fällt weg.
  // Geht mit gespeicherten Objekten und mit angefangenen Eingaben (dort heißen die eigenen Preise ferienPreis_1 usw.).
  function alsBetten(o, id = o.id) {
    if (!/monteur/i.test(`${id} ${o.name}`)) return o;
    const voll = v => v != null && v !== '' && v !== 0 && v !== '0', hat = art => Object.keys(o).some(k => (k.startsWith(art) || k === (art === 'ferien' ? 'kalender' : 'monteurKalender')) && voll(o[k]));
    if (hat('monteur')) return o;
    const n = { ...o }, leer = typeof o.wohnungen === 'string' ? '' : null;
    const um = (von, nach) => { n[nach] = o[von]; if (/Preise$|alender$|_/.test(von)) delete n[von]; else n[von] = leer; };
    if (hat('ferien')) { for (const k of Object.keys(o)) if (k.startsWith('ferien')) um(k, k.replace('ferien', 'monteur')); if (o.kalender) um('kalender', 'monteurKalender'); return n; }
    if (voll(o.wohnungen)) { um('wohnungen', 'monteur'); return n; }
    return o;
  }

  // Feste Miete: Hat jede Wohnung ihre eigene, zählt die Summe, sonst die Miete für alle zusammen
  function festeMiete(o) {
    const n = Math.floor(o.wohnungen || 0), p = o.wohnungenPreise || {};
    if (n < 2) return o.miete ?? null;
    let summe = 0;
    for (let i = 1; i <= n; i++) { if (p[i] == null) return o.miete ?? null; summe += p[i]; }
    return summe;
  }

  // Vermietung pro Nacht oder Tag: Summe der Preise × belegte Tage. 0 = gibt es nicht, null = Angaben fehlen
  function kurzzeit(o, art) {
    const n = o[art], tage = o[art + 'Tage'], alle = o[art + 'Preis'];
    if (n === 0 || n == null && alle == null && tage == null) return 0;
    // Betten mit einer festen Miete im Monat brauchen keinen Preis pro Tag
    if (art === 'monteur' && nurMiete(o)) return 0;
    if (n == null || tage == null) return null;
    if (n === 1) return preis(o, art, 1) == null ? null : preis(o, art, 1) * tage;
    const eigene = Object.entries(o[art + 'Preise'] || {}).filter(([nr]) => +nr <= n), rest = n - eigene.length;
    if (rest > 0 && alle == null) return null;
    return (eigene.reduce((s, x) => s + x[1], 0) + rest * (alle || 0)) * tage;
  }

  // Belegte Nächte laut Kalender in einem Monat ('2026-12'). null = Kalender wird nicht benutzt.
  // kalender (Ferienwohnungen) und monteurKalender (Betten) = { '1': { '2026-12-24': 95 } }: Nummer → Tag → Preis
  function belegt(o, monat, nur, art = 'ferien') {
    const eintraege = o[art === 'ferien' ? 'kalender' : 'monteurKalender'];
    if (!(o[art] > 0) || !eintraege) return null;
    let naechte = 0, summe = 0, benutzt = false;
    for (const [nr, tage] of Object.entries(eintraege)) {
      if (+nr > o[art]) continue;
      for (const [tag, preis] of Object.entries(tage)) {
        benutzt = true;
        if (tag.startsWith(monat) && (!nur || +nr === nur)) { naechte++; summe += preis; }
      }
    }
    return benutzt ? { naechte, summe } : null;
  }

  // Ein Objekt, Stand heute. In `fehlt` steht, was für ein ehrliches Ergebnis noch nötig ist.
  function objekt(o, heute) {
    const kalender = belegt(o, heute.slice(0, 7)), ferien = kalender ? kalender.summe : kurzzeit(o, 'ferien'), kalenderM = belegt(o, heute.slice(0, 7), 0, 'monteur'), monteur = kalenderM ? kalenderM.summe : kurzzeit(o, 'monteur');
    const fest = festeMiete(o), park = o.parkBelegt > 0 ? o.parkPreis == null ? null : o.parkBelegt * o.parkPreis : 0;
    const miete = (fest || 0) + (ferien || 0) + (monteur || 0) + (park || 0), kosten = o.kosten || 0, fehlt = [];
    if (fest == null && (o.wohnungen > 0 || ferien === 0 && monteur === 0 && park === 0 && !(o.eigen > 0))) fehlt.push(o.wohnungen > 0 ? 'Miete' : 'Einnahmen');
    if (ferien == null) fehlt.push('Ferienwohnungen');
    if (monteur == null) fehlt.push('Monteurbetten');
    if (park == null) fehlt.push('Preis der Parkplätze');
    let rate = o.rate || 0, schuld = o.restschuld;
    if (schuld == null) schuld = null;
    const einnahmenFehlen = fehlt.length > 0;
    if (o.rate == null && schuld !== 0) fehlt.push('Kreditrate');
    const zinsBekannt = o.zins != null;
    if (schuld > 0 && rate > 0 && zinsBekannt && o.stand) schuld = restNach(schuld, o.zins, rate, monate(o.stand, heute));
    if (schuld === 0) rate = 0;
    const zinsen = rate === 0 ? 0 : schuld != null && zinsBekannt ? Math.min(rate, schuld * o.zins / 1200) : o.tilgung != null ? Math.max(0, rate - o.tilgung) : null;
    const wert = o.wert ?? o.kaufpreis ?? null;
    return {
      miete, ferien, monteur, park, kalender, kalenderM, ausKalender: !!(kalender || kalenderM), einnahmenFehlen, fehlt, kosten, rate, schuld, wert, zinsen,
      tilgung: zinsen == null ? null : rate - zinsen,
      uebrig: miete - kosten - rate,
      vermoegen: wert == null || schuld == null ? null : wert - schuld,
      restMonate: schuld == null || !zinsBekannt && schuld > 0 ? null : laufzeit(schuld, o.zins || 0, rate),
    };
  }

  function kauf(e) {
    const p = e.kaufpreis;
    const steuer = p * e.steuer / 100, notar = p * (e.notar || 0) / 100, makler = p * (e.makler || 0) / 100;
    const gesamt = p + steuer + notar + makler;
    const kredit = Math.max(0, gesamt - (e.eigenkapital || 0));
    const rate = kredit * (e.zins + e.tilgung) / 1200;
    const zinsen = kredit * e.zins / 1200, kosten = e.kosten || 0;
    return {
      steuer, notar, makler, gesamt, kredit, rate, zinsen, kosten,
      tilgung: rate - zinsen, miete: e.miete,
      uebrig: e.miete - kosten - rate,
      noetig: rate + kosten,
      brutto: p > 0 ? e.miete * 12 / p * 100 : null,
      netto: gesamt > 0 ? (e.miete - kosten) * 12 / gesamt * 100 : null,
      faktor: e.miete > 0 ? p / (e.miete * 12) : null,
      restMonate: laufzeit(kredit, e.zins, rate),
    };
  }

  // Höchster Kaufpreis, bei dem im Monat `wunsch` übrig bleibt. null = geht zu keinem Preis, Infinity = keine Grenze
  function preisFuer(e, wunsch) {
    const frei = e.miete - (e.kosten || 0) - wunsch, satz = (e.zins + e.tilgung) / 1200;
    if (frei < -1e-9) return null;
    if (satz === 0) return Infinity;
    return (Math.max(0, frei) / satz + (e.eigenkapital || 0)) / (1 + (e.steuer + (e.notar || 0) + (e.makler || 0)) / 100);
  }
  // Faustregel von ihm: Jahresmiete geteilt durch die Rendite, die er haben will
  const RENDITE = 6.5;
  const wertNachRendite = miete => miete * 12 / RENDITE * 100;

  // Grunderwerbsteuer in %, Stand 12/2026
  const STEUER = {
    'Baden-Württemberg': 5, 'Bayern': 3.5, 'Berlin': 6, 'Brandenburg': 6.5, 'Bremen': 5.5, 'Hamburg': 5.5,
    'Hessen': 6, 'Mecklenburg-Vorpommern': 6, 'Niedersachsen': 5, 'Nordrhein-Westfalen': 6.5,
    'Rheinland-Pfalz': 5, 'Saarland': 6.5, 'Sachsen': 5.5, 'Sachsen-Anhalt': 5, 'Schleswig-Holstein': 6.5, 'Thüringen': 5,
  };

  // EZB-Antwort (CSV) -> { Reihe: { wert, zeit } }, jeweils der neueste Wert. Unsinnige Werte fallen weg.
  function ezb(csv) {
    const [kopf, ...zeilen] = csv.trim().split(/\r?\n/).map(z => z.split(','));
    const k = kopf.indexOf('KEY'), t = kopf.indexOf('TIME_PERIOD'), w = kopf.indexOf('OBS_VALUE'), aus = {};
    if (k < 0 || t < 0 || w < 0) throw Error('Unerwartete Antwort');
    for (const z of zeilen) {
      const wert = z[w] ? Number(z[w]) : NaN, zeit = z[t];
      if (!(wert > -5 && wert < 25) || !/^\d{4}-\d\d(-\d\d)?$/.test(zeit)) continue;
      if (!aus[z[k]] || aus[z[k]].zeit < zeit) aus[z[k]] = { wert, zeit };
    }
    return aus;
  }

  const api = { ezb, zahl, monate, restNach, laufzeit, preis, belegt, objekt, kauf, preisFuer, wertNachRendite, RENDITE, STEUER, alsBetten, nurMiete, festeMiete};
  if (typeof module !== 'undefined') module.exports = api; else root.Rechnen = api;
})(this);
