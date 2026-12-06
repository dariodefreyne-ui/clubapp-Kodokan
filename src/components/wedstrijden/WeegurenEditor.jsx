// src/components/wedstrijden/WeegurenEditor.jsx
// Weeguren per categorie (van – tot, hh:mm). Gedeeld door DetailPanel (bewerken)
// en het aanmaakformulier op de Wedstrijden-pagina.
import React from 'react';
import { Field } from './SharedUI';
import { zetTijd } from './wedstrijdVelden';

export default function WeegurenEditor({ cats, weeguren, weegurenTot, onChange, inputStyle }) {
  const stijl = { ...inputStyle, width: '100%', boxSizing: 'border-box', padding: '9px 8px' };
  return (
    <div>
      <div style={{fontSize:'11px',fontWeight:'700',color:'var(--text-secondary)',textTransform:'uppercase',letterSpacing:'0.6px',marginBottom:'8px'}}>
        Weeguren per categorie (van – tot)
      </div>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(210px,1fr))',gap:'10px'}}>
        {cats.map(cat => (
          <Field key={cat} label={cat}>
            <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:'6px'}}>
              <input
                style={stijl} type="time" aria-label={`Weeguur ${cat} van`}
                value={(weeguren || {})[cat] || ''}
                onChange={e => onChange({ weeguren: zetTijd(weeguren, cat, e.target.value), weegurenTot: weegurenTot || {} })}
              />
              <input
                style={stijl} type="time" aria-label={`Weeguur ${cat} tot`}
                value={(weegurenTot || {})[cat] || ''}
                onChange={e => onChange({ weeguren: weeguren || {}, weegurenTot: zetTijd(weegurenTot, cat, e.target.value) })}
              />
            </div>
          </Field>
        ))}
      </div>
    </div>
  );
}
