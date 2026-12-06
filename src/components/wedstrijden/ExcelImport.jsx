import React, { useState, useRef } from 'react';
import {
  collection, addDoc, getDocs, doc, writeBatch, serverTimestamp, query, where
} from 'firebase/firestore';
import { db } from '../../firebase';
import { C } from './tokens';
import { addKalenderTrigger } from '../../services/firestoreService';
import { huidigSeizoenStartJaar, seizoenBereikVanJaar } from '../trainingen/seizoenHelpers';
import { samenvatResultaat } from './gewichtscategorieen';
import { useCatRangorde } from '../../utils/categorieLogica';
import {
  celTekst, celLink, normDatum, normTijd, veiligeUrl, parseWeegHeader, weegHeader,
  tornooiHeaders, tornooiBreedtes, tornooiNaarRij, tornooiVoorbeeldRij,
} from './wedstrijdVelden';

/**
 * Exporteert tornooien + inschrijvingen als één .xlsx met twee tabbladen.
 * @param {Array} events       - gefilterde events (of alle)
 * @param {Array} inschrijvingen - alle inschrijvingen van het seizoen
 * @param {string} seizoenLabel  - bv. "2025–2026"
 * @param {string[]} cats        - categoriecodes voor de weeguur-kolommen (zelfde indeling als het template)
 */
