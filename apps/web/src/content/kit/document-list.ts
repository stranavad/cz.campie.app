import { at, par } from './cite.ts';
import type { DocumentSlug, Fact } from './types.ts';

// The document templates of /vzory, as the hub and the guides link them. `kind` says what the page
// offers: a form whose wording a regulation prescribes, or a template the organiser adapts.
export interface DocumentRef {
  slug: DocumentSlug;
  // Short name for lists and the breadcrumb.
  nav: string;
  // One line for a card.
  summary: string;
  kind: 'form' | 'generator';
  // Who needs the document: a few words for a card's tag, and the statement with its source for the page.
  need: { tag: string; fact: Fact };
}

const bigCampOnly = 'Povinné od 30 dětí na víc než 5 dnů';

export const documentList: readonly DocumentRef[] = [
  {
    slug: 'prohlaseni-o-bezinfekcnosti',
    nav: 'Prohlášení o bezinfekčnosti',
    summary: 'Rodič potvrdí, že dítě není nemocné. Podepisuje se v den odjezdu nebo den předem.',
    kind: 'generator',
    need: {
      tag: bigCampOnly,
      fact: {
        text: '**Kdo ho potřebuje:** zotavovací akce, tedy tábor s 30 a více dětmi do 15 let, který trvá déle než 5 dnů. Menší nebo kratší akci ho zákon neukládá.',
        basis: 'law',
        cites: [par('z258', '9', '3'), par('z258', '8', '1'), par('z258', '12')],
      },
    },
  },
  {
    slug: 'posudek-o-zdravotni-zpusobilosti-ditete',
    nav: 'Posudek o zdravotní způsobilosti dítěte',
    summary: 'Vyplní ho dětský lékař. Aktuální znění podle vyhlášky, jedna strana A4, platí 2 roky.',
    kind: 'form',
    need: {
      tag: bigCampOnly,
      fact: {
        text: '**Kdo ho potřebuje:** zotavovací akce, tedy tábor s 30 a více dětmi do 15 let, který trvá déle než 5 dnů. Menší nebo kratší akci ho zákon neukládá.',
        basis: 'law',
        cites: [par('z258', '9', '3'), par('z258', '8', '1'), par('z258', '12')],
      },
    },
  },
  {
    slug: 'souhlas-se-zpracovanim-osobnich-udaju',
    nav: 'Souhlas s fotografiemi a zpracováním údajů',
    summary: 'Rodič zvlášť odpoví na galerii, web a sociální sítě.',
    kind: 'generator',
    need: {
      tag: 'Když zveřejňujete fotky',
      fact: {
        text: '**Kdo ho potřebuje:** tábor, který dává fotky dětí na web, na sociální sítě nebo do tisku. Na samotnou přihlášku a pobyt ho nechtějte.',
        basis: 'advice',
        cites: [at('uoouSkolstvi'), at('uoouSouhlas')],
      },
    },
  },
  {
    slug: 'souhlasy-rodicu-na-tabor',
    nav: 'Souhlasy rodičů k pobytu',
    summary: 'Léky, doprovod k lékaři, koupání, převoz autem. Vyberete jen to, co se vás týká.',
    kind: 'generator',
    need: {
      tag: 'Většinou dobrovolné',
      fact: {
        text: '**Kdo ho potřebuje:** celý list mít nemusí nikdo. Na zotavovací akci ale potřebujete souhlas rodičů, pokud ubytujete chlapce a dívky společně. Ostatní body se hodí tomu, kdo chce mít odpovědi na jednom místě.',
        basis: 'advice',
        cites: [par('v106', '4', '1'), par('z372', '28', '3', 'e')],
      },
    },
  },
  {
    slug: 'prihlaska-na-tabor',
    nav: 'Přihláška na tábor',
    summary: 'Údaje o dítěti a rodičích, podmínky tábora a kdo smí dítě vyzvednout.',
    kind: 'generator',
    need: {
      tag: 'Pro každý tábor',
      fact: {
        text: '**Kdo ji potřebuje:** každý, kdo přihlášky sbírá na papíře. Její podobu zákon o ochraně veřejného zdraví neurčuje, můžete si ji tedy upravit.',
        basis: 'advice',
        cites: [par('z258', '8'), par('z258', '9')],
      },
    },
  },
];

export const documentBySlug = Object.fromEntries(documentList.map((item) => [item.slug, item])) as Record<
  DocumentSlug,
  DocumentRef
>;
