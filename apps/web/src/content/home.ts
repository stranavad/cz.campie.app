import { faq } from './faq.ts';
import { formatCzk, pricing as pricingConfig, seasonPrice } from './pricing.ts';
import { signup, signupNote, site } from './site.ts';
import type { Cta } from './types.ts';

// The home page, section by section. Demo values inside the illustrations (names, prices, dates) live in
// the illustration components, not here.
export const home = {
  hero: {
    titleLines: ['Přihlášky na\u00a0tábor', 'bez papírů a\u00a0Excelu.'],
    lead: `Pro hlavní vedoucí a hospodáře. Rodiče v mobilu vyplní přihlášku, zaplatí a podepíšou souhlasy. Vy vidíte, komu co chybí. Do\u00a0${pricingConfig.freeParticipants}\u00a0dětí zdarma.`,
    primary: signup,
    secondary: { label: 'Podívat se, jak to vidí rodič', href: '/#rodice' } satisfies Cta,
    offer: {
      text: 'Nechcete nic nastavovat?',
      link: { label: 'Pošlete mi přihlášku a do 48 hodin ji máte hotovou', href: '/kontakt' } satisfies Cta,
    },
    demoBadge: 'Ukázka',
    checklistLabel: 'Ukázka: co ještě zbývá u jednoho dítěte, chybí posudek od lékaře',
    adminLabel: 'Ukázka: přehled turnusu v administraci tábora',
    phoneLabel: 'Ukázka: stránka tábora s výběrem turnusu na mobilu rodiče',
  },

  pains: {
    title: 'Znáte to?',
    items: [
      'Excel s přihláškami, který má tři verze a nikdo neví, která platí.',
      'Večery nad výpisem z účtu: kdo zaplatil, kdo zálohu a kdo zapomněl variabilní symbol.',
      'Souhlas s focením někde v e-mailu z března.',
      'Ráno u autobusu chybí tři bezinfekčnosti a jeden posudek.',
    ],
    closing: 'Campie to hlídá za vás a ukáže, komu co chybí.',
  },

  year: {
    eyebrow: '01 / Rok tábora s Campie',
    title: 'Od první přihlášky po úklid po táboře',
    steps: [
      {
        season: 'Zima',
        title: 'Otevřete přihlášky',
        text: 'Průvodce vás provede nastavením turnusů, cen a formuláře. Odkaz pak pošlete rodičům.',
        illustration: { kind: 'open', label: 'Ilustrace: přihlášky otevřené, tři turnusy' },
      },
      {
        season: 'Jaro',
        title: 'Platby chodí rovnou vám',
        text: 'Rodič zaplatí QR kódem nebo požádá o fakturu pro zaměstnavatele. Máte-li vlastní bránu Comgate, i kartou.',
        illustration: { kind: 'payment', label: 'Ilustrace: QR platba, zaplaceno' },
      },
      {
        season: 'Duben až květen',
        title: 'Papíry bez papírů',
        text: 'Souhlasy a zdravotní list vyplní rodiče online, posudek i bezinfekčnost dostanou předvyplněné.',
        illustration: { kind: 'consent', label: 'Ilustrace: souhlas podepsaný online' },
      },
      {
        season: 'Před odjezdem',
        title: 'Všechno připravené',
        text: 'Rozdělíte oddíly, zkontrolujete výpisy vedoucích a vytisknete nástupní listinu.',
        chips: ['Nástupní listina', 'Oddíly a kamarádi', 'Kdo se nesmí fotit'],
      },
      {
        season: 'Na táboře',
        title: 'Hlava volná pro program',
        text: 'Zdravotnický deník s mapou klíšťat v mobilu, táborová pošta i tiskové sestavy.',
        chips: ['Zdravotní deník', 'Mapa klíšťat', 'Táborová pošta'],
      },
      {
        season: 'Po táboře',
        title: 'Uklizeno',
        text: 'Hromadné potvrzení o účasti pro pojišťovny a zaměstnavatele, ZIP archiv a úklid citlivých dat podle zákona.',
        chips: ['Potvrzení o účasti', 'Úklid po 6 měs.', 'Archiv v ZIPu'],
      },
    ],
    all: { label: 'Podívat se na všechny funkce', href: '/co-umi' } satisfies Cta,
  },

  parents: {
    id: 'rodice',
    eyebrow: '02 / Pro rodiče',
    title: 'Rodiče to zvládnou z gauče',
    note: 'Místo je jejich ve chvíli, kdy přihlášku odešlou. Poslední místo nikdy nedostanou dvě rodiny.',
    aside:
      'Přihlašuje se někdo radši po telefonu nebo na papíře? Přihlášku za něj zapíšete v administraci a v přehledu bude stejně jako ostatní.',
    swipeHint: 'Posuňte prstem do strany, kroky jsou tři.',
    stepsLabel: 'Tři kroky rodiče, posouvejte do strany',
    steps: [
      {
        text: 'Vyberou turnus a vyplní přihlášku. Cena se počítá přímo před nimi, včetně slevy na sourozence.',
        label: 'Ukázka: přihláška na mobilu s cenou po slevě na sourozence',
      },
      {
        text: 'Do e-mailu dostanou potvrzení, přihlášku v PDF a QR kód k platbě.',
        label: 'Ukázka: odeslaná přihláška s QR kódem k platbě zálohy',
      },
      {
        text: 'V portálu vidí, co ještě zbývá: doplatit, podepsat souhlas, vyplnit zdravotní list, stáhnout předvyplněný posudek nebo během tábora poslat dopis. Žádné heslo, stačí odkaz z e-mailu.',
        label: 'Ukázka: portál rodiče se seznamem toho, co ještě zbývá',
      },
    ],
  },

  money: {
    eyebrow: '03 / Peníze pod kontrolou',
    title: 'Víte, kolik přišlo a kolik ještě chybí',
    items: [
      'Platby jdou přímo na účet vašeho tábora. Campie vaše peníze nedrží.',
      'Záloha a doplatek, sleva za včasnou přihlášku, sourozenecká sleva, slevové kódy, příplatek za autobus nebo tričko.',
      'QR kód vyplní částku i variabilní symbol za rodiče. Došlý převod potvrdíte dvěma kliknutími, platba kartou přes vaši bránu Comgate se zapíše sama.',
      'Připomínku pošlete najednou všem, komu se blíží splatnost. Po táboře dostane rodič potvrzení pro pojišťovnu.',
    ],
    screenLabel: 'Ukázka: seznam přihlášek s platbami a tlačítkem Připomenout',
    cardLabel: 'Ukázka: souhrn plateb turnusu a tři přihlášky s jejich stavem',
  },

  consents: {
    eyebrow: '04 / Souhlasy, které obstojí',
    title: 'Souhlas není zaškrtávací políčko',
    items: [
      'Rodič odpoví na každou položku zvlášť. Třeba ošetření ano, fotky na sociální sítě ne.',
      'Rodič souhlas podepíše v mobilu. PDF máte vy i on.',
      'Před táborem si vytisknete, které děti se nesmí fotit.',
      'Začnete z připravených vzorů a upravíte si je podle sebe.',
    ],
    screenLabel: 'Ukázka: podpis souhlasu na mobilu',
    cardLabel: 'Ukázka: podepsaný souhlas v PDF s odpověďmi rodiče',
  },

  brand: {
    eyebrow: '05 / Vypadá jako váš tábor',
    title: 'Vaše logo, vaše barvy, vaše adresa',
    items: [
      'Rodiče se přihlašují na `vastabor.campie.cz`. E-maily i přihlášky v PDF nesou jméno vašeho tábora, ne naše.',
      'Formulář si poskládáte sami: co nepotřebujete, vypnete, co vám chybí, přidáte.',
      'Máte vlastní web? Jednoduše na něj dáte odkaz na přihlášku.',
    ],
    phonesLabel: 'Ukázka: přihlašovací stránky tří táborů, každá v barvách svého tábora',
  },

  team: {
    title: 'Celý tým, každý to své',
    lead: 'Kolegy pozvete e-mailem, vyberete hotovou roli nebo každému nastavíte, kam smí. Zvlášť vedete i evidenci vedoucích a hlídáte, kdo už předložil výpis z rejstříku trestů.',
    roles: [
      {
        role: 'Hlavní vedoucí, vlastník',
        name: 'Petr',
        chips: ['Vidí všechno', 'Zve ostatní'],
        summary: 'Vidí všechno a zve ostatní',
      },
      {
        role: 'Hospodářka',
        name: 'Jana',
        chips: ['Platby', 'Exporty pro účetní'],
        summary: 'Platby a exporty pro účetní',
      },
      {
        role: 'Zdravotník',
        name: 'Ondra',
        chips: ['Zdravotní listy', 'Deník a klíšťata'],
        note: 'Ke zdravotním údajům pustíte jen toho, koho chcete.',
        summary: 'Zdravotní listy, deník a klíšťata',
      },
    ],
  },

  // "Zdarma pro všechny pořadatele": the band that leads from the product to the starter kit.
  freeKit: {
    label: 'Zdarma, bez registrace',
    title: 'Průvodce zákonem a vzory dokumentů',
    lead: 'Co musí pořadatel dětského tábora zařídit, s odkazem na paragraf u každého údaje. Pro všechny pořadatele, ať Campie používají, nebo ne.',
    tiles: [
      { label: 'Jaká akce to je?', note: 'Rozcestník', href: '/pruvodce#akce' },
      { label: 'Prohlášení o bezinfekčnosti', note: 'Vzor 2027', document: 'prohlaseni-o-bezinfekcnosti' },
      { label: 'Výpis z rejstříku', note: 'Novinka 2027', guide: 'vypis-z-rejstriku-trestu-pro-praci-s-detmi' },
    ],
    all: { label: 'Všichni průvodci a vzory', href: '/pruvodce' },
  },

  pricing: {
    id: 'cenik',
    eyebrow: '06 / Ceník',
    title: 'Jedna cena za dítě a sezónu',
    lead: `Prvních ${pricingConfig.freeParticipants} dětí zdarma, každé další ${formatCzk(pricingConfig.pricePerParticipant)} za sezónu.`,
    tiers: [
      {
        name: `Prvních ${pricingConfig.freeParticipants} dětí`,
        badge: null,
        price: formatCzk(0),
        unit: 'za sezónu',
        text: 'Pro každý tábor. Malý oddíl tak za Campie neplatí vůbec nic.',
        featured: false,
      },
      {
        name: 'Každé další dítě',
        badge: 'Bez provizí',
        price: formatCzk(pricingConfig.pricePerParticipant),
        unit: 'za sezónu',
        text: 'Dítě, které jede na dva turnusy, platíte jednou.',
        featured: true,
      },
      {
        name: 'Nastavení přihlášky',
        badge: null,
        price: formatCzk(0),
        unit: 'do 48 hodin',
        text: 'Pošlete mi svou současnou přihlášku a já ji v Campie nastavím za vás.',
        featured: false,
      },
    ],
    examples: {
      label: 'Kolik zaplatí tábor za celou sezónu',
      items: [30, 60, 90, 180].map((children) => ({
        children: `${children} dětí`,
        price: formatCzk(seasonPrice(children)),
      })),
    },
    notes: [
      'Platí tábor, nikdy rodiče. Bez provize, peníze jdou rovnou na váš účet.',
      'Fakturu pošleme po skončení přihlašování se splatností 14 dní, pokud se nedomluvíme jinak. Nejsme plátci DPH, cena je konečná.',
      'Sezóna je kalendářní rok, ve kterém turnus začíná. Děti, jejichž přihlášku zrušíte, se nepočítají.',
    ],
    signupNote,
    primary: signup,
    secondary: { label: 'Chci přihlášku nastavit', href: '/kontakt' } satisfies Cta,
  },

  origin: {
    id: 'tabory',
    eyebrow: '07 / Odkud Campie je',
    title: 'Napsal jsem ho pro vlastní tábor',
    text: `Jmenuji se David a jsem hlavní vedoucí [letního dětského tábora Domino u Plzně](${site.origin.url}). Campie vyrostlo z přihlášek, které jsem si napsal pro něj, a celou jednu sezónu na nich Domino jelo naostro. Teď náš tábor běží přímo na Campie a otevírám ho i dalším.`,
    offer: 'Pošlete mi svou současnou přihlášku, klidně ve Wordu. Do 48 hodin vám ji v Campie nastavím.',
    photoAlt: 'David Stráňava, autor Campie',
    cta: { label: 'Poslat přihlášku', href: '/kontakt' } satisfies Cta,
  },

  dataSafety: {
    title: 'Data dětí jsou v bezpečí',
    link: { label: 'Více o bezpečnosti a datech', href: '/bezpecnost' } satisfies Cta,
    points: [
      'Data vidí jen váš tým a každému nastavíte, kam smí. Zdravotní údaje vidí jen vlastník organizace a ti, komu to povolí.',
      'Zdravotní listy, deník, rodná čísla (pokud je sbíráte), táborová pošta i všechny nahrané dokumenty jsou šifrované. Naše podpora se k datům dostane jen s vaším dočasným povolením.',
      'Zdrojový kód je veřejný. Kdokoli si může ověřit, jak s daty zacházíme.',
      `Na datech nevyděláváme. Živí nás poplatek ${formatCzk(pricingConfig.pricePerParticipant)} za každé dítě nad ${pricingConfig.freeParticipants}, ne reklama ani prodej údajů. Smlouva o zpracování nám jejich prodej i jiné použití výslovně zakazuje.`,
    ],
  },

  faq: {
    id: 'otazky',
    eyebrow: '08 / Časté otázky',
    title: 'Na co se vedoucí ptají',
    items: faq,
  },
} as const;
