import { formatCzk, pricing } from './pricing.ts';
import { site } from './site.ts';
import type { Cta, Feature, PageHero } from './types.ts';

// "Bezpečnost a data": where the data is, who sees it and what is done with it.
export const security = {
  hero: {
    eyebrow: 'Bezpečnost a data',
    title: 'Kde data jsou, kdo je vidí a co s nimi děláme',
    lead: 'Krátce a na rovinu, abyste uměli odpovědět i rodiči, který se zeptá.',
  } satisfies PageHero,

  items: [
    {
      title: 'Kde data leží',
      text: 'V Evropské unii. Server aplikace, databáze i úložiště souborů jsou v Německu. Někteří dodavatelé mají sídlo v USA, celý seznam je na stránce [Zpracování dat](app:/zpracovani-dat).',
    },
    {
      title: 'Tábory jsou oddělené',
      text: 'Data každé organizace jsou oddělená už na úrovni databáze. Jeden tábor nikdy neuvidí data druhého.',
    },
    {
      title: 'Kdo vidí zdravotní údaje',
      text: 'Jen vlastník organizace a lidé, kterým to povolí. Každé zobrazení zdravotních údajů zůstane v historii.',
    },
    {
      title: 'Šifrování',
      text: 'Každá organizace má vlastní klíč. Šifrujeme rodná čísla (pokud je sbíráte), zdravotní listy, zdravotnický deník, táborovou poštu, klíče k platební bráně i každý nahraný nebo vytvořený soubor.',
    },
    {
      title: 'My jako provozovatel',
      text: 'K datům účastníků se dostaneme jen s vaším dočasným povolením. Dává ho vlastník tábora na omezenou dobu a jen pro vybrané oblasti (zdravotní údaje jsou ve výchozím stavu vypnuté), a každý krok je vidět v historii tábora. Na rovinu: technicky bychom se k nim dostat mohli, klíče drží server aplikace. Brání nám v tom pravidla aplikace a smlouva, ne šifra.',
    },
    {
      title: 'Na čem vyděláváme',
      text: `Platí nám tábory nad ${pricing.freeParticipants} dětí, ${formatCzk(pricing.pricePerParticipant)} za každé další dítě. Údaje dětí ani rodičů neprodáváme a nepoužíváme k reklamě, smlouva o zpracování nám to zakazuje. Dostanou se k nim jen firmy, které pro nás zajišťují provoz. Jejich seznam je na stránce [Zpracování dat](app:/zpracovani-dat).`,
    },
    {
      title: 'Historie změn',
      text: 'U každé změny je vidět, kdo ji udělal a kdy. Stejně tak u každého zobrazení a tisku zdravotních údajů, exportu s citlivými údaji a přihlášky z vašeho webu.',
    },
    {
      title: 'Rodiče',
      text: 'Přihlašují se odkazem z e-mailu, který platí jen pro jeden tábor. K datům jiné rodiny se žádná rodina nedostane.',
    },
    {
      title: 'Účty týmu',
      text: 'Dvoufázové přihlášení kódem z aplikace je k dispozici a vlastník ho může nařídit všem. K plnému exportu celé organizace je vždy vyžadováno dodatečné ověření.',
    },
    {
      title: 'Mazání a úklid po turnusu',
      text: 'Na žádost rodiče vlastník trvale smaže přihlášku se všemi soubory při zachování účetního záznamu plateb. Po skončení turnusu jedním krokem uklidíte táborovou poštu a skeny výpisů vedoucích, pokud jste si je uložili (radíme je neukládat). Po uplynutí 6měsíční zákonné lhůty smažete i zdravotní údaje a dokumenty, Campie vám ji připomene e-mailem.',
    },
    {
      title: 'Osobní údaje (GDPR)',
      text: 'Tábor je správce údajů, Campie zpracovatel. Smlouvu o zpracování přijímáte při registraci. Co děláme s údaji vašeho týmu, popisují [Zásady ochrany osobních údajů](app:/ochrana-udaju).',
    },
    {
      title: 'Otevřený kód',
      text: 'Zdrojový kód Campie je veřejný od prvního dne (licence AGPL-3.0). Kdybychom skončili, může Campie provozovat kdokoli jiný.',
    },
  ],

  links: [
    { label: 'Zdrojový kód Campie', href: site.repoUrl },
    { label: 'Zeptat se na data', href: '/kontakt' },
  ],
} as const satisfies { hero: PageHero; items: readonly Feature[]; links: readonly Cta[] };
