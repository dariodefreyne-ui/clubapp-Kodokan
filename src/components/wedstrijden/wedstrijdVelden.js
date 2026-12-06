// src/components/wedstrijden/wedstrijdVelden.js
// Gedeelde helpers voor tornooi-info: Excel-template, import, export,
// Info-tab en aanmaakformulier. Eén bron van waarheid voor de kolomlijst.
//
// Datamodel weeguren (achterwaarts compatibel):
//   event.weeguren[cat]     = "hh:mm"  (begin — bestond al)
//   event.weegurenTot[cat]  = "hh:mm"  (einde — nieuw, optioneel)

const pad = n => String(n).padStart(2, '0');

// ── Excel-cel → tekst ────────────────────────────────────────────────────────
// exceljs levert soms objecten (rich text, hyperlink, formule) i.p.v. strings.
export function celTekst(val) {
  if (val == null) return '';
  if (val instanceof Date) return isNaN(val) ? '' : val.toISOString().slice(0, 10);
  if (typeof val === 'object') {
    if (Array.isArray(val.richText)) return val.richText.map(r => r.text).join('').trim();
    if (val.text != null) return celTekst(val.text);
    if (val.result != null) return celTekst(val.result);
    return '';
  }
  return String(val).trim();
}

// Voor linkkolommen: de echte hyperlink heeft voorrang op de zichtbare tekst.
export function celLink(val) {
  if (val && typeof val === 'object' && val.hyperlink) return String(val.hyperlink).trim();
  return celTekst(val);
}

