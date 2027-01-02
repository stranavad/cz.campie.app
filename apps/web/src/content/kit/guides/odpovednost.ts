import { at, par } from '../cite.ts';
import type { Guide } from '../types.ts';

export const odpovednost = {
  slug: 'odpovednost-a-pojisteni',
  nav: 'Odpovědnost, úrazy a pojištění',
  title: 'Kdo na táboře odpovídá za úraz a škodu',
  seoTitle: 'Odpovědnost za děti na táboře, úrazy a pojištění (2027)',
  description:
    'Věta „za úrazy neručíme“ tábor nezbaví odpovědnosti. Kdo odpovídá za úraz dítěte a za škodu, kterou dítě způsobí, jaké pojištění dává smysl a co udělat hned po úrazu.',
  lead: 'Podpisem rodiče se odpovědnosti nezbavíte. Chrání vás pořádný dohled, zápis a pojištění.',
  summary: 'Úrazy, rozbité okno a jaké pojištění dává smysl.',
  brief: [
    {
      smallToo: true,
      text: 'Věta **„za úrazy neručíme“ neplatí**, ani když ji rodič podepíše.',
      section: 'papir-nepomuze',
    },
    {
      smallToo: true,
      text: 'Ne každý úraz je vaše vina. Rozhoduje, jestli jste vy nebo vaši lidé **něco zanedbali**.',
      section: 'kdy-odpovidate',
    },
    {
      smallToo: true,
      text: 'Za škodu od dítěte mladšího 13 let platí ten, kdo zanedbal dohled.',
      section: 'skoda-od-ditete',
    },
    {
      smallToo: true,
      text: 'Hygienické předpisy pojištění nežádají. **Odpovědnost a úrazy** si pojistěte i tak.',
      section: 'pojisteni',
    },
    { smallToo: true, text: 'Každý úraz zapište a rodičům řekněte hned.', section: 'po-urazu' },
  ],
  sections: [
    {
      id: 'papir-nepomuze',
      title: '„Za úrazy neručíme“',
      facts: [
        {
          text: 'K ujednání, které předem vylučuje nebo omezuje náhradu **újmy na zdraví**, se nepřihlíží. Práva na náhradu se v takovém případě nelze ani platně vzdát.',
          basis: 'law',
          cites: [par('oz', '2898')],
          quote:
            'Nepřihlíží se k ujednání, které předem vylučuje nebo omezuje povinnost k náhradě újmy způsobené člověku na jeho přirozených právech, anebo způsobené úmyslně nebo z hrubé nedbalosti',
          smallToo: true,
        },
        {
          text: 'Větu z přihlášky vyhoďte. Nic nezmění a rodiče vystraší. Užitečnější je napsat, co děti na táboře čeká, jaká platí pravidla a jak máte zajištěný dohled.',
          basis: 'advice',
          cites: [par('oz', '2898')],
          smallToo: true,
        },
      ],
    },
    {
      id: 'kdy-odpovidate',
      title: 'Kdy za úraz odpovídáte',
      facts: [
        {
          text: 'Každý se musí chovat tak, aby zbytečně nezpůsobil újmu na životě, zdraví nebo majetku druhých, kdykoli to situace vyžaduje.',
          basis: 'law',
          cites: [par('oz', '2900')],
          smallToo: true,
        },
        {
          text: 'Poradna České rady dětí a mládeže rozlišuje: nárok na náhradu vzniká, když k úrazu vedlo **zanedbání ze strany pořadatele**. U náhody, které se nedalo zabránit, spíš ne.',
          basis: 'practice',
          cites: [at('crdmUraz')],
          smallToo: true,
        },
        {
          text: 'Kdo při své činnosti použije pomocníka, nahradí škodu jím způsobenou stejně, jako by ji způsobil sám.',
          basis: 'law',
          cites: [par('oz', '2914')],
          quote:
            'Kdo při své činnosti použije zmocněnce, zaměstnance nebo jiného pomocníka, nahradí škodu jím způsobenou stejně, jako by ji způsobil sám.',
          smallToo: true,
        },
        {
          text: 'Počítejte proto s tím, že pořadatel ponese i chyby svých vedoucích, včetně dobrovolníků. Určete, kdo kdy které děti hlídá, a před rizikovou činností je prokazatelně poučte.',
          basis: 'advice',
          cites: [par('oz', '2914'), par('oz', '2900')],
          smallToo: true,
        },
      ],
    },
    {
      id: 'skoda-od-ditete',
      title: 'Když škodu způsobí dítě',
      facts: [
        {
          text: 'Škodu od dítěte **mladšího 13 let** nahradí ten, kdo nad ním zanedbal náležitý dohled. Nebyl-li dohled zanedbán, zaplatí ji dítě jen výjimečně: za čin povahy úmyslného trestného činu, nebo když je to spravedlivé vzhledem k majetku obou stran.',
          basis: 'law',
          cites: [par('oz', '2920', '3')],
          quote: 'Škodu způsobenou nezletilým mladším třinácti let nahradí ten, kdo nad ním zanedbal náležitý dohled.',
          smallToo: true,
        },
        {
          text: 'Dítě od 13 let nahradí škodu samo, pokud dokázalo ovládnout své jednání a posoudit jeho následky. Kdo zanedbal dohled, **platí společně s ním**. Není-li dítě k náhradě povinné, platí sám.',
          basis: 'law',
          cites: [par('oz', '2920', '1'), par('oz', '2921', '1')],
          smallToo: true,
        },
      ],
    },
    {
      id: 'pojisteni',
      title: 'Jaké pojištění mít',
      facts: [
        {
          text: 'Zákon o ochraně veřejného zdraví ani vyhláška o zotavovacích akcích pojištění mezi povinnostmi pořadatele neuvádějí.',
          basis: 'law',
          cites: [par('z258', '8'), par('z258', '11'), par('z258', '12'), at('v106')],
          smallToo: true,
        },
        {
          text: 'Cestovní kancelář musí mít pojištění nebo bankovní záruku pro případ svého úpadku. Týká se vás to, jen když je váš tábor zájezd.',
          basis: 'law',
          cites: [par('z159', '6', '1')],
          smallToo: true,
        },
        {
          text: 'Poradna České rady dětí a mládeže doporučuje **pojištění odpovědnosti za škodu** a **úrazové pojištění**. Rada má rámcové smlouvy, ke kterým se mohou připojit neziskové organizace pracující s dětmi.',
          basis: 'practice',
          cites: [at('crdmPojisteni')],
          smallToo: true,
        },
        {
          text: 'Pojištění odpovědnosti kryje škodu, kterou musíte nahradit vy. Úrazové pojištění platí zraněnému bez ohledu na to, kdo úraz zavinil. Před podpisem se ptejte na tři věci: kryje i dobrovolné vedoucí, újmu mezi dětmi navzájem a škodu na pronajatém tábořišti?',
          basis: 'advice',
          cites: [par('oz', '2861', '1'), par('oz', '2844'), at('crdmPojisteni')],
          smallToo: true,
        },
      ],
    },
    {
      id: 'po-urazu',
      title: 'Co udělat po úrazu',
      facts: [
        {
          text: 'Na zotavovací akci musíte vést zdravotnický deník a rodiče informovat o zdravotních potížích, které dítě na táboře prodělalo.',
          basis: 'law',
          cites: [par('z258', '11', '1', 'e'), par('z258', '11', '1', 'f')],
        },
        {
          text: 'I na malé akci si hned zapište, co se stalo, kdy a kde, kdo měl dohled, kdo to viděl a jak jste dítě ošetřili. Rodičům zavolejte ten den a škodu nahlaste pojišťovně.',
          basis: 'advice',
          cites: [par('oz', '2900'), par('z258', '11', '1', 'f')],
          smallToo: true,
        },
      ],
    },
  ],
  related: {
    guides: ['vedouci-a-hlavni-vedouci', 'zdravotnik-a-lekarnicka', 'storno-a-odhlaseni-ditete'],
    documents: ['souhlasy-rodicu-na-tabor'],
  },
  verified: '2027-01-02',
} as const satisfies Guide;
