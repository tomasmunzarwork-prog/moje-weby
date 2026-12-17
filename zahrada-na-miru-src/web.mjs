// Po aktivaci vlastní domény nastavte spusteno na true a spusťte node zahrada-na-miru-src/vytvorit.mjs.
export const spusteno = false;
export const domena = 'https://vsekolemzahrady.cz';
export const nahled = 'https://zahrada-na-miru.pages.dev';

// Jen ověřené zakázky se souhlasem ke zveřejnění. Cesty jsou relativní k assets/.
// Položka: { sluzba, obec, popis, pred: { soubor, alt }, po: { soubor, alt } }
// sluzba = id ze sluzby.mjs. Fotka pred a vlastnost nahled u každé fotky jsou nepovinné.
export const zakazky = [];
