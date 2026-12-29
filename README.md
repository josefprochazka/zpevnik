# Zpěvník

Osobní zpěvník na web a do mobilu: akordy a taby, transpozice, hledání, funguje i offline.

## Jak přidat píseň
1. **V appce:** *Přidat píseň* → vlož text z webu (nebo obrázek či soubor TXT) → *Uložit*. Appka píseň uloží jako commit do tohoto repa a asi za minutu je všude. Jednou na každém zařízení je potřeba vložit klíč, návod je v *Nastavení*.
2. **Souborem:** dej do složky `pisne/` soubor `Interpret - Název.txt` a pushni. Stačí i samotný obrázek `Interpret - Název.png`.

Složky ve `pisne/` jsou zároveň oddíly zpěvníku. Nový oddíl = nová složka:

```
pisne/Akordy/Moje písně/
pisne/Akordy/Vánoční/
pisne/Taby/
```

## Formát písně
Obyčejný text, jak se kopíruje z webu: akordy na řádku nad textem, `[Verse]` je nadpis, tabulatura zůstává tabulaturou. Umí i akordy v textu (`[Am]Ahoj`) a obrázek `![](soubor.png)`. Pozná české (H, Ami) i anglické (B, Am) značení.

## Technicky
- Čisté HTML, CSS a JavaScript bez knihoven. `node build.mjs` složí `web/` a `pisne/` do `dist/`.
- Hosting: GitHub Pages, nasazení po každém pushi do `main` (`.github/workflows/pages.yml`). V repu musí být Settings → Pages → Source: *GitHub Actions*.
- Lokálně: `node build.mjs` a pak `npx serve dist`.
- Klíč ke GitHubu je jen v prohlížeči daného zařízení, nikdy v repu.
- Repo i web jsou veřejné. Stránka webu má pro vyhledávače značku `noindex`.
- Písma Courier Prime a Alfa Slab One (licence SIL OFL).
