import { describe, it, expect } from 'vitest';
import { cvEntryText } from '@/components/AuthorCuration/cvEntryText';

// oxjob #4529 (ZD 31821): each matched work shows the line of the file it was matched from.
describe('cvEntryText', () => {
  it('shows title, year, venue and pages as the file wrote them', () => {
    expect(cvEntryText({
      title: 'O Crime de Invasão de Dispositivo Informático',
      year: 2014,
      venue: 'IV Congresso de Pesquisa Científica',
      pages: '134',
    })).toBe('O Crime de Invasão de Dispositivo Informático (2014) · IV Congresso de Pesquisa Científica · p. 134');
    expect(cvEntryText({ title: 'Direito Social à Segurança', year: 2018, venue: 'Direitos Sociais e Políticas Públicas', pages: '33–48' }))
      .toBe('Direito Social à Segurança (2018) · Direitos Sociais e Políticas Públicas · pp. 33–48');
  });

  it('keeps a page label the file gave, and leaves out what it did not give', () => {
    expect(cvEntryText({ title: 'A title', year: null, pages: 'pp. 1-9' })).toBe('A title · pp. 1-9');
    expect(cvEntryText({ title: '  A   title ' })).toBe('A title');
    expect(cvEntryText({ title: '', year: 2001 })).toBe('(2001)');
    expect(cvEntryText(null)).toBe('');
    expect(cvEntryText({ title: 'T', year: '2001', venue: 7 })).toBe('T');
  });
});
