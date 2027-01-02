import { at, par } from '../cite.ts';
import type { DocumentTemplate } from './types.ts';

export const prihlaska = {
  slug: 'prihlaska-na-tabor',
  seoTitle: 'Přihláška na dětský tábor - vzor 2027 ke stažení (PDF)',
  description:
    'Vzor přihlášky na letní dětský tábor zdarma v PDF. Údaje o dítěti a rodičích, podmínky tábora a vyzvednutí dítěte. Bez rodného čísla a zbytečných souhlasů, upravíte s logem tábora.',
  pageTitle: 'Přihláška na tábor',
  lead: 'Jedna strana s tím, co od rodičů opravdu potřebujete vědět. Stáhněte prázdné PDF, nebo si vzor upravte na svůj tábor.',
  title: 'Přihláška dítěte na tábor',
  kind: 'template',
  before: [
    { type: 'event', blankWhenEmpty: true },
    { type: 'heading', text: 'Dítě' },
    {
      type: 'fields',
      fields: [
        { label: 'Jméno a příjmení', width: 'half' },
        { label: 'Datum narození', width: 'half' },
        { label: 'Bydliště', width: 'full' },
      ],
    },
    { type: 'heading', text: 'Zákonný zástupce' },
    {
      type: 'fields',
      fields: [
        { label: 'Jméno a příjmení', width: 'half' },
        { label: 'Telefon', width: 'half' },
        { label: 'E-mail', width: 'half' },
        { label: 'Druhý kontakt (jméno a telefon)', width: 'half' },
      ],
    },
  ],
  items: [
    {
      id: 'podminky',
      title: 'Cena a podmínky tábora',
      text: 'Před podpisem jsem se seznámil(a) s cenou tábora, způsobem platby a storno podmínkami a souhlasím s nimi.',
      kind: 'statement',
      defaultOn: true,
      why: {
        text: 'Storno podmínky musí rodič znát dřív, než se zaváže. Přiložte je k přihlášce, ať se o ně můžete opřít, když dítě nepojede.',
        basis: 'advice',
        cites: [par('oz', '1751', '1'), par('oz', '2001')],
      },
    },
    {
      id: 'vyzvednuti',
      title: 'Kdo smí dítě vyzvednout',
      text: 'Kromě zákonných zástupců si dítě může z tábora vyzvednout:',
      kind: 'statement',
      fields: [
        { label: 'Jméno a příjmení', width: 'half' },
        { label: 'Telefon', width: 'half' },
      ],
      defaultOn: true,
      why: {
        text: 'Zákon takový seznam nežádá. Při odjezdu vám ale řekne, komu dítě předat, když nepřijede rodič.',
        basis: 'advice',
        cites: [par('oz', '2900')],
      },
    },
    {
      id: 'plavec',
      title: 'Plavání',
      text: 'Dítě je (zakroužkujte): plavec - slabý plavec - neplavec.',
      kind: 'statement',
      defaultOn: true,
      why: {
        text: 'Na zotavovací akci musí koupání odpovídat plaveckým schopnostem dětí. Zeptejte se na ně předem, hodí se to i na menší akci.',
        basis: 'advice',
        cites: [par('v106', '8', '4')],
      },
    },
    {
      id: 'informace-o-udajich',
      title: 'Informace o osobních údajích',
      text: 'Dostal(a) jsem informaci o tom, jak pořadatel zpracovává osobní údaje z této přihlášky.',
      kind: 'statement',
      defaultOn: true,
      why: {
        text: 'Informovat rodiče musíte, podpis k tomu zákon nechce. Tahle věta vám jen pomůže doložit, že informaci dostal. Samotnou informaci přiložte zvlášť.',
        basis: 'advice',
        cites: [at('gdpr', 'čl. 13')],
      },
    },
    {
      id: 'strava',
      title: 'Strava a omezení',
      text: 'Dítě má alergii, dietu nebo jiné omezení, se kterým má tábor počítat:',
      kind: 'statement',
      fields: [{ label: 'Jaké', width: 'full', lines: 2 }],
      defaultOn: false,
      why: {
        text: 'Údaje o zdraví mají přísnější ochranu a smlouva sama na ně jako důvod nestačí. Zapněte, jen když je potřebujete už s přihláškou, a pusťte k nim jen toho, kdo s nimi pracuje. Na zotavovací akci alergie uvádí i posudek.',
        basis: 'advice',
        cites: [at('gdpr', 'čl. 9'), at('v106', 'příloha č. 3')],
      },
    },
    {
      id: 'kamarad',
      title: 'Kamarád v oddíle',
      text: 'Dítě by chtělo být v oddíle s:',
      kind: 'statement',
      fields: [{ label: 'Jméno a příjmení kamaráda', width: 'full' }],
      defaultOn: false,
      why: {
        text: 'Ptejte se, jen pokud přání opravdu zohledníte. Údaje, které nevyužijete, sbírat nemáte.',
        basis: 'advice',
        cites: [at('gdpr', 'čl. 5 odst. 1 písm. c)')],
      },
    },
  ],
  after: [{ type: 'signature', signers: ['Podpis zákonného zástupce'] }],
  explain: {
    title: 'Co k přihlášce říká zákon',
    sections: [{ guide: 'osobni-udaje-a-fotografie', section: 'pravni-zaklady' }],
    answer: { index: 0 },
    facts: [
      {
        text: 'Na běžné údaje v přihlášce souhlas nechtějte, potřebujete je ke splnění smlouvy. Údaje o zdraví, třeba alergie, mají přísnější pravidla.',
        basis: 'law',
        cites: [at('gdpr', 'čl. 6 odst. 1 písm. b)'), at('gdpr', 'čl. 9')],
      },
      {
        text: 'Rodné číslo ve vzoru není. Využívat ho smíte jen se souhlasem, nebo když to stanoví zvláštní zákon.',
        basis: 'law',
        cites: [par('z133', '13c', '1')],
      },
      {
        text: 'Právo odstoupit do 14 dnů bez důvodu se nevztahuje na ubytování, stravování a využití volného času v určeném termínu.',
        basis: 'law',
        cites: [{ source: 'oz', at: '§ 1837 písm. j)', anchor: 'p1837-1-j' }],
      },
    ],
  },
  inCampie:
    'V Campie rodič vyplní přihlášku v mobilu, cenu i se slevami uvidí hned a do e-mailu dostane QR kód k platbě. Vy nic nepřepisujete.',
  related: {
    guides: ['storno-a-odhlaseni-ditete', 'osobni-udaje-a-fotografie'],
    documents: ['souhlasy-rodicu-na-tabor', 'prohlaseni-o-bezinfekcnosti'],
  },
  verified: '2027-01-02',
} as const satisfies DocumentTemplate;
