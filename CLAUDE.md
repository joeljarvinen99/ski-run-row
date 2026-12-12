# Helsinki → Nuorgam -seuranta

Staattinen sivu (GitHub Pages, main-haaran juuri), ei build-vaihetta. Tiedostot:

- `index.html`, `style.css`, `app.js` – sivu. Leaflet ladataan cdnjs:stä, karttatiilet OpenStreetMapista.
- `data/config.json` – tavoite (km), alku- ja loppupäivä, lajit ja värit, reitin etapit (koordinaatit). Etappien km-kohdat lasketaan koordinaateista automaattisesti.
- `data/log.json` – kirjaukset. **Tätä tiedostoa päivitetään eniten.**
- `img/ikoni-180.png` (Koti-valikon ja Safarin kuvake) ja `img/ikoni-32.png` (välilehden kuvake) on tehty tiedostosta `img/naama-punainen.png`.
- `img/naama-*.png` – leikatut päät (läpinäkyvä tausta, ei varjoja). Kartalla ja edistymispalkissa näkyvä naama valitaan viimeisimmän kirjatun fiiliksen mukaan: 1–3 vihreä lippis, 4–7 ilman lippistä, 8–10 punainen lippis (`faces` tiedostossa `data/config.json`). Ilman fiilistä käytetään lippiksetöntä.
- Ilme on otettu käyttäjän visasta: paperisävy `#eeeae7`, Cinzel-otsikot, Sorts Mill Goudy -leipäteksti, ei tummaa tilaa.

## Kirjauksen lisääminen

Käyttäjä kirjoittaa esim. "soutu 2500, juoksu 3 km, fiilis 7, jalat jumissa" tai liittää kuvakaappauksen muistiosta.

Lisää `data/log.json`-taulukkoon yksi olio per salikäynti:

```json
{ "date": "2026-12-05", "soutu": 2500, "juoksu": 3000, "fiilis": 7, "note": "jalat jumissa" }
```

- Matkat **metreinä** kokonaislukuina. Lajit: `juoksu`, `hiihto`, `soutu` (hiihto = SkiErg tms.). Jätä puuttuvat lajit pois.
- Jos käyttäjä antaa luvun ilman yksikköä ja se on yli 100, se on metrejä (muistion tapa: "soutu 3000"). Pienet luvut (esim. "4,2") ovat kilometrejä.
- `fiilis` 1–10 ja `note` vapaa teksti ovat valinnaisia. Viimeisin `note` näkyy kartalla ajatuskuplana naaman vieressä (pitkä teksti katkeaa neljän rivin jälkeen).
- Päivä oletuksena tänään (Suomen aika), ellei käyttäjä sano muuta.
- Pidä taulukko päivämääräjärjestyksessä. Jos samalle päivälle on jo rivi samasta käynnistä, kysy, lisätäänkö vai korvataanko.
- Tarkista, että JSON on validi (`python3 -m json.tool data/log.json`).
- Kerro lopuksi lyhyesti: uusi kokonaismatka, ero tavoitetahtiin ja seuraava etappi. Laske ne samoin kuin `app.js` (tavoite tänään = 1110 × päivä_nro / 159, missä päivä 1 = 23.11.2026 ja viimeinen päivä 30.4.2027).

## Julkaisu

Sivu päivittyy, kun muutos on main-haarassa (GitHub Pages julkaisee sen noin minuutissa).

**Käyttäjä on antanut luvan (3.12.2026):** pelkät kirjausmuutokset (`data/log.json`) commitoidaan ja pushataan **suoraan main-haaraan**, ilman erillistä haaraa tai pull requestia. Hae ensin mainin uusin tila (`git fetch origin main` ja `git checkout main` / `git merge --ff-only origin/main`), jotta et kirjoita käyttäjän omien muutosten päälle. Lupa koskee vain kirjauksia. Koodin tai asetusten muutokset tehdään session omassa haarassa, ja ne viedään mainiin vasta käyttäjän pyynnöstä.

Commitin tekijänä ei saa näkyä käyttäjän henkilökohtainen sähköpostiosoite.

## Välimuisti

GitHub Pages ja puhelimen selain pitävät `style.css`:n ja `app.js`:n välimuistissa. Kun muutat jompaakumpaa, nosta versionumeroa `index.html`:ssä (`style.css?v=N` ja `app.js?v=N`), muuten käyttäjä voi nähdä uuden HTML:n vanhalla tyylillä ja koodilla.

## Testaus

`python3 -m http.server` repon juuressa ja avaa `http://localhost:8000/`. Päivän voi simuloida: `?today=2027-01-15`.
