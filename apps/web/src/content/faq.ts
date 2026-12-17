import { formatCzk, pricing } from './pricing.ts';
import type { FaqItem } from './types.ts';

// "Časté otázky" on the home page, also published as the FAQPage in its JSON-LD.
export const faq = [
  {
    question: 'Kolik to stojí?',
    answer: `Vyzkoušení a tábory do ${pricing.freeParticipants} dětí za sezónu jsou zdarma. Od ${pricing.freeParticipants} dětí stojí Campie ${formatCzk(pricing.pricePerParticipant)} za každou další přihlášku. Platí tábor, ne rodiče, a fakturaci domluvíme individuálně. [Ceník](/#cenik)`,
  },
  {
    question: 'Musíme mít platební bránu?',
    answer: 'Ne. Převod s QR kódem funguje vždy. Platby kartou zapnete, pokud máte vlastní bránu Comgate.',
  },
  {
    question: 'Jak dlouho trvá nastavení?',
    answer:
      'Typický tábor to zvládne za odpoledne. Průvodce vás provede krok za krokem, začnete z hotové přihlášky a zapnete jen moduly, které potřebujete.',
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
      'Ano. Přes vlastní API klíče a dokumentované REST API na svůj web napojíte turnusy, přihlášku i platby kartou, nebo si necháte připravit nový web v sekci [Weby pro tábory](/weby-pro-tabory).',
  },
  {
    question: 'Kde jsou data dětí a kdo je vidí?',
    answer:
      'Jen vy a lidé, které pozvete. Citlivé údaje jsou šifrované. Podrobnosti na stránce [Bezpečnost a data](/bezpecnost).',
  },
  {
    question: 'Můžeme od Campie odejít?',
    answer:
      'Kdykoli. Vlastník si stáhne úplný export celé organizace v ZIP archivu - všechny tabulky v Excelu i všechna PDF a nahrané dokumenty.',
  },
  {
    question: 'Umíte náhradníky?',
    answer: 'Zatím ne. Plný turnus se zavře a další dítě můžete přidat ručně.',
  },
] as const satisfies readonly FaqItem[];
