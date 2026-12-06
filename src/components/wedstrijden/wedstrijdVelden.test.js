import { describe, it, expect } from 'vitest';
import {
  normTijd, normDatum, veiligeUrl, parseWeegHeader, zetTijd, weegTijdFout,
  celTekst, celLink, leegTornooiForm, bouwTornooiData, tornooiHeaders, tornooiNaarRij, tornooiVoorbeeldRij,
} from './wedstrijdVelden';

describe('wedstrijdVelden', () => {
  it('normTijd normaliseert naar hh:mm', () => {
    expect(normTijd('8:30')).toBe('08:30');
    expect(normTijd('8u30')).toBe('08:30');
    expect(normTijd(0.375)).toBe('09:00');
    expect(normTijd(new Date(Date.UTC(1899, 11, 30, 9, 15)))).toBe('09:15');
    expect(normTijd('25:00')).toBe('');
    expect(normTijd('abc')).toBe('');
  });
  it('normDatum leest dd/mm/jjjj, ISO en Date', () => {
    expect(normDatum('21/03/2026')).toBe('2026-03-21');
    expect(normDatum(new Date(Date.UTC(2026, 2, 21)))).toBe('2026-03-21');
    expect(normDatum('31/02/2026')).toBe('');
  });
  it('veiligeUrl weigert gevaarlijke of ongeldige links', () => {
    expect(veiligeUrl('javascript:alert(1)')).toBe('');
    expect(veiligeUrl('mailto:a@b.be')).toBe('');
    expect(veiligeUrl('abc')).toBe('');
    expect(veiligeUrl('www.jcmansio.be')).toBe('https://www.jcmansio.be/');
  });
  it('weeg-headers en tijdvalidatie', () => {
    expect(parseWeegHeader('weeg u11 tot', ['U11'])).toEqual({ cat: 'U11', kant: 'tot' });
    expect(parseWeegHeader('Weeg X van', ['U11'])).toBeNull();
    expect(zetTijd({ U11: '08:00' }, 'U11', '')).toEqual({});
    expect(weegTijdFout({ U11: '09:00' }, { U11: '08:30' })).not.toBe('');
    expect(weegTijdFout({ U11: '08:00' }, { U11: '08:30' })).toBe('');
  });
  it('celTekst/celLink verwerken exceljs-objecten', () => {
    expect(celTekst({ richText: [{ text: 'a' }, { text: 'b' }] })).toBe('ab');
    expect(celLink({ text: 'x', hyperlink: 'https://a.be' })).toBe('https://a.be');
  });
  it('template, voorbeeldrij en export hebben evenveel kolommen', () => {
    const cats = ['U11', 'U13'];
    expect(tornooiVoorbeeldRij(cats)).toHaveLength(tornooiHeaders(cats).length);
    expect(tornooiNaarRij({}, cats)).toHaveLength(tornooiHeaders(cats).length);
  });
  it('bouwTornooiData valideert en normaliseert', () => {
    const f = leegTornooiForm();
    f.weeguren = { U11: '09:00' }; f.weegurenTot = { U11: '08:00' };
    expect(() => bouwTornooiData(f)).toThrow(/einde/);
    const g = leegTornooiForm(); g.website = 'javascript:x';
    expect(() => bouwTornooiData(g)).toThrow(/Website/);
    const h = leegTornooiForm(); h.doelgroepCodes = ['U11', 'U13']; h.website = 'jcmansio.be'; h.contactpersoon = ' Jan ';
    expect(bouwTornooiData(h)).toMatchObject({ doelgroep: 'U11-U13', website: 'https://jcmansio.be/', contactpersoon: 'Jan' });
  });
});
