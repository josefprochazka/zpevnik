# Zpěvník

Osobní zpěvník na web a do mobilu: akordy a taby, transpozice, kapodastr, hledání, funguje i offline.

## Jak přidat píseň
Dej do složky `pisne/` soubor `Interpret - Název.txt` (UTF-8) a pushni, asi za minutu je na webu i v mobilu. Stačí i samotný obrázek `Interpret - Název.png`.

Složky ve `pisne/` jsou zároveň oddíly zpěvníku. Nový oddíl = nová složka:

```
pisne/Akordy/Moje písně/
pisne/Akordy/Vánoční/
pisne/Taby/
```

## Formát písně
Obyčejný text, jak se kopíruje z webu: akordy na řádku nad textem, `[Verse]` je nadpis, tabulatura zůstává tabulaturou. Umí i akordy v textu (`[Am]Ahoj`) a obrázek `![](soubor.png)`. Pozná české (H, Ami) i anglické (B, Am) značení.

## Transpozice a kapodastr
- **Tónina** posune celou píseň o půltóny.
- **Capo** přepočítá hmaty tak, aby s kapodastrem na daném pražci píseň zněla stejně. Když má píseň v textu „Capo 3“, appka začíná na 3.

## Synchronizace tónin a cap
S klíčem z GitHubu (Nastavení v appce, jednou na každém zařízení) se tóniny a capa ukládají do `nastaveni.json` ve větvi `nastaveni`. Historie větve je záloha. Klíč je jen v prohlížeči zařízení, nikdy v repu. Do dalšího zařízení ho přenese QR kód v Nastavení.

## Technicky
- Čisté HTML, CSS a JavaScript. Jediná knihovna je `web/js/qrcode.js` (qrcode-generator 2.0.4, licence MIT) na QR kód s klíčem. `node build.mjs` složí `web/` a `pisne/` do `dist/`.
- Hosting: GitHub Pages, nasazení po každém pushi do `main` (`.github/workflows/pages.yml`). V repu musí být Settings → Pages → Source: *GitHub Actions*.
- Lokálně: `node build.mjs` a pak `npx serve dist`.
- Repo i web jsou veřejné. Stránka webu má pro vyhledávače značku `noindex`.
- Písma Courier Prime a Alfa Slab One (licence SIL OFL).
