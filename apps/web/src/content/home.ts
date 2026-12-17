import { faq } from './faq.ts';
import { formatCzk, pricing as pricingConfig, seasonPrice } from './pricing.ts';
import { site } from './site.ts';
import type { Cta } from './types.ts';

// The home page, section by section. Demo values inside the illustrations (names, prices, dates) live in
// the illustration components, not here.
export const home = {
  hero: {
    titleLines: ['Méně papírování,', 'více tábora.'],
    lead: 'Přihlášky, platby, souhlasy, zdravotní list, oddíly i táborová pošta na jednom místě. Rodiče všechno vyřídí z mobilu, vy máte klid před táborem i na něm.',
    primary: { label: 'Založit tábor zdarma', href: 'app:/registrace-organizace' } satisfies Cta,
    secondary: { label: 'Podívat se, jak to vidí rodič', href: '/#rodice' } satisfies Cta,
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
    closing: 'Campie tohle všechno hlídá za vás.',
  },

  year: {
    eyebrow: '01 / Rok tábora s Campie',
    title: 'Od prvních přihlášek po čistý stůl',
    steps: [
      {
        season: 'Zima',
        title: 'Otevřete přihlášky',
        text: 'Průvodce vás provede nastavením turnusů, cen a formuláře - na poddoméně nebo přes API na vlastním webu.',
        illustration: { kind: 'open', label: 'Ilustrace: přihlášky otevřené, tři turnusy' },
      },
      {
        season: 'Jaro',
        title: 'Platby chodí rovnou vám',
        text: 'Rodič platí QR kódem, kartou na účet tábora nebo požádá o fakturu pro zaměstnavatele.',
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
        title: 'Čistý stůl',
        text: 'Hromadné potvrzení o účasti pro pojišťovny a zaměstnavatele, ZIP archiv a úklid citlivých dat podle zákona.',
        chips: ['Potvrzení o účasti', 'Úklid po 6 měs.', 'Archiv v ZIPu'],
      },
    ],
  },

  parents: {
    id: 'rodice',
    eyebrow: '02 / Pro rodiče',
    title: 'Rodiče to zvládnou z gauče',
    note: 'Místo je jejich ve chvíli, kdy přihlášku odešlou. Poslední místo nikdy nedostanou dvě rodiny.',
    aside:
      'Přihlašuje se někdo radši po telefonu nebo na papíře? Přihlášku za něj zapíšete v administraci a v přehledu bude stejně jako ostatní.',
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
      'Platby kartou se zapíšou samy. Převod zapíšete dvěma kliknutími a u příspěvku od zaměstnavatele rozdělíte platbu mezi rodiče a firmu.',
      'Komu se blíží splatnost, tomu pošlete připomínku všem najednou - a po zaplacení nebo táboře dostane rodič potvrzení pro pojišťovnu.',
    ],
    screenLabel: 'Ukázka: seznam přihlášek s platbami a tlačítkem Připomenout',
  },

  consents: {
    eyebrow: '04 / Souhlasy, které obstojí',
    title: 'Souhlas není zaškrtávací políčko',
    items: [
      'Rodič odpoví na každou položku zvlášť. S focením na web ne, s ošetřením ano.',
      'Podepsáno online, PDF s podpisem máte vy i rodič. Elektronický podpis podle evropského nařízení eIDAS (č. 910/2014).',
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
      'Formulář si poskládáte sám: co nepotřebujete, vypnete, co vám chybí, přidáte.',
      'Máte vlastní web? Přes API klíče a dokumentované REST API na něj napojíte turnusy, přihlášku i platby kartou přímo pod vaší doménou.',
    ],
    phonesLabel: 'Ukázka: přihlašovací stránky tří táborů, každá v barvách svého tábora',
  },

  team: {
    title: 'Celý tým, každý to své',
    lead: 'Kolegy pozvete e-mailem, vyberete hotovou roli nebo každému nastavíte, kam smí. Zvlášť vedete i evidenci vedoucích s kontrolou výpisů.',
    roles: [
      {
        role: 'Hlavní vedoucí',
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
        note: 'Zdravotní údaje vidí jen on. Ostatní členové týmu se k nim nedostanou.',
        summary: 'Zdravotní listy, deník a klíšťata vidí jen on',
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

  roadmap: {
    id: 'moduly',
    eyebrow: '06 / Na tábor i po něm',
    title: 'Připraveno na celou sezónu',
    lead: 'Každý modul zapínáte pro svůj tábor podle potřeby - od zdravotního listu přes oddíly až po táborovou poštu a čistý stůl po návratu.',
    items: [
      {
        when: 'Zdraví',
        title: 'Zdravotní list, deník a klíšťata',
        text: 'Rodiče vyplní alergie, diety, léky i přílohy předem. Na táboře zdravotník zapisuje zásahy do šifrovaného deníku v mobilu a klíšťata přímo do mapy těla.',
        current: true,
      },
      {
        when: 'Provoz',
        title: 'Oddíly, vedoucí a tisky',
        text: 'Děti rozdělíte do oddílů s hlídáním kamarádů a věku, u vedoucích ohlídáte výpis z rejstříku (2027) a jedním kliknutím vytisknete nástupní listinu, karty oddílů i rozpis léků.',
        current: true,
      },
      {
        when: 'Pro rodiny',
        title: 'Táborová pošta a potvrzení',
        text: 'Rodiče i prarodiče píšou dětem dopisy s fotkou, vy je vytisknete po dvou A5 na list. V portálu čeká předvyplněný posudek, bezinfekčnost i potvrzení pro pojišťovnu.',
        current: true,
      },
      {
        when: 'Po sezóně & API',
        title: 'Úklid dat, ZIP archiv i vlastní web',
        text: 'Po zákonné 6měsíční lhůtě citlivá data uklidíte jedním krokem a kdykoli stáhnete celý archiv v ZIPu. Máte vlastní web? Napojíte ho přes veřejné REST API.',
        current: true,
      },
    ],
    allLink: { label: 'Podívat se na všechny funkce', href: '/co-umi' } satisfies Cta,
    missing: {
      title: 'Něco vám tu chybí?',
      text: 'Campie vzniká spolu s tábory, které ho používají. Napište nám, co by vám na táboře ušetřilo nejvíc práce.',
      cta: { label: 'Napsat, co chybí', href: '/kontakt' } satisfies Cta,
    },
  },

  pricing: {
    id: 'cenik',
    eyebrow: '07 / Ceník',
    title: 'Jednoduchá cena, žádná malá písmenka',
    lead: 'Platíte jen za děti, které se opravdu přihlásí. Malé tábory neplatí nic.',
    tiers: [
      {
        name: 'Vyzkoušení',
        badge: null,
        price: formatCzk(0),
        unit: null,
        text: 'Založte si tábor, nastavte přihlášku a vyzkoušejte ji. Když chcete, nastavím ji s vámi.',
        featured: false,
      },
      {
        name: `Do ${pricingConfig.freeParticipants} dětí`,
        badge: 'Zdarma',
        price: formatCzk(0),
        unit: 'za sezónu',
        text: `Malý oddíl nebo první sezóna? Do ${pricingConfig.freeParticipants} přihlášených dětí za sezónu je Campie zdarma.`,
        featured: false,
      },
      {
        name: `Od ${pricingConfig.freeParticipants} dětí`,
        badge: 'Bez provizí',
        price: formatCzk(pricingConfig.pricePerParticipant),
        unit: 'za přihlášku',
        text: `Za každé přihlášené dítě nad ${pricingConfig.freeParticipants}. Tábor se 100 dětmi zaplatí ${formatCzk(seasonPrice(100))} za celou sezónu.`,
        featured: true,
      },
    ],
    examples: {
      label: 'Kolik zaplatí tábor za celou sezónu',
      items: [25, 60, 100, 150].map((children) => ({
        children: `${children} dětí`,
        price: formatCzk(seasonPrice(children)),
      })),
    },
    note: 'Platí tábor, nikdy rodiče. Z plateb rodičů si nebereme žádné procento, peníze jdou rovnou na váš účet. Fakturaci domluvíme s každým táborem individuálně. Nejsme plátci DPH, ceny jsou konečné.',
    primary: { label: 'Založit tábor zdarma', href: 'app:/registrace-organizace' } satisfies Cta,
    secondary: { label: 'Nastavit to se mnou', href: '/kontakt' } satisfies Cta,
  },

  testimonials: {
    id: 'tabory',
    eyebrow: '08 / Odkud Campie je',
    title: 'Napsal jsem ho pro vlastní tábor',
    lead: `Campie vyrostlo z přihláškového systému, který jsem napsal pro [letní dětský tábor Domino u Plzně](${site.origin.url}), kde jsem hlavní vedoucí. První sezónu si prošel ostrým provozem na Dominu a teď už náš tábor běží přímo na Campie - i proto jsou pro mě bezpečnost a stabilita klíčové. Teď ho otevírám dalším táborům.`,
    items: [
      {
        quote:
          'Campie nám před táborem ušetřilo desítky hodin se správou přihlášek a komunikací s rodiči. Během tábora jsem se jako hlavní vedoucí mohl naplno věnovat dětem a programu a neřešit, kdo co nezaplatil a komu chybí jaký papír.',
        name: 'David Stráňava',
        role: `autor Campie a hlavní vedoucí, [${site.origin.name}](${site.origin.url})`,
      },
    ],
  },

  dataSafety: {
    title: 'Data dětí jsou v bezpečí',
    link: { label: 'Více o bezpečnosti a datech', href: '/bezpecnost' } satisfies Cta,
    points: [
      'Vidí je jen váš tým. Každému nastavíte, kam smí. Zdravotní údaje jen tomu, kdo je potřebuje.',
      'Zdravotní listy, deník, rodná čísla, táborová pošta i všechny nahrané dokumenty jsou šifrované. Ani my se k datům vašich dětí bez vašeho svolení nepodíváme.',
      'Zdrojový kód je veřejný. Kdokoli si může ověřit, jak s daty zacházíme.',
      `Na datech nevyděláváme. Živí nás poplatek ${formatCzk(pricingConfig.pricePerParticipant)} za přihlášku od táborů nad ${pricingConfig.freeParticipants} dětí, ne reklama ani prodej údajů. Smlouva o zpracování nám jejich prodej i jiné použití výslovně zakazuje.`,
    ],
  },

  faq: {
    id: 'otazky',
    eyebrow: '09 / Časté otázky',
    title: 'Na co se vedoucí ptají',
    items: faq,
  },
} as const;
