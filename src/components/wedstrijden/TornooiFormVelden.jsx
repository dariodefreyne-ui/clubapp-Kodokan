// src/components/wedstrijden/TornooiFormVelden.jsx
// Gedeelde invoervelden voor "Nieuw tornooi" (Wedstrijden.jsx) en "Bewerken" (DetailPanel.jsx).
// Rendert een fragment: de ouder bepaalt de container en de knoppen.
import React from 'react';
import { C, getCatColor } from './tokens';
import { Field, VeteranenSelector } from './SharedUI';
import { isVetCode } from '../../utils/categorieLogica';
import WeegurenEditor from './WeegurenEditor';

const inputStyle = {
  width: '100%', background: C.surface, border: `1px solid ${C.border}`, borderRadius: '8px',
  color: C.text, padding: '9px 12px', fontSize: '14px', boxSizing: 'border-box',
  fontFamily: 'inherit', outline: 'none',
};

/**
 * @param {object}   form      huidige formulierwaarden
 * @param {function} onPatch   (patch) => void — ouder doet setForm(p => ({...p, ...patch}))
 * @param {string[]} alleCats  categoriecodes in vaste volgorde
 * @param {object}   configCache  voor categoriekleuren
 * @param {boolean}  verplicht markeert naam/datum met *
 */
export default function TornooiFormVelden({ form, onPatch, alleCats, configCache, verplicht = false }) {
  const tekst = (key, extra = {}) => (
    <input style={inputStyle} value={form[key] || ''} onChange={e => onPatch({ [key]: e.target.value })} {...extra} />
  );
  const codes = form.doelgroepCodes || [];
  const weegCats = codes.length > 0 ? alleCats.filter(c => codes.includes(c)) : alleCats;

  return (
    <>
      <Field label={verplicht ? 'Naam tornooi *' : 'Naam tornooi'}>{tekst('naam', { placeholder: 'bv. Mansio Cup' })}</Field>
      <Field label={verplicht ? 'Datum *' : 'Datum'}>
        <input style={inputStyle} type="date" value={form.datum ? form.datum.slice(0, 10) : ''}
          onChange={e => onPatch({ datum: e.target.value })} />
      </Field>
      <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:'10px'}}>
        <Field label="Startuur">{tekst('startuur', { placeholder: '08:00' })}</Field>
        <Field label="Einduur">{tekst('einduur', { placeholder: '17:00' })}</Field>
      </div>
      <Field label="Doelgroep — categorieën">
        <div style={{display:'flex',flexWrap:'wrap',gap:'8px'}}>
          {alleCats.filter(code => !isVetCode(code)).map(code => {
            const cc = getCatColor(code, configCache?.categorieen);
            const checked = codes.includes(code);
            return (
              <label key={code} style={{
                display:'flex',alignItems:'center',gap:'6px',cursor:'pointer',
                background: checked ? cc.bg : C.surface,
                border: `1px solid ${checked ? cc.border : C.border}`,
                borderRadius:'8px', padding:'6px 10px',
                color: checked ? cc.color : C.textSec, fontSize:'13px', fontWeight:'700',
                transition:'all 0.12s',
              }}>
                <input type="checkbox" style={{display:'none'}} checked={checked}
                  onChange={e => onPatch({ doelgroepCodes: e.target.checked ? [...codes, code] : codes.filter(c => c !== code) })} />
                {code}
              </label>
            );
          })}
          <VeteranenSelector doelgroepCodes={codes} onChange={nieuw => onPatch({ doelgroepCodes: nieuw })} />
        </div>
      </Field>
      <Field label="Locatie">{tekst('locatie', { placeholder: 'Sporthal…' })}</Field>
      <Field label="Adres">{tekst('adres', { placeholder: 'Straat 1, 1000 Stad' })}</Field>
      <Field label="Organiserende club">{tekst('club', { placeholder: 'bv. JC Mansio' })}</Field>
      <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:'10px'}}>
        <Field label="Max deelnemers">{tekst('maxDln', { inputMode: 'numeric' })}</Field>
        <Field label="# Matten">{tekst('aantalMatten', { inputMode: 'numeric' })}</Field>
      </div>
      <Field label="Opmerking">
        <textarea style={{...inputStyle, minHeight:'70px', resize:'vertical'}} value={form.opmerking || ''}
          onChange={e => onPatch({ opmerking: e.target.value })}
          placeholder="Extra info, opmerkingen voor coaches of judoka's..." />
      </Field>
      <Field label="Contactpersoon">{tekst('contactpersoon', { placeholder: 'Naam en telefoon of e-mail', maxLength: 120 })}</Field>
      <Field label="Website / link">{tekst('website', { type: 'url', inputMode: 'url', placeholder: 'https://…', maxLength: 500 })}</Field>
      <WeegurenEditor
        cats={weegCats}
        weeguren={form.weeguren}
        weegurenTot={form.weegurenTot}
        onChange={onPatch}
        inputStyle={inputStyle}
      />
    </>
  );
}