// ── Normalisatie ─────────────────────────────────────────────────────────────
/** Date | "21/03/2026" | "2026-03-21" → "2026-03-21" (of '' bij ongeldig). */
export function normDatum(raw) {
  let iso = '';
  if (raw instanceof Date) {
    iso = isNaN(raw) ? '' : raw.toISOString().slice(0, 10);
  } else {
    const s = celTekst(raw);
    let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) iso = `${m[1]}-${m[2]}-${m[3]}`;
    else {
      m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
      if (m) iso = `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
    }
  }
  if (!iso) return '';
  const d = new Date(`${iso}T12:00:00Z`);
  return !isNaN(d) && d.toISOString().slice(0, 10) === iso ? iso : '';
}

/** Date | getal (Excel-fractie) | "8:30" | "8u30" | "08.30" → "08:30" (of ''). */
export function normTijd(raw) {
  if (raw == null || raw === '') return '';
  let u, m;
  if (raw instanceof Date) {
    if (isNaN(raw)) return '';
    u = raw.getUTCHours(); m = raw.getUTCMinutes();
  } else if (typeof raw === 'number') {
    if (raw < 0 || raw >= 1) return '';
    const tot = Math.round(raw * 1440);
    u = Math.floor(tot / 60) % 24; m = tot % 60;
  } else {
    const mt = String(raw).trim().match(/^(\d{1,2})\s*[:.hHuU]\s*(\d{2})(?::\d{2})?$/);
    if (!mt) return '';
    u = Number(mt[1]); m = Number(mt[2]);
  }
  if (u > 23 || m > 59) return '';
  return `${pad(u)}:${pad(m)}`;
}

/** Enkel http(s)-links met een echt domein; anders ''. Voorkomt javascript:-links. */
export function veiligeUrl(raw) {
  const s = String(raw ?? '').trim();
  if (!s || s.length > 500) return '';
  const metSchema = /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`;
  try {
    const u = new URL(metSchema);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
    if (!u.hostname.includes('.')) return '';
    return u.href;
  } catch { return ''; }
}

export function urlLabel(url) {
  return String(url || '').replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
}

// ── Weeguren ─────────────────────────────────────────────────────────────────
export const weegHeader = (cat, kant) => `Weeg ${cat} ${kant}`; // kant: 'van' | 'tot'

/** "Weeg U11 van" → { cat:'U11', kant:'van' } (enkel bekende categorieën). */
export function parseWeegHeader(h, cats = []) {
  const m = String(h || '').trim().match(/^weeg\s+(.+?)\s+(van|tot)$/i);
  if (!m) return null;
  const cat = cats.find(c => String(c).toLowerCase() === m[1].toLowerCase());
  return cat ? { cat, kant: m[2].toLowerCase() } : null;
}

/** Nieuwe map met cat gezet, of verwijderd bij lege waarde (nooit `undefined` → Firestore-safe). */
export function zetTijd(map, cat, waarde) {
  const kopie = { ...(map || {}) };
  if (waarde) kopie[cat] = waarde; else delete kopie[cat];
  return kopie;
}

export function weegTijdLabel(van, tot) {
  if (van && tot) return `${van} – ${tot}`;
  if (van) return `vanaf ${van}`;
  if (tot) return `tot ${tot}`;
  return '';
}

/** Foutboodschap als einde niet na begin ligt; anders ''. */
export function weegTijdFout(van, tot) {
  const v = van || {}, t = tot || {};
  const fout = Object.keys(t).filter(c => v[c] && t[c] && t[c] <= v[c]);
  return fout.length ? `Weeguur: einde moet na begin liggen (${fout.join(', ')}).` : '';
}

// ── Kolomdefinitie voor template + export ────────────────────────────────────
// Volgorde = volgorde van het bestaande template. Nieuwe kolommen staan achteraan.
export const TORNOOI_KOLOMMEN = [
  { header: 'Datum',          breedte: 12, waarde: e => e.datum || '',        voorbeeld: new Date(Date.UTC(2026, 2, 21)) },
  { header: 'Naam',           breedte: 35, waarde: e => e.naam || '',         voorbeeld: 'Mansio Cup' },
  { header: 'Doelgroep',      breedte: 18, waarde: e => (Array.isArray(e.doelgroepCodes) && e.doelgroepCodes.length > 0 ? e.doelgroepCodes.join('-') : (e.doelgroep || '')), voorbeeld: 'U11-U13' },
  { header: 'Startuur',       breedte: 10, waarde: e => e.startuur || '',     voorbeeld: '08:30' },
  { header: 'Einduur',        breedte: 10, waarde: e => e.einduur || '',      voorbeeld: '15:00' },
  { header: '# matten',       breedte: 10, waarde: e => e.aantalMatten || '', voorbeeld: '4' },
  { header: 'Max # dln',      breedte: 10, waarde: e => e.maxDln || '',       voorbeeld: '400' },
  { header: 'Locatie',        breedte: 25, waarde: e => e.locatie || '',      voorbeeld: 'Sportschuur Wolvertem' },
  { header: 'Adres',          breedte: 35, waarde: e => e.adres || '',        voorbeeld: 'Populierenlaan 20, 1861 Wolvertem' },
  { header: 'Clubnr',         breedte: 8,  waarde: e => e.clubnr || '',       voorbeeld: '2138' },
  { header: 'Club',           breedte: 20, waarde: e => e.club || '',         voorbeeld: 'JC Mansio' },
  { header: 'Provincie',      breedte: 8,  waarde: e => e.provincie || '',    voorbeeld: 'VBR' },
  { header: 'Opmerking',      breedte: 30, waarde: e => e.opmerking || '',    voorbeeld: 'Voorbeeld opmerking' },
  { header: 'Website',        breedte: 35, waarde: e => e.website || '',      voorbeeld: 'https://www.voorbeeld.be' },
  { header: 'Contactpersoon', breedte: 28, waarde: e => e.contactpersoon || '', voorbeeld: 'Jan Peeters - 0470 00 00 00' },
];

export const tornooiHeaders = (cats = []) => [
  ...TORNOOI_KOLOMMEN.map(k => k.header),
  ...cats.flatMap(c => [weegHeader(c, 'van'), weegHeader(c, 'tot')]),
];

export const tornooiBreedtes = (cats = []) => [
  ...TORNOOI_KOLOMMEN.map(k => k.breedte),
  ...cats.flatMap(() => [11, 11]),
];

export const tornooiNaarRij = (e, cats = []) => [
  ...TORNOOI_KOLOMMEN.map(k => k.waarde(e)),
  ...cats.flatMap(c => [e.weeguren?.[c] || '', e.weegurenTot?.[c] || '']),
];

export const tornooiVoorbeeldRij = (cats = []) => [
  ...TORNOOI_KOLOMMEN.map(k => k.voorbeeld),
  ...cats.flatMap((_, i) => (i === 0 ? ['08:00', '08:45'] : i === 1 ? ['09:00', '09:45'] : ['', ''])),
];

// ── Gedeeld formulier (aanmaken + bewerken) ──────────────────────────────────
export const leegTornooiForm = () => ({
  naam: '', datum: '', startuur: '', einduur: '',
  doelgroepCodes: [], locatie: '', adres: '', club: '', opmerking: '',
  maxDln: '', aantalMatten: '', contactpersoon: '', website: '',
  weeguren: {}, weegurenTot: {},
});

/**
 * Valideert en normaliseert de gedeelde formuliervelden voor opslag.
 * Gooit een Error met leesbare boodschap bij ongeldige invoer.
 */
export function bouwTornooiData(form) {
  const weegFout = weegTijdFout(form.weeguren, form.weegurenTot);
  if (weegFout) throw new Error(weegFout);
  const website = veiligeUrl(form.website);
  if (String(form.website || '').trim() && !website) throw new Error('Website is geen geldige http(s)-link.');
  const codes = form.doelgroepCodes || [];
  return {
    website,
    contactpersoon: String(form.contactpersoon || '').trim(),
    weeguren: form.weeguren || {},
    weegurenTot: form.weegurenTot || {},
    doelgroep: codes.join('-'),
    doelgroepCodes: codes,
  };
}
