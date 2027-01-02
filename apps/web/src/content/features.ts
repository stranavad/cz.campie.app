import type { Feature, Inline, PageHero } from './types.ts';

export type FeatureGroupKind = 'setup' | 'parents' | 'season' | 'camp' | 'after';

// "Co umí": everything Campie does today, in five groups following the camp year.
export const features = {
  hero: {
    eyebrow: 'Co umí',
    title: 'Od první přihlášky po úklid po sezóně',
    lead: 'Všechno, co Campie umí dnes - od nastavení tábora a plateb přes zdravotní list, oddíly a táborovou poštu až po úklid dat po turnusu.',
  } satisfies PageHero,

  groups: [
    {
      title: 'Než otevřete přihlášky',
      lead: 'Průvodce vás provede krok za krokem. Moduly zapínáte podle toho, co váš tábor používá.',
      // The one sentence that leads from the product to Weby pro tábory.
      bridge: 'Chcete přihlášky přímo na vlastním webu? Campie má veřejné API i [Weby pro tábory](/weby-pro-tabory).',
      illustration: {
        kind: 'setup',
        label: 'Ilustrace: výběr barvy tábora a pole přihlášky, která jde zapnout a vypnout',
      },
      items: [
        {
          title: 'Průvodce nastavením a moduly',
          text: 'Průvodce vás provede od založení po zveřejnění. Souhlasy, dokumenty, zdravotní list, oddíly, vedoucí, fakturaci firmě i táborovou poštu zapínáte pro každý tábor zvlášť - vypnutý modul nic nesmaže.',
        },
        {
          title: 'Vlastní adresa, vzhled i napojení na váš web',
          text: 'Přihlašování běží na `vastabor.campie.cz` s vaším logem, barvou, popisem a fotkou. Čitelné barvy textu se vyberou samy. Máte vlastní web? Přes **API klíče a dokumentované REST API** na něj napojíte turnusy, přihlášku i platby kartou.',
        },
        {
          title: 'Tábory a turnusy',
          text: 'Každý turnus má svůj termín, místo, kapacitu, věkové hranice, začátek a konec přihlašování a vlastní ceník.',
        },
        {
          title: 'Přihláška podle vás',
          text: 'Začnete z hotové přihlášky. Pojišťovnu, tričko, dopravu, kamaráda nebo rodné číslo vypnete, necháte nepovinné, nebo povinné. **Přidáte vlastní otázky.** Změny během sezóny se nedotknou přihlášek, které už přišly.',
        },
        {
          title: 'Ceny, slevy a fakturace firmě',
          text: 'Základní cena, cena za včasnou přihlášku, záloha a doplatek, sleva na sourozence, slevové kódy, příplatky za autobus nebo tričko, ověřované slevy i volitelná žádost o fakturu pro zaměstnavatele.',
        },
        {
          title: 'Vlastní prohlášení a texty e-mailů',
          text: 'Vaše podmínky, storno podmínky a informace o zpracování osobních údajů s odkazem nebo PDF. U každého e-mailu upravíte předmět i text, můžete ho vypnout a nejdřív si ho poslat na zkoušku.',
        },
        {
          title: 'Tým, role a oprávnění',
          text: 'Kolegy pozvete e-mailem a vyberete hotovou roli, nebo každému nastavíte nic, čtení, nebo zápis pro přihlášky, nastavení tábora, zdraví, oddíly a vedoucí. Zdravotník, oddílový vedoucí i hospodář vidí jen to svoje.',
        },
      ],
    },
    {
      title: 'Pro rodiče',
      lead: 'Všechno vyřídí z mobilu, bez hesla - před táborem i během něj.',
      illustration: { kind: 'parents', label: 'Ilustrace: záloha zaplacená QR kódem a podepsaný souhlas' },
      items: [
        {
          title: 'Přihláška z mobilu a jisté místo',
          text: 'Vyberou turnus, přidají sourozence do jedné přihlášky a cena se přepočítá s každou slevou a příplatkem. Místo je obsazené ve chvíli odeslání - poslední místo nikdy nedostanou dvě rodiny.',
        },
        {
          title: 'Kartou, QR kódem i přes zaměstnavatele',
          text: 'Přihláška v PDF, pokyny k platbě a QR kód přijdou e-mailem hned. Převod funguje vždy, kartou přes vlastní bránu Comgate. Když část platí zaměstnavatel, rodič požádá o fakturu a QR kód počítá jen s jeho podílem.',
        },
        {
          title: 'Portál bez hesla a seznam úkolů',
          text: 'Přihlášení odkazem z e-mailu. Oba rodiče mají stejná práva, tábor může přidat i e-mail babičky nebo dědy. U každého dítěte vidí přesně, co zbývá: platba, souhlasy, zdravotní list i dokumenty.',
        },
        {
          title: 'Souhlasy online',
          text: 'Přečtou, na jednotlivé body (třeba focení) odpoví ano nebo ne, podepíšou jménem a místem a podepsané PDF dostanou e-mailem. Později můžou souhlas odvolat nebo podepsat znovu.',
        },
        {
          title: 'Zdravotní list online',
          text: 'Vyplní alergie, diety, užívané léky s dávkováním, kontakt na lékaře a přiloží lékařské zprávy. Rozpracovaný list si uloží a upravovat ho můžou až do začátku turnusu.',
        },
        {
          title: 'Dokumenty a předvyplněná PDF',
          text: 'Stáhnou si propozice i předvyplněný **posudek od lékaře**, **bezinfekčnost**, **potvrzení o přihlášení** a po táboře **potvrzení o účasti** pro pojišťovnu či zaměstnavatele. Skeny nahrají z mobilu a vidí, jestli byly schváleny, nebo vráceny.',
        },
        {
          title: 'Na táboře: táborová pošta a sdílené zprávy',
          text: 'Během turnusu se portál přepne do táborového režimu. Rodiče i příbuzní přes sdílený odkaz můžou dítěti napsat dopis s fotkou a rodiče uvidí zprávy, které jim zdravotník sdílí.',
        },
      ],
    },
    {
      title: 'Během sezóny',
      lead: 'Přehled o dětech, penězích, papírech a komunikaci s rodiči.',
      illustration: { kind: 'season', label: 'Ilustrace: přehled turnusu, obsazená místa, platby a souhlasy' },
      items: [
        {
          title: 'Přehled turnusu a seznam dětí',
          text: 'Obsazená místa proti kapacitě, kolik peněz čekáte, kolik přišlo a kolik chybí. Hledání podle dítěte, rodiče, e-mailu nebo variabilního symbolu a filtry na platby, souhlasy, dokumenty, faktury i zdravotní list.',
        },
        {
          title: 'Detail přihlášky a ruční zápis',
          text: 'Všechno o jedné rodině na jedné obrazovce: odpovědi, rozpis ceny, platby, faktura, souhlasy, dokumenty a historie změn. Telefonické a papírové přihlášky založíte ručně, rodinu přesunete na jiný turnus nebo dítě odhlásíte.',
        },
        {
          title: 'Platby a žádosti o fakturu',
          text: 'Platby kartou se zapíšou samy, převody a firemní platby zapíšete ručně, vratky a slevy mají čistou historii. U žádostí o fakturu nahrajete PDF z vlastního účetnictví a rodič si ji stáhne v portálu.',
        },
        {
          title: 'Připomínky a hromadné zprávy turnusu',
          text: 'Jedním kliknutím připomenete nezaplacené zálohy nebo chybějící papíry. Pošlete i vlastní hromadnou zprávu celému turnusu nebo vybrané skupině (třeba podle nástupního místa či oddílu) s hlídáním nedoručitelných adres.',
        },
        {
          title: 'Kontrola souhlasů a dokumentů',
          text: 'Přehled, kdo podepsal, kdo souhlas odvolal a kdo co odmítl. Nahrané dokumenty schválíte, vrátíte s poznámkou e-mailem, nebo odškrtnete „odevzdáno na papíře“. Interní dokumenty rodiče nevidí.',
        },
        {
          title: 'Exporty do Excelu',
          text: 'Vyberete sloupce z vlastní přihlášky a uložíte sdílené sestavy (seznam na autobus, objednávka triček, fakturace). Zvlášť export plateb pro účetní a export vedoucích.',
        },
      ],
    },
    {
      title: 'Na táboře',
      lead: 'Všechno pro hlavní vedoucí, oddíláky i zdravotníka - v mobilu i na papíře.',
      illustration: {
        kind: 'camp',
        label: 'Ilustrace: oddíl, zdravotnický deník s klíštětem a táborová pošta k tisku',
      },
      items: [
        {
          title: 'Zdravotník a zdravotní listy',
          text: 'Samostatná sekce jen pro tým s oprávněním Zdraví. Přehled alergií, diet, léků a lékařských zpráv na jednom místě, možnost zapsat list z papíru nebo ho rodiči znovu otevřít k doplnění.',
        },
        {
          title: 'Zdravotnický deník a mapa klíšťat',
          text: 'Chronologický šifrovaný deník do mobilu: každý zásah má čas, popis, postup a podpis, úpravy ukládají historii revizí. Vybraný záznam můžete srozumitelně sdílet rodičům do portálu. Klíšťata značíte na přední a zadní mapě těla s číslováním na dítě.',
        },
        {
          title: 'Oddíly a kamarádi',
          text: 'Rozdělení dětí do oddílů přetažením na počítači i výběrem na mobilu. Vidíte věk v den nástupu, věkový rozptyl, poměr kluků a holek, vazby kamarádů i přiřazené vedoucí.',
        },
        {
          title: 'Evidence vedoucích a výpis 2027',
          text: 'Seznam vedoucích oddělený od přihlašovacích účtů, přiřazení na turnusy a oddíly, šifrované dokumenty a kontrola platnosti **výpisu z rejstříku trestů pro práci s dětmi (2027)**. Stačí zapsat datum vydání, sken ukládat nemusíte. Včetně přenosu mezi turnusy a exportu pro KHS.',
        },
        {
          title: 'Táborová pošta',
          text: 'Rodiče i prarodiče přes sdílený odkaz píšou dopisy na zvolený den turnusu s hlídáním denního limitu. V administraci vidíte, které děti ještě dopis nedostaly, dopisy projdete a vytisknete hromadně po dvou A5 na list A4 včetně fotek na zadní straně.',
        },
        {
          title: 'Tiskové sestavy jedním kliknutím',
          text: 'Nástupní listina podle nástupních míst, přehled nesouhlasů (kdo se nesmí fotit), přehled a karty oddílů, zdravotní přehled pro zdravotníka i zkrácený přehled pro vedoucí, rozpis léků, zdravotnický deník, lístek o klíšťatech i bezinfekčnost vedoucích.',
        },
      ],
    },
    {
      title: 'Po táboře a pod kontrolou',
      lead: 'Čistý stůl po sezóně, vaše data v plném exportu a dohledatelná historie.',
      illustration: {
        kind: 'after',
        label: 'Ilustrace: vystavená potvrzení o účasti, úklid dat po turnusu a stažení celého ZIP archivu',
      },
      items: [
        {
          title: 'Potvrzení o účasti hromadně',
          text: 'Jedním krokem vystavíte potvrzení o účasti pro celý turnus nebo jednotlivé dítě (s možností upravit termín i částku) - rodiče si PDF rovnou stáhnou v portálu pro pojišťovnu nebo zaměstnavatele.',
        },
        {
          title: 'Úklid dat po turnusu podle zákona',
          text: 'Táborovou poštu a případné skeny výpisů vedoucích uklidíte hned po turnusu. U zdravotních údajů a dokumentů hlídá Campie 6měsíční zákonnou lhůtu a po jejím uplynutí vám pošle připomínku, abyste je smazali jedním krokem při zachování plateb a účetnictví.',
        },
        {
          title: 'Úplný export celé organizace',
          text: 'Vlastník si po dodatečném ověření kdykoli stáhne šifrovaný ZIP archiv se všemi tabulkami v Excelu a se všemi PDF i nahranými soubory. Nejste zamčení v jednom systému.',
        },
        {
          title: 'Historie změn a dočasný přístup podpory',
          text: 'Každá změna, zobrazení zdravotních údajů, tisk i citlivý export mají záznam v historii. Přístup pro podporu povoluje vlastník jen na omezenou dobu a jen pro vybrané oblasti.',
        },
      ],
    },
  ],
} as const satisfies {
  hero: PageHero;
  groups: readonly {
    title: string;
    lead: string;
    illustration: { kind: FeatureGroupKind; label: string };
    bridge?: Inline;
    items: readonly Feature[];
  }[];
};
