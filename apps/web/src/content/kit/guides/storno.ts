import { at, par } from '../cite.ts';
import type { Guide } from '../types.ts';

export const storno = {
  slug: 'storno-a-odhlaseni-ditete',
  nav: 'Storno a odhlášení dítěte',
  title: 'Rodič odhlašuje dítě: storno a vrácení peněz',
  seoTitle: 'Storno podmínky tábora: kolik vrátit, když dítě nepojede (2027)',
  description:
    'Rodič ruší přihlášku na tábor. Kdy musíte vrátit peníze, jestli platí 14 dnů na odstoupení, co napsat do storno podmínek a co když tábor zrušíte vy.',
  lead: 'Kolik peněz vrátit, neurčuje u běžného tábora žádná tabulka v zákoně. Rozhodují podmínky, které rodič viděl před odesláním přihlášky.',
  summary: 'Kdy vracet peníze a co napsat do storno podmínek.',
  brief: [
    {
      text: 'Právo odstoupit do 14 dnů bez důvodu se na tábor s pevným termínem **nevztahuje**.',
      section: 'ctrnact-dnu',
    },
    {
      text: 'Storno podmínky si určujete sami, jen nesmějí být nepřiměřené. Ukažte je rodiči **dřív, než přihlášku odešle**.',
      section: 'storno-podminky',
    },
    { text: 'Zvláštní pravidlo pro nemoc dítěte zákon nemá. Napište si vlastní.', section: 'nemoc' },
    { text: 'Když tábor zrušíte vy, počítejte s tím, že peníze vrátíte.', section: 'rusi-poradatel' },
    { text: 'Prodáváte tábor jako zájezd? Platí **přísnější pravidla**.', section: 'zajezd' },
  ],
  sections: [
    {
      id: 'ctrnact-dnu',
      title: 'Čtrnáct dnů na rozmyšlenou',
      facts: [
        {
          text: 'U smluv uzavřených na dálku má spotřebitel obvykle 14 dnů na odstoupení. Zákon z toho ale vyjímá ubytování, stravování a využití volného času, **pokud se má plnit v určeném termínu**.',
          basis: 'law',
          cites: [par('oz', '1829', '1'), { source: 'oz', at: '§ 1837 písm. j)', anchor: 'p1837-1-j' }],
          quote:
            'o ubytování, přepravě zboží, nájmu dopravního prostředku, stravování nebo využití volného času, pokud má být podle smlouvy plněno k určitému datu nebo v určitém období',
          smallToo: true,
        },
        {
          text: 'Uzavíráte-li smlouvu na dálku jako podnikatel a tábor není zájezd, musíte rodiči předem sdělit, že právo odstoupit do 14 dnů nemá.',
          basis: 'law',
          cites: [{ source: 'oz', at: '§ 1840 písm. l)', anchor: 'p1840-1-l' }, par('oz', '1820', '1', 'l')],
          smallToo: true,
        },
        {
          text: 'Pravidla na ochranu spotřebitele platí, když smlouvu s rodičem uzavírá podnikatel. Pro ten účel se za podnikatele považuje i ten, kdo uzavírá smlouvy související s vlastní obchodní, výrobní nebo obdobnou činností.',
          basis: 'law',
          cites: [par('oz', '1810'), par('oz', '420', '2')],
          smallToo: true,
        },
        {
          text: 'Tábor má pevný termín a skládá se právě z těchto služeb. Ani spolek by ale neměl spoléhat na to, že se ho pravidla na ochranu spotřebitele netýkají. Napište rodičům k přihlášce, že čtrnáctidenní lhůta neplatí a že se odhlášení řídí vašimi storno podmínkami.',
          basis: 'advice',
          cites: [
            { source: 'oz', at: '§ 1837 písm. j)', anchor: 'p1837-1-j' },
            par('oz', '420', '2'),
            par('oz', '1810'),
          ],
          smallToo: true,
        },
      ],
    },
    {
      id: 'storno-podminky',
      title: 'Storno podmínky',
      facts: [
        {
          text: 'Od smlouvy lze odstoupit, jen když si to strany ujednají, nebo když to stanoví zákon.',
          basis: 'law',
          cites: [par('oz', '2001')],
          quote: 'Od smlouvy lze odstoupit, ujednají-li si to strany, nebo stanoví-li tak zákon.',
          smallToo: true,
        },
        {
          text: 'Podle poradny České rady dětí a mládeže nemá pořadatel obecně povinnost peníze vrátit, pokud ji nepřevzal ve smlouvě nebo ve svých podmínkách. Podmínky si stanoví sám a **je jimi vázán**. Radí je mít a zveřejnit.',
          basis: 'practice',
          cites: [at('crdmStorno')],
          smallToo: true,
        },
        {
          text: 'Storno podmínky se stanou součástí smlouvy, když je **připojíte k nabídce** nebo když je rodič zná. Ukažte mu je proto dřív, než přihlášku odešle.',
          basis: 'law',
          cites: [par('oz', '1751', '1')],
          quote:
            'Část obsahu smlouvy lze určit odkazem na obchodní podmínky, které navrhovatel připojí k nabídce nebo které jsou stranám známy.',
          smallToo: true,
        },
        {
          text: 'Podnikatel rodiče nemůže vázat podmínkou, se kterou se před uzavřením smlouvy nemohl seznámit. Takové ujednání je zneužívající.',
          basis: 'law',
          cites: [par('oz', '1814', '1', 'f')],
          quote:
            'zavazují spotřebitele neodvolatelně k plnění za podmínek, s nimiž neměl možnost seznámit se před uzavřením smlouvy',
          smallToo: true,
        },
        {
          text: 'Stejně tak je vůči spotřebiteli zneužívající nepřiměřená sankce za porušení povinnosti.',
          basis: 'law',
          cites: [par('oz', '1814', '1', 'l')],
          smallToo: true,
        },
        {
          text: 'Napište do nich, jak se dítě odhlašuje, kolik vracíte podle počtu dnů do tábora, co když je nemocné, jestli smí jet náhradník a do kdy peníze pošlete. Částky odvoďte od toho, co vás volné místo opravdu stojí.',
          basis: 'advice',
          cites: [par('oz', '2001'), par('oz', '1813', '1')],
          smallToo: true,
        },
      ],
    },
    {
      id: 'nemoc',
      title: 'Nemoc a náhradník',
      facts: [
        {
          text: 'Občanský zákoník nemá pro nemoc dítěte před táborem žádné zvláštní pravidlo. Odstoupit jde jen podle ujednání nebo z důvodů, které stanoví zákon.',
          basis: 'law',
          cites: [par('oz', '2001'), par('oz', '2002', '1')],
          smallToo: true,
        },
        {
          text: 'Poradna České rady dětí a mládeže popisuje běžnou praxi: čím dřív rodič dítě odhlásí, tím víc dostane zpět, a přihlíží se k důvodu, třeba k nemoci. I nad rámec podmínek můžete být vstřícní.',
          basis: 'practice',
          cites: [at('crdmStorno')],
          smallToo: true,
        },
        {
          text: 'Nejméně sporů nadělá jednoduché pravidlo: při doložené nemoci strhnete jen to, co už jste za dítě zaplatili, a když místo obsadí náhradník, vrátíte všechno.',
          basis: 'advice',
          cites: [par('oz', '1813', '1')],
          smallToo: true,
        },
      ],
    },
    {
      id: 'rusi-poradatel',
      title: 'Když tábor zrušíte vy',
      facts: [
        {
          text: 'Podle poradny České rady dětí a mládeže se účastník může vrácení peněz úspěšně domáhat, když jsou důvody na straně pořadatele.',
          basis: 'practice',
          cites: [at('crdmStorno')],
          smallToo: true,
        },
        {
          text: 'Když tábor zruší z vlastní vůle podnikatel, nemůže se opřít o podmínku, že si nechá peníze za to, co ještě neposkytl. Takové ujednání je zneužívající.',
          basis: 'law',
          cites: [par('oz', '1814', '1', 'e')],
          quote:
            'umožňují, aby si podnikatel v případě, že ze své vůle ukončí závazek, ponechal peněžitá plnění uhrazená za plnění, které dosud neposkytl',
          smallToo: true,
        },
        {
          text: 'Napište do podmínek i to, při jakém počtu dětí tábor zrušíte, do kdy to rodičům oznámíte a kdy jim vrátíte peníze.',
          basis: 'advice',
          cites: [par('oz', '2001')],
          smallToo: true,
        },
      ],
    },
    {
      id: 'zajezd',
      title: 'Když je tábor zájezd',
      intro: 'Týká se hlavně firem a živnostníků, kteří prodávají pobyt s programem.',
      facts: [
        {
          text: 'Od smlouvy o zájezdu může zákazník před začátkem odstoupit **vždy**. Odstupné musí být přiměřené době do začátku, ušetřeným nákladům a tomu, co vydělá náhradní prodej místa.',
          basis: 'law',
          cites: [par('oz', '2533', '1'), par('oz', '2533', '2')],
          quote: 'Je-li ujednáno odstupné, musí být jeho výše přiměřená.',
          smallToo: true,
        },
        {
          text: 'Zákazník smí místo sebe poslat **náhradníka**, který splňuje podmínky účasti. Stačí, když vám to aspoň 7 dnů před začátkem oznámí, klidně e-mailem, a přiloží prohlášení náhradníka, že se smlouvou souhlasí a podmínky splní.',
          basis: 'law',
          cites: [par('oz', '2532', '1'), par('oz', '2532', '2')],
          smallToo: true,
        },
        {
          text: 'Pro málo přihlášených smí pořadatel zájezd zrušit, jen když smlouva určuje nejnižší počet i lhůtu pro oznámení. U cest delších než šest dní nesmí být kratší než 20 dní před začátkem, u cest na dva až šest dní 7 dní.',
          basis: 'law',
          cites: [par('oz', '2536', '1')],
          smallToo: true,
        },
        {
          text: 'Zrušíte-li zájezd pro málo přihlášených nebo kvůli nevyhnutelným a mimořádným okolnostem, vrátíte zákazníkovi **všechno, co zaplatil**.',
          basis: 'law',
          cites: [par('oz', '2536', '2')],
          smallToo: true,
        },
        {
          text: 'Peníze vracíte bez zbytečného odkladu, nejpozději do 14 dnů po ukončení závazku. Odstupné si z nich odečtete, jen když odstoupil zákazník.',
          basis: 'law',
          cites: [par('oz', '2536a'), par('oz', '2533', '1')],
          smallToo: true,
        },
      ],
    },
  ],
  related: {
    guides: ['komercni-tabor-a-zajezd', 'odpovednost-a-pojisteni', 'osobni-udaje-a-fotografie'],
    documents: ['prihlaska-na-tabor'],
  },
  verified: '2027-01-02',
} as const satisfies Guide;