export async function exportWedstrijden(events, inschrijvingen, seizoenLabel = '', cats = []) {
  const { Workbook } = await import('exceljs');
  const wb = new Workbook();

  // ── Tabblad 1: Tornooien ──
  const wsTornooien = wb.addWorksheet('Tornooien');
  wsTornooien.columns = [...tornooiBreedtes(cats), 14].map(width => ({ width }));
  const insByEvent = inschrijvingen.reduce((acc, i) => {
    if (!acc[i.eventId]) acc[i.eventId] = [];
    acc[i.eventId].push(i);
    return acc;
  }, {});
  // Zelfde kolommen als het template → een export kan rechtstreeks opnieuw geïmporteerd worden.
  wsTornooien.addRows([
    [...tornooiHeaders(cats), '# Inschrijvingen'],
    ...events.map(e => [...tornooiNaarRij(e, cats), (insByEvent[e.id] || []).length]),
  ]);

  // ── Tabblad 2: Inschrijvingen ──
  const wsInschrijvingen = wb.addWorksheet('Inschrijvingen');
  wsInschrijvingen.columns = [
    {width:12},{width:35},{width:28},{width:12},{width:10},{width:10},
    {width:12},{width:18},{width:10},{width:10},{width:12},
  ];
  const eventById = events.reduce((acc, e) => { acc[e.id] = e; return acc; }, {});
  const insRows = [...inschrijvingen]
    .sort((a, b) => (a.eventDatum || '').localeCompare(b.eventDatum || '') || (a.judokaNaam || '').localeCompare(b.judokaNaam || ''))
    .map(i => {
      const r = i.resultaat;
      const s = samenvatResultaat(r);
      const gewichtInfo = r?.systeem === 'poule'
        ? (r?.gewicht != null ? `${r.gewicht}kg` : '')
        : (r?.gewichtscategorie || '');
      return [
        i.eventDatum || eventById[i.eventId]?.datum || '',
        i.eventNaam || eventById[i.eventId]?.naam || '',
        i.judokaNaam || '',
        i.geboortejaar || '',
        i.categorie || '',
        i.bevestigd ? 'Ja' : 'Nee',
        s.afwezig ? 'Ja' : 'Nee',
        gewichtInfo,
        s.winst,
        s.verlies,
        s.eindplaats || '',
      ];
    });
  wsInschrijvingen.addRows([
    ['Datum','Tornooi','Judoka','Geboortejaar','Categorie','Bevestigd','Afwezig',
     'Gewicht/Gewichtsklasse','Winst','Verlies','Eindplaats'],
    ...insRows,
  ]);

  const bestandsnaam = seizoenLabel
    ? `wedstrijden_${seizoenLabel.replace('–', '-')}.xlsx`
    : 'wedstrijden_export.xlsx';
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = bestandsnaam;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export default function ExcelImport({ onDone }) {
  const cats = useCatRangorde();
  const [dragging, setDragging] = useState(false);
  const [status, setStatus]     = useState(null);
  // Laatste import-resultaat bijhouden voor kalender-trigger knop.
  const [importResult, setImportResult] = useState(null); // { toegevoegd, bijgewerkt, verwijderd }
  const [kalenderStatus, setKalenderStatus] = useState(null); // null | 'bezig' | 'ok' | 'fout'
  const fileRef = useRef();

  async function downloadTemplate() {
    const { Workbook } = await import('exceljs');
    const wb = new Workbook();
    const ws = wb.addWorksheet('Tornooien');
    ws.columns = tornooiBreedtes(cats).map(width => ({ width }));
    ws.addRows([tornooiHeaders(cats), tornooiVoorbeeldRij(cats)]);
    ws.getRow(1).font = { bold: true };
    ws.views = [{ state: 'frozen', ySplit: 1 }];
    ws.getCell('A2').numFmt = 'dd/mm/yyyy';
    const uitleg = wb.addWorksheet('Uitleg');
    uitleg.columns = [{ width: 110 }];
    uitleg.addRows([
      ['Enkel Datum en Naam zijn verplicht. Alle andere kolommen mogen leeg blijven.'],
      ['Een lege cel laat bij herimport de bestaande waarde in de app ongemoeid.'],
      ['Datum: dd/mm/jjjj of jjjj-mm-dd. Uren: hh:mm (bv. 08:30).'],
      ['Weeguren: per categorie een kolom "Weeg <cat> van" en "Weeg <cat> tot".'],
      ['Website: volledige link (https://…). Andere protocollen worden genegeerd.'],
      ['Laat de kolomhoofden ongewijzigd en voeg nieuwe kolommen enkel achteraan toe.'],
    ]);
    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tornooien_template.xlsx';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  async function processFile(file) {
    if (!file) return;
    setStatus('importing');
    try {
      const buf = await file.arrayBuffer();
      const { Workbook } = await import('exceljs');
      const wb = new Workbook();
      await wb.xlsx.load(buf);
      const ws = wb.worksheets[0];
      const rows = [];
      const colCount = ws.actualColumnCount;
      ws.eachRow({ includeEmpty: true }, (row) => {
        const rowArr = [];
        for (let c = 1; c <= colCount; c++) {
          const val = row.getCell(c).value;
          rowArr.push(val !== null && val !== undefined ? val : '');
        }
        rows.push(rowArr);
      });
      const headerRow = rows.findIndex(r=>r.some(c=>String(c).toLowerCase().includes('datum')));
      if (headerRow===-1) { setStatus({error:'Geen geldige header gevonden.'}); return; }
      const headers = rows[headerRow].map(h=>String(h||'').toLowerCase().trim());
      const idx = k=>headers.findIndex(h=>h.includes(k));
      const colDatum=idx('datum'),colNaam=idx('naam'),colDoel=idx('doelgroep'),colStart=idx('startuur'),
            colEind=idx('einduur'),colMatten=idx('matten'),colMax=idx('max'),colLocatie=idx('locatie'),
            colAdres=idx('adres'),colClubNr=idx('clubnr'),
            colClub=headers.findIndex((h,i)=>h==='club'&&i!==colClubNr),colProv=idx('provincie'),
            colOpmerking=idx('opmerking');
      // Nieuwe kolommen: exacte header-match (bestaande kolommen blijven tolerant,
      // zodat de Judo Vlaanderen-kalender ongewijzigd blijft werken).
      const colWebsite = headers.findIndex(h => h === 'website');
      const colContact = headers.findIndex(h => h === 'contactpersoon');
      const weegKolommen = headers
        .map((h, i) => ({ i, p: parseWeegHeader(h, cats) }))
        .filter(x => x.p);
      const dataRows = rows.slice(headerRow+1)
        .map((r, n) => ({ r, nr: headerRow + n + 2 }))
        .filter(({ r }) => r[colDatum] && r[colNaam]);
      const waarschuwingen = [];

      // Fase 1 — rijen inlezen en normaliseren (nog geen Firestore-toegang).
      const geparsed = [];
      for (const { r: row, nr } of dataRows) {
        const dateStr = normDatum(row[colDatum]);
        if (!dateStr) { waarschuwingen.push(`Rij ${nr}: datum niet herkend — rij overgeslagen`); continue; }
        const naam = celTekst(row[colNaam]);
        const doelgroep = colDoel>=0 ? celTekst(row[colDoel]) : '';
        if (!naam) continue;

        const tekst = col => col>=0 ? celTekst(row[col]) : '';
        const tijd  = col => col>=0 ? (normTijd(row[col]) || celTekst(row[col])) : '';
        const velden = {
          startuur: tijd(colStart), einduur: tijd(colEind),
          aantalMatten: tekst(colMatten), maxDln: tekst(colMax),
          locatie: tekst(colLocatie), adres: tekst(colAdres),
          clubnr: tekst(colClubNr), club: tekst(colClub), provincie: tekst(colProv),
          opmerking: tekst(colOpmerking), contactpersoon: tekst(colContact),
        };
        const webRuw = colWebsite>=0 ? celLink(row[colWebsite]) : '';
        if (webRuw) {
          const web = veiligeUrl(webRuw);
          if (web) velden.website = web;
          else waarschuwingen.push(`Rij ${nr}: website ongeldig — genegeerd`);
        }
        const weeg = {}, weegTot = {};
        for (const { i, p } of weegKolommen) {
          const raw = row[i];
          if (raw === '' || raw == null) continue;
          const t = normTijd(raw);
          if (!t) { waarschuwingen.push(`Rij ${nr}: ${weegHeader(p.cat, p.kant)} niet herkend (${celTekst(raw)})`); continue; }
          (p.kant === 'van' ? weeg : weegTot)[p.cat] = t;
        }
        // Lege cel = bestaande waarde behouden → enkel ingevulde velden meegeven.
        const data = { type:'wedstrijd', datum:dateStr, naam };
        for (const [k, v] of Object.entries(velden)) if (v !== '') data[k] = v;
        if (doelgroep) {
          data.doelgroep = doelgroep;
          data.doelgroepCodes = doelgroep.split(/[-\/]/).map(x=>x.trim()).filter(Boolean);
        }
        geparsed.push({ nr, dateStr, naam, doelgroep, data, weeg, weegTot });
      }
      if (geparsed.length === 0) {
        setStatus({ error: 'Geen geldige rijen gevonden (controleer datum en naam).' });
        return;
      }

      // Fase 2 — enkel de relevante periode ophalen i.p.v. alle wedstrijden ooit.
      // Bereik = huidig seizoen (voor de "niet meer in Excel"-controle) uitgebreid met het
      // bereik van de Excel zelf. Gebruikt de bestaande index events(type, datum).
      const nu = new Date();
      const seizoenStartJaar = nu.getMonth() >= 8 ? nu.getFullYear() : nu.getFullYear() - 1;
      const seizoenStart = `${seizoenStartJaar}-09-01`;
      const seizoenEinde = `${seizoenStartJaar + 1}-06-30`;
      const datums = geparsed.map(g => g.dateStr).sort();
      const van = datums[0] < seizoenStart ? datums[0] : seizoenStart;
      const tot = datums[datums.length - 1] > seizoenEinde ? datums[datums.length - 1] : seizoenEinde;
      const snap = await getDocs(query(
        collection(db,'events'),
        where('type','==','wedstrijd'), where('datum','>=',van), where('datum','<=',tot),
      ));
      const bestaand = snap.docs.map(d=>({id:d.id,...d.data()}));

      // Fase 3 — rijen koppelen aan bestaande tornooien en samenvoegen tot één write per tornooi.
      // Dubbele rijen in dezelfde Excel worden samengevoegd i.p.v. dubbel aangemaakt.
      const norm = v => String(v||'').trim().toLowerCase();
      const werk = new Map();          // docId → { id, ref, nieuw, nr, basis, data, naam, datum, doelgroep }
      const nieuweInImport = [];       // tornooien die tijdens deze import aangemaakt worden
      for (const g of geparsed) {
        // Binnen dezelfde import enkel strikt matchen (datum + naam + doelgroep), zodat twee
        // verschillende doelgroepen met dezelfde naam en datum twee tornooien blijven.
        let match = [...bestaand, ...nieuweInImport].find(e =>
          e.datum===g.dateStr && norm(e.naam)===norm(g.naam) && norm(e.doelgroep)===norm(g.doelgroep));
        if (!match) {
          match = bestaand.find(e => e.datum===g.dateStr && norm(e.naam)===norm(g.naam))
               || bestaand.find(e => norm(e.naam)===norm(g.naam) && norm(e.doelgroep)===norm(g.doelgroep));
        }
        let doel = match ? werk.get(match.id) : null;
        if (doel) {
          waarschuwingen.push(`Rij ${g.nr}: zelfde tornooi als rij ${doel.nr} — samengevoegd`);
        } else if (match) {
          doel = { id: match.id, ref: doc(db,'events',match.id), nieuw:false, nr:g.nr, basis:match, data:{} };
          werk.set(match.id, doel);
        } else {
          const ref = doc(collection(db,'events'));
          doel = { id: ref.id, ref, nieuw:true, nr:g.nr, basis:{}, data:{ doelgroep:'', doelgroepCodes:[] } };
          werk.set(ref.id, doel);
          nieuweInImport.push({ id: ref.id, datum: g.dateStr, naam: g.naam, doelgroep: g.doelgroep });
        }
        Object.assign(doel.data, g.data);
        // Weeguren per categorie samenvoegen (andere categorieën blijven staan).
        if (Object.keys(g.weeg).length)    doel.data.weeguren    = { ...(doel.data.weeguren    ?? doel.basis.weeguren    ?? {}), ...g.weeg };
        if (Object.keys(g.weegTot).length) doel.data.weegurenTot = { ...(doel.data.weegurenTot ?? doel.basis.weegurenTot ?? {}), ...g.weegTot };
        doel.naam = g.naam; doel.datum = g.dateStr; doel.doelgroep = g.doelgroep;
      }

      // Fase 4 — wegschrijven (batches van max. 450; Firestore-limiet is 500).
      const ops = [...werk.values()];
      for (let i = 0; i < ops.length; i += 450) {
        const batch = writeBatch(db);
        for (const o of ops.slice(i, i + 450)) {
          if (o.nieuw) batch.set(o.ref, { ...o.data, createdAt: serverTimestamp() });
          else batch.update(o.ref, { ...o.data, updatedAt: serverTimestamp() });
        }
        await batch.commit();
      }
      const lijstItem = o => ({ id: o.id, naam: o.naam, datum: o.datum, doelgroep: o.doelgroep });
      const toegevoegdLijst = ops.filter(o => o.nieuw).map(lijstItem);
      const bijgewerktLijst = ops.filter(o => !o.nieuw).map(lijstItem);
      const added = toegevoegdLijst.length, updated = bijgewerktLijst.length;

      // Verwijderde tornooien: bestaande tornooien van het huidige seizoen die niet
      // in de Excel voorkomen (enkel een melding, er wordt niets verwijderd).
      const gematchteIds = new Set(bijgewerktLijst.map(e => e.id));
      const verwijderdLijst = bestaand.filter(e => {
        if (!e.datum) return false;
        if (e.datum < seizoenStart || e.datum > seizoenEinde) return false; // buiten seizoen
        return !gematchteIds.has(e.id);
      }).map(e => ({ id: e.id, naam: e.naam || '', datum: e.datum || '', doelgroep: e.doelgroep || '' }));

      setStatus({added, updated, verwijderd: verwijderdLijst.length, total: dataRows.length, waarschuwingen});
      setImportResult({ toegevoegd: toegevoegdLijst, bijgewerkt: bijgewerktLijst, verwijderd: verwijderdLijst });
      setKalenderStatus(null);
      onDone&&onDone();
    } catch(e) { console.error(e); setStatus({error:e.message||'Onbekende fout.'}); }
  }

  return (
    <div style={{marginBottom:'20px'}}>
      <div onDragOver={e=>{e.preventDefault();setDragging(true);}} onDragLeave={()=>setDragging(false)}
        onDrop={e=>{e.preventDefault();setDragging(false);processFile(e.dataTransfer.files[0]);}}
        onClick={()=>fileRef.current?.click()}
        style={{border:`2px dashed ${dragging?C.red:C.border}`,borderRadius:'10px',padding:'18px',textAlign:'center',cursor:'pointer',background:dragging?C.redDim:C.surface,transition:'all 0.2s'}}>
        <input ref={fileRef} type="file" accept=".xlsx" style={{display:'none'}} onChange={e=>processFile(e.target.files[0])} />
        <div style={{fontSize:'24px',marginBottom:'6px'}}>📊</div>
        <div style={{fontSize:'13px',color:C.textSec,fontWeight:'600'}}>{status==='importing'?'⏳ Importeren...':'Sleep Excel-bestand hier of klik om te kiezen'}</div>
        <div style={{fontSize:'11px',color:C.textMuted,marginTop:'4px'}}>Judo Vlaanderen kalender (.xlsx)</div>
      </div>
      {status&&status!=='importing'&&(
        <div style={{marginTop:'10px',padding:'12px 14px',borderRadius:'8px',background:status.error?'rgba(230,57,70,0.1)':'rgba(34,197,94,0.1)',border:`1px solid ${status.error?C.red:C.green}`,fontSize:'13px',color:status.error?'var(--danger)':C.green}}>
          {status.error
            ? `❌ ${status.error}`
            : `✓ Import klaar — ${status.added} nieuw, ${status.updated} bijgewerkt${status.verwijderd > 0 ? `, ${status.verwijderd} niet meer in Excel` : ''} (van ${status.total} rijen)`
          }
        </div>
      )}
      {status?.waarschuwingen?.length > 0 && (
        <div style={{marginTop:'8px',padding:'10px 14px',borderRadius:'8px',background:'rgba(245,158,11,0.1)',border:'1px solid rgba(245,158,11,0.4)',fontSize:'12px',color:'var(--text-secondary)'}}>
          <div style={{fontWeight:'600',marginBottom:'4px'}}>⚠️ {status.waarschuwingen.length} aandachtspunt(en)</div>
          {status.waarschuwingen.slice(0,5).map((w,i)=><div key={i}>{w}</div>)}
          {status.waarschuwingen.length > 5 && <div>… en {status.waarschuwingen.length - 5} meer</div>}
        </div>
      )}
      {importResult && !status?.error && (
        <div style={{marginTop:'10px',padding:'12px 14px',borderRadius:'8px',background:'rgba(30,58,138,0.06)',border:'1px solid rgba(30,58,138,0.2)',fontSize:'13px'}}>
          <div style={{fontWeight:'600',color:'var(--text)',marginBottom:'6px'}}>📣 Leden verwittigen</div>
          <div style={{color:'var(--text-secondary)',fontSize:'12px',marginBottom:'8px'}}>
            Stuur een kalenderoverzicht naar alle leden met wedstrijden-voorkeur aan (push) en de vaste mailadressen uit Instellingen.
            Nieuw toegevoegde tornooien worden gemarkeerd met ✦, verwijderde doorgestreept.
          </div>
          <button
            onClick={async () => {
              setKalenderStatus('bezig');
              try {
                const startJaar = huidigSeizoenStartJaar();
                const bereik = seizoenBereikVanJaar(startJaar);
                await addKalenderTrigger({
                  seizoen: `${startJaar}-${startJaar + 1}`,
                  seizoenLabel: bereik.label,
                  toegevoegd: importResult.toegevoegd,
                  bijgewerkt: importResult.bijgewerkt,
                  verwijderd: importResult.verwijderd,
                });
                setKalenderStatus('ok');
              } catch(e) {
                console.error(e);
                setKalenderStatus('fout');
              }
            }}
            disabled={kalenderStatus === 'bezig' || kalenderStatus === 'ok'}
            style={{
              width:'100%', padding:'9px 12px', borderRadius:'7px', border:'none',
              background: kalenderStatus === 'ok' ? C.green : kalenderStatus === 'fout' ? C.red : 'var(--accent)',
              color:'#fff', fontWeight:'600', fontSize:'13px', cursor: kalenderStatus === 'ok' ? 'default' : 'pointer',
              fontFamily:'inherit', opacity: kalenderStatus === 'bezig' ? 0.7 : 1, transition:'all 0.2s',
            }}
          >
            {kalenderStatus === 'bezig' && '⏳ Bezig...'}
            {kalenderStatus === 'ok' && '✓ Melding verzonden!'}
            {kalenderStatus === 'fout' && '❌ Mislukt — probeer opnieuw'}
            {!kalenderStatus && (() => {
              const delen = [];
              if (importResult.toegevoegd.length > 0) delen.push(`${importResult.toegevoegd.length} nieuw`);
              if (importResult.verwijderd.length > 0) delen.push(`${importResult.verwijderd.length} verwijderd`);
              return `📣 Stuur kalenderoverzicht${delen.length > 0 ? ` (${delen.join(', ')})` : ''}`;
            })()}
          </button>
        </div>
      )}
      <button
        onClick={downloadTemplate}
        style={{
          marginTop:'8px', width:'100%', background:'none',
          border:`1px solid ${C.border}`, borderRadius:'8px',
          color:C.textSec, padding:'8px', cursor:'pointer',
          fontFamily:'inherit', fontSize:'12px',
        }}
      >
        📥 Download leeg template (.xlsx)
      </button>
    </div>
  );
}
