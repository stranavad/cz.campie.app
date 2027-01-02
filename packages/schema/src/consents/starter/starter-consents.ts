import type { ConsentContent, ConsentItem } from '../consent/consent.resource.ts';

// A ready Consent an admin starts from instead of a blank page: content without item ids or a PDF,
// which the editor adds when it opens the starter as a new, unsaved Consent.
export interface StarterConsent extends Omit<ConsentContent, 'items' | 'fileId'> {
  readonly key: string;
  readonly items: readonly Omit<ConsentItem, 'id'>[];
}

// Derived from Tábor Domino's GDPR and operational consents, published under the repository's licence
// with the permission recorded in docs/issues/52-starter-consents.md. Kept in line with the website's
// document templates (apps/web/src/content/kit/documents), which cite the law behind each item. The
// texts name no camp, place or organiser and never insert the camp's data, so nothing needs declining;
// the Organisation's legal identity comes with the signed PDF.
export const STARTER_CONSENTS = [
  {
    key: 'gdpr',
    title: 'Souhlas se zpracováním osobních údajů',
    introduction:
      'Souhlas podle čl. 6 odst. 1 písm. a) a čl. 7 nařízení Evropského parlamentu a Rady (EU) 2016/679 (GDPR). ' +
      'Souhlas je dobrovolný, každou položku můžete udělit samostatně a kdykoli ji odvolat. Údaje nezbytné ' +
      'pro organizaci pobytu zpracováváme bez souhlasu na základě smlouvy a zákonných povinností - podrobnosti ' +
      'najdete v informacích pořadatele o zpracování osobních údajů.\n\n' +
      'Každý způsob využití fotografií a videí z tábora i uvedení jména dítěte má vlastní bod. Účast dítěte na ' +
      'táboře na žádném z nich nezávisí.',
    withdrawable: true,
    items: [
      {
        kind: 'yes_no',
        text:
          'Sdílení fotografií a videí v uzavřené skupině pro rodiče\n' +
          'Účel: průběžná dokumentace pobytu pro rodiče účastníků tábora.\n' +
          'Kde: uzavřená online skupina nebo úložiště přístupné pouze schváleným členům - rodičům účastníků ' +
          'daného ročníku.\n' +
          'Doba uchování: nejdéle 1 rok od skončení tábora.',
      },
      {
        kind: 'yes_no',
        text:
          'Fotografie a videa na webu pořadatele\n' +
          'Účel: propagace činnosti pořadatele a získávání nových účastníků.\n' +
          'Kde: webové stránky pořadatele.\n' +
          'Doba uchování: nejdéle 3 roky od pořízení; poté budou fotografie a videa z webu odstraněny.',
      },
      {
        kind: 'yes_no',
        text:
          'Fotografie a videa na sociálních sítích pořadatele\n' +
          'Účel: propagace činnosti pořadatele a získávání nových účastníků.\n' +
          'Kde: veřejné profily pořadatele na sociálních sítích.\n' +
          'Doba uchování: nejdéle 3 roky od pořízení; poté budou fotografie a videa z profilů odstraněny.',
      },
      {
        kind: 'yes_no',
        text:
          'Předání fotografií a videí tisku a partnerům\n' +
          'Účel: spolupráce s tiskem, místními médii nebo partnerskými organizacemi (články, reportáže, ' +
          'propagační materiály).\n' +
          'Kde: tisk, online zpravodajství, propagační materiály partnerů, vždy ve spojení s činností pořadatele.\n' +
          'Doba uchování: po dobu spolupráce, nejdéle 3 roky od pořízení.',
      },
      {
        kind: 'yes_no',
        text:
          'Uvedení jména a příjmení dítěte na diplomech a ve výsledcích her a soutěží\n' +
          'Účel: předání ocenění dítěti a zveřejnění výsledků táborových soutěží.\n' +
          'Kde: diplomy předané dítěti; výsledky v uzavřené skupině pro rodiče.\n' +
          'Doba uchování: výsledky ve skupině nejdéle 1 rok od skončení tábora; diplom si dítě odnáší.',
      },
      {
        kind: 'information',
        text:
          'Vaše práva\n' +
          'Souhlas můžete kdykoli odvolat v portálu pro rodiče, e-mailem pořadateli nebo písemně na adresu jeho ' +
          'sídla. Odvolání souhlasu nemá vliv na zákonnost zpracování provedeného před odvoláním.\n' +
          'Máte právo na přístup ke svým údajům, jejich opravu, výmaz, omezení zpracování a přenositelnost a ' +
          'právo podat stížnost u Úřadu pro ochranu osobních údajů (uoou.gov.cz).',
      },
    ],
  },
  {
    key: 'operational',
    title: 'Provozní souhlasy',
    introduction:
      'Souhlasy s aktivitami dítěte a s péčí o jeho zdraví během tábora. Každý bod můžete udělit nebo odmítnout ' +
      'zvlášť. Odmítnutí nemá vliv na možnost účasti dítěte na táboře, jen na rozsah dané aktivity. Závěrečné ' +
      'prohlášení o zdravotních údajích je podmínkou účasti.\n\n' +
      'Když si některý bod rozmyslíte, podepište souhlasy znovu s novou odpovědí.',
    withdrawable: true,
    items: [
      {
        kind: 'yes_no',
        text:
          'Účast na noční hře\n' +
          'Noční táborová hra v areálu tábora a v jeho blízkém okolí, organizovaná pod dohledem vedoucích.',
      },
      {
        kind: 'yes_no',
        text:
          'Samostatný pohyb dítěte během výletů\n' +
          'Pohyb bez přímého dohledu vedoucího, po vymezenou dobu, ve vymezeném prostoru a ve skupině nejméně tří ' +
          'dětí.',
      },
      {
        kind: 'yes_no',
        text:
          'Podání volně prodejných léků\n' +
          'Zdravotník tábora může dítěti při běžných obtížích (například bolest hlavy, zvýšená teplota, bolest v ' +
          'krku, nevolnost nebo štípnutí hmyzem) podat volně prodejné léky z táborové lékárničky.',
      },
      {
        kind: 'yes_no',
        text:
          'Doprovod k lékaři\n' +
          'Určuji vedoucího tábora, zdravotníka nebo jinou zletilou osobu pověřenou pořadatelem jako osobu, která ' +
          'může dítě doprovodit k lékaři a být přítomna při poskytování zdravotních služeb. Souhlasím, aby jí lékař ' +
          'sdělil informace potřebné pro péči o dítě po dobu pobytu.',
      },
      {
        kind: 'yes_no',
        text:
          'Převoz osobním automobilem\n' +
          'K lékaři nebo v jiném nutném případě může dítě převézt osobním automobilem osoba pověřená pořadatelem, ' +
          'v autosedačce nebo na podsedáku, pokud to výška a hmotnost dítěte vyžadují.',
      },
      {
        kind: 'yes_no',
        text: 'Společné ubytování chlapců a dívek\nDítě může být ubytováno společně s dětmi opačného pohlaví.',
      },
      {
        kind: 'information',
        text:
          'Ošetření dítěte\n' +
          'O ošetření dítěte vás pořadatel bez zbytečného odkladu informuje. Pokud vás u neodkladné nebo akutní péče ' +
          'nebude možné včas zastihnout, rozhodne o jejím poskytnutí ošetřující zdravotnický pracovník (§ 35 odst. 3 ' +
          'zákona č. 372/2011 Sb., o zdravotních službách).',
      },
      {
        kind: 'must_agree',
        text:
          'Prohlašuji, že zdravotní údaje o dítěti, které jsem pořadateli předal/a, odpovídají skutečnosti ke dni ' +
          'nástupu dítěte na tábor a jsou úplné. Jsem si vědom/a, že zatajení důležitých okolností o zdravotním ' +
          'stavu dítěte může ohrozit zdraví dítěte i ostatních účastníků a může vést k vyloučení z tábora.',
      },
    ],
  },
] as const satisfies readonly StarterConsent[];
