import { formatCzk, pricing, seasonPrice } from './pricing.ts';
import { site } from './site.ts';
import type { FaqItem } from './types.ts';

// "Časté otázky" on the home page, also published as the FAQPage in its JSON-LD.
export const faq = [
  {
    question: 'Kolik to stojí?',
    answer: `Prvních ${pricing.freeParticipants} dětí je zdarma, každé další stojí ${formatCzk(pricing.pricePerParticipant)} za sezónu. Tábor se 180 dětmi tak zaplatí ${formatCzk(seasonPrice(180))}. Dítě na dvou turnusech platíte jednou. Platí tábor, ne rodiče. [Ceník](/#cenik)`,
  },
  {
    question: 'Proč je Campie pro malé tábory zdarma? Neprodáváte data?',
    answer: `Neprodáváme a nesmíme. Za data dětí odpovídáte vy jako správce, Campie je jen zpracovatel podle čl. 28 GDPR a smí s nimi dělat jen to, co je ve smlouvě o zpracování. Vyděláváme na táborech nad ${pricing.freeParticipants} dětí, které za každé další platí ${formatCzk(pricing.pricePerParticipant)}. Malé tábory jsou zdarma, protože nás skoro nic nestojí a přinášejí doporučení. Celý zdrojový kód je [veřejný](${site.repoUrl}), takže si to může kdokoli ověřit.`,
  },
  {
    question: 'Co když Campie skončí?',
    answer:
      'Dáme vám vědět nejméně 3 měsíce předem a nikdy ne uprostřed vašeho turnusu. Všechna data si kdykoli stáhnete v ZIP archivu s tabulkami v Excelu i dokumenty. A protože je kód open source, může Campie provozovat i kdokoli jiný.',
  },
  {
    question: 'Proč ne Google Formulář a Excel?',
    answer:
      'Formulář posbírá odpovědi a tím končí. Volná místa, slevy, platby, podpisy a chybějící posudky pak hlídáte ručně. Campie to drží u jednoho dítěte pohromadě a rodičům samo ukáže, co ještě zbývá.',
  },
  {
    question: 'Musíme mít platební bránu?',
    answer:
      'Ne. Převod s QR kódem funguje vždy a přijatou platbu potvrdíte dvěma kliknutími. Platby kartou se zapíšou samy. Zapnete je, pokud máte vlastní bránu Comgate.',
  },
  {
    question: 'Jak dlouho trvá nastavení?',
    answer:
      'Typický tábor to zvládne za odpoledne. Nebo mi pošlete současnou přihlášku a do 48 hodin ji [nastavím za vás](/kontakt). Průvodce vás provede krok za krokem, začnete z hotové přihlášky a zapnete jen moduly, které potřebujete.',
  },
  {
    question: 'Máme víc turnusů a dva různé tábory. Jde to?',
    answer: 'Ano. Každý turnus má vlastní termín, kapacitu a ceník, každý tábor vlastní přihlášku i zapnuté moduly.',
  },
  {
    question: 'Co když rodič nemá e-mail nebo přinese papír?',
    answer: 'Přihlášku založíte za něj a papírový dokument nebo zdravotní list označíte jako odevzdaný na papíře.',
  },
  {
    question: 'Můžeme přihlášky napojit na vlastní web?',
    answer:
      'Ano. Nejjednodušší je dát na web odkaz na přihlášku. Kdo má programátora, napojí turnusy, přihlášku i platby kartou přes REST API. Nebo si necháte připravit nový web v sekci [Weby pro tábory](/weby-pro-tabory).',
  },
  {
    question: 'Kde jsou data dětí a kdo je vidí?',
    answer:
      'Jen vy a lidé, které pozvete. Zdravotní údaje vidí jen vlastník organizace a ti, komu to povolí. Naše podpora se k datům dostane jen s vaším dočasným povolením. Podrobnosti na stránce [Bezpečnost a data](/bezpecnost).',
  },
  {
    question: 'Můžeme od Campie odejít?',
    answer:
      'Kdykoli. Vlastník si stáhne úplný export celé organizace v ZIP archivu - všechny tabulky v Excelu i všechna PDF a nahrané dokumenty.',
  },
  {
    question: 'Umíte náhradníky?',
    answer:
      'Zatím ne, ale pořadník náhradníků máme v plánu. Do té doby se plný turnus zavře a další dítě přidáte ručně, třeba až se uvolní místo. Pokud jsou pro vás náhradníci zásadní, napište nám - podle zájmu je zařadíme dřív.',
  },
] as const satisfies readonly FaqItem[];
