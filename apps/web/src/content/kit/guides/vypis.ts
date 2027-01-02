import { at, par } from '../cite.ts';
import type { Guide } from '../types.ts';

export const vypis = {
  slug: 'vypis-z-rejstriku-trestu-pro-praci-s-detmi',
  nav: 'Výpis z rejstříku pro práci s dětmi',
  title: 'Dětský certifikát na tábor: výpis z rejstříku pro práci s dětmi',
  seoTitle: 'Dětský certifikát na tábor 2027: výpis pro práci s dětmi',
  description:
    'Od 1. 1. 2027 předávají lidé na dětském táboře pořadateli výpis z rejstříku trestů pro práci s dětmi, takzvaný dětský certifikát. Koho se týká, kde ho získat a kdy o něj požádat.',
  lead: 'Nová povinnost od ledna 2027. Týká se velkých táborů i víkendovek s pár dětmi.',
  summary: 'Nová povinnost od 1. 1. 2027 pro každého, kdo je na táboře činný.',
  brief: [
    {
      smallToo: true,
      text: 'Předá ho pořadateli každý, kdo na akci působí, **i na malé a krátké akci**.',
      section: 'co-plati',
    },
    { smallToo: true, text: 'Při předání nesmí být **starší než 3 měsíce**.', section: 'co-plati' },
    { smallToo: true, text: 'Pedagogové a zdravotníci z povolání ho nepředávají.', section: 'co-plati' },
    {
      smallToo: true,
      text: 'Přes Portál občana je zdarma, na Czech POINTu stojí 100 Kč. Běžný výpis nestačí.',
      section: 'kde-ho-ziskat',
    },
    {
      smallToo: true,
      text: 'Nejjistější je žádat až **v posledních třech měsících před táborem**.',
      section: 'co-ma-udelat-poradatel',
    },
  ],
  sections: [
    {
      id: 'co-plati',
      title: 'Co od 1. 1. 2027 platí',
      facts: [
        {
          text: 'Na táboře smí být činný jen ten, kdo **nemá záznam v evidenci skutečností důležitých pro práci s dětmi**. Evidenci vede Ministerstvo spravedlnosti.',
          basis: 'law',
          cites: [par('z258from2027', '10', '4'), par('z258from2027', '12')],
          quote:
            'Fyzická osoba může být činná při škole v přírodě nebo zotavovací akci pouze tehdy, nemá-li záznam v evidenci skutečností důležitých pro práci s dětmi vedené Ministerstvem spravedlnosti.',
          since: '2027-01-01',
          change:
            'Na táboře smí působit jen ten, kdo nemá záznam v evidenci skutečností důležitých pro práci s dětmi. Každý kromě pedagogických a zdravotnických pracovníků předá pořadateli výpis z rejstříku trestů vydávaný pro práci s dětmi, ne starší než 3 měsíce.',
          smallToo: true,
        },
        {
          text: 'Každý takový člověk, kromě pedagogických a zdravotnických pracovníků, předá pořadateli **výpis z rejstříku trestů vydávaný pro práci s dětmi, ne starší než 3 měsíce**.',
          basis: 'law',
          cites: [par('z258from2027', '10', '4'), par('z258from2027', '12')],
          quote:
            'Fyzická osoba, s výjimkou pedagogického a zdravotnického pracovníka, předá vysílající škole nebo pořádající osobě výpis z rejstříku trestů vydávaný pro práci s dětmi ne starší než 3 měsíce.',
          since: '2027-01-01',
          smallToo: true,
        },
        {
          text: 'Pedagogičtí a zdravotničtí pracovníci výpis nepředávají. Zákaz působit se záznamem v evidenci ale platí i pro ně.',
          basis: 'law',
          cites: [par('z258from2027', '10', '4'), par('z258from2027', '12')],
          since: '2027-01-01',
          smallToo: true,
        },
        {
          text: 'Povinnost platí i pro **jiné podobné akce**, tedy i pro tábory do 30 dětí a akce na 5 dnů a méně.',
          basis: 'law',
          cites: [par('z258from2027', '12')],
          since: '2027-01-01',
          change: 'Výpis z rejstříku pro práci s dětmi se týká i menších a kratších akcí, ne jen zotavovacích.',
          smallToo: true,
        },
        {
          text: 'Povinnost do zákona vložil zákon č. 270/2025 Sb. Přechodné období pro tábory nestanovil.',
          basis: 'law',
          cites: [at('z270', 'čl. XIX')],
          since: '2027-01-01',
          smallToo: true,
        },
      ],
    },
    {
      id: 'koho-se-tyka',
      title: 'Koho se to týká',
      facts: [
        {
          text: 'Zákon mluví o každé fyzické osobě, která je na akci činná, ne jen o dozoru a zdravotníkovi jako u posudku.',
          basis: 'law',
          cites: [par('z258from2027', '10', '4'), par('z258from2027', '10', '1')],
          since: '2027-01-01',
          smallToo: true,
        },
        {
          text: 'Počítejte proto s výpisem i u lidí v kuchyni a v technickém zázemí. Kde přesně vede hranice u jednodenních hostů nebo externích lektorů, zákon neříká; v pochybnostech si výpis vyžádejte.',
          basis: 'advice',
          cites: [par('z258from2027', '10', '4')],
          smallToo: true,
        },
        {
          text: 'Junák vykládá povinnost tak, že výpis předkládá každý činovník tábora starší 15 let. Zákon sám věkovou hranici neuvádí.',
          basis: 'practice',
          cites: [at('junakTabory')],
        },
      ],
    },
    {
      id: 'kde-ho-ziskat',
      title: 'Kde ho vedoucí získá',
      facts: [
        {
          text: '„Dětský certifikát“ je jen zkratka. V zákoně se jmenuje výpis z rejstříku trestů vydávaný pro práci s dětmi: je to výpis s přílohou, která obsahuje údaje z evidence skutečností důležitých pro práci s dětmi.',
          basis: 'law',
          cites: [at('z270', 'změna zákona č. 269/1994 Sb., nový § 14a odst. 1')],
          since: '2027-01-01',
          smallToo: true,
        },
        {
          text: 'Žádá se o něj na **Portálu občana**, nebo osobně na **Czech POINTu**. V žádosti musí být vyplněno, že jde o výpis z důvodu **pravidelného a přímého kontaktu s dětmi**.',
          basis: 'authority',
          cites: [at('portalVypis')],
          smallToo: true,
        },
        {
          text: 'Osobní podání stojí **100 Kč**. S sebou stačí platný průkaz s fotografií. Poštou žádat nejde.',
          basis: 'authority',
          cites: [at('portalVypis')],
          smallToo: true,
        },
        {
          text: 'Elektronicky je výpis **zdarma** a datovou schránku k němu nepotřebujete, stačí třeba bankovní identita. Vedoucí vám má poslat původní PDF, ne fotku ani snímek obrazovky.',
          basis: 'practice',
          cites: [at('crdmCertifikat')],
          smallToo: true,
        },
      ],
    },
    {
      id: 'co-ma-udelat-poradatel',
      title: 'Co má udělat pořadatel',
      facts: [
        {
          text: 'Řekněte lidem o výpis včas, ale ne moc brzy: v den, kdy vám ho předají, nesmí být starší než 3 měsíce. Nejjistější je žádat až v posledních třech měsících před začátkem: na tábor od 10. července nejdřív 10. dubna.',
          basis: 'advice',
          cites: [par('z258from2027', '10', '4')],
          smallToo: true,
        },
        {
          text: 'Česká rada dětí a mládeže počítá tři měsíce až ke dni konání akce. Držte se toho, pokud si výpisy vybíráte s velkým předstihem. Jeden výpis přitom vystačí na víc akcí, dokud lhůtu splňuje.',
          basis: 'practice',
          cites: [at('crdmCertifikat')],
          smallToo: true,
        },
        {
          text: 'Žádejte výslovně o výpis **pro práci s dětmi**. Běžný výpis z rejstříku trestů údaje z evidence skutečností důležitých pro práci s dětmi neobsahuje; ty jsou v příloze výpisu vydávaného právě pro tento účel.',
          basis: 'law',
          cites: [at('z270', 'změna zákona č. 269/1994 Sb., nový § 14a odst. 6 a 7')],
          since: '2027-01-01',
          smallToo: true,
        },
        {
          text: 'Výpis není mezi dokumenty, které musíte 6 měsíců uchovávat. Protože jde o údaje o trestní minulosti, doporučujeme si výpis jen prohlédnout a zapsat si datum kontroly a datum vydání výpisu, kopie neskladovat.',
          basis: 'advice',
          cites: [par('z258from2027', '11', '1', 'e'), at('gdpr', 'čl. 5 odst. 1 písm. c) a čl. 10')],
          smallToo: true,
        },
        {
          text: 'Na zotavovací akci je přijetí člověka, který podmínky nesplňuje, porušením povinnosti pořadatele zajistit účast jen způsobilých osob, s pokutou do 30 000 Kč.',
          basis: 'law',
          cites: [par('z258from2027', '11', '1', 'b'), par('z258from2027', '92d', '3', 'c')],
        },
      ],
    },
  ],
  related: {
    guides: ['vedouci-a-hlavni-vedouci', 'povinnosti-poradatele', 'osobni-udaje-a-fotografie'],
    documents: [],
  },
  verified: '2027-01-02',
} as const satisfies Guide;
