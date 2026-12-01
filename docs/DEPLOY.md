# Üzembe helyezés (Vercel + Neon)

Ez az útmutató a Vercel dashboardon és a Neon felületén végzendő lépéseket írja le. **Itt nincs és nem is lehet titok:** a jelszót, a kapcsolati címet és a titkos kulcsokat csak a Vercel környezeti változóiba írd, soha a repóba, issue-ba vagy commit üzenetbe.

A felületek feliratai változhatnak, a lépések lényege ugyanaz.

## 1. A repó importálása a Vercelbe

1. Vercel dashboard, **Add New... > Project**.
2. Válaszd a `teo69-dev/fakanal` repót, **Import**.
3. Framework Preset: **Next.js** (magától felismeri). A build és az output beállítás maradjon az alapértelmezett.
4. Az első deploy még nem fog működni (nincs adatbázis és nincsenek beállítások), ez rendben van. Menj tovább a 2. lépésre.

## 2. Az adatbázis (Neon) hozzáadása

1. A Vercel projektben: **Storage** fül, **Create Database** (vagy a Marketplace-ből **Neon**).
2. Hozz létre egy Postgres adatbázist, és kapcsold a projekthez (Production és Preview környezet is).
3. A Neon integráció a `DATABASE_URL` változót magától beteszi a projekt környezeti változói közé. Ellenőrizd: **Settings > Environment Variables**.

## 3. A környezeti változók

**Settings > Environment Variables**, mindhármat Production **és** Preview környezetre, a titkosakat jelöld **Sensitive**-nek, ha a felület kínálja:

| Név | Érték | Megjegyzés |
|---|---|---|
| `RECIPE_ADMIN_PASSWORD` | a belépési jelszó | te választod; ezt kell beírni a `/belepes` oldalon |
| `RECIPE_SESSION_SECRET` | legalább 32 véletlen karakter | előállítás: `openssl rand -base64 48` |
| `RECIPE_IP_SALT` | legalább 16 véletlen karakter | előállítás: `openssl rand -base64 24` |

Nem kötelező, csak ha egy másik alkalmazás (az életmód-app) le akarja kérni a recepteket a csak olvasó exportfelületen (`GET /api/export/recipes` és `GET /api/export/recipes/<slug>`):

| Név | Érték | Megjegyzés |
|---|---|---|
| `RECIPE_EXPORT_TOKEN` | legalább 32, ajánlott 48 vagy több véletlen karakter (a hibás tokenre nincs próbálkozás-korlát: a token hossza a védelem) | előállítás: `openssl rand -base64 48`; a kérőnek `Authorization: Bearer <token>` fejlécben kell küldenie; címben (`?token=`) nem fogadjuk. Ha nincs beállítva vagy rövid, az exportfelület **503**-at ad (a recept-oldalak nem érintettek); csere: új érték és redeploy |

Fontos:

- Egyik név elé se tegyél `NEXT_PUBLIC_` előtagot, az a böngészőbe is kikerülne.
- Ha bármelyik hiányzik vagy túl rövid, a belépés **503**-at ad és senkit nem enged be (ez a szándékos, biztonságos viselkedés).

## 4. Az adatbázis-séma létrehozása (migráció)

A táblákat egyszer, kézzel kell létrehozni. A migráció a repóban van (`drizzle/0000_init.sql`).

**A) Parancssorból** (a gépeden, a repó klónjában):

```bash
git clone https://github.com/teo69-dev/fakanal.git
cd fakanal
npm ci
# a kapcsolati címet rejtett beolvasással add meg, így nem kerül a shell előzményei közé:
read -rs -p "DATABASE_URL: " DATABASE_URL && export DATABASE_URL
npm run db:migrate
unset DATABASE_URL
```

A kapcsolati címet a Neon dashboardon találod (Connect / Connection string), vagy a Vercel projekt környezeti változói között.

**B) Ha az A) nem megy** (nem ellenőrzött: a `drizzle-kit migrate` és a Neon közvetlen kapcsolata ezen a gépen nem volt kipróbálható, mert nincs ott adatbázis): nyisd meg a Neon dashboardon az **SQL Editor**t, és illeszd be a `drizzle/0000_init.sql` tartalmát, majd futtasd. A `--> statement-breakpoint` sorok SQL-megjegyzések, nem zavarnak.

Három tábla jön létre: `recipe`, `ingredient`, `login_attempt`.

### Későbbi frissítések: új migráció ELŐBB, új kód UTÁNA

Ha egy új verzió új migrációt hoz (a `drizzle/` mappában új `NNNN_*.sql` fájl), azt **az új kód élesítése előtt** kell lefuttatni ugyanígy (`npm run db:migrate`, vagy a fájl tartalmát a Neon SQL Editorba). A migrációk úgy készülnek, hogy a régi kód mellett is ártalmatlanok (csak új, üres oszlopot vagy táblát adnak), a fordított sorrend viszont hibát okoz: az új kód olyan oszlopot kérne, ami még nincs. Konkrétan: a `source_url` migráció nélkül élesített kód MINDEN recept-oldalon 500-at ad (az oldal a `recipe` tábla összes oszlopát olvassa), és a mentés is elbukik; csak a lista oldal működne (az csak megnevezett oszlopokat olvas).

- `0001_source_url.sql`: új, üres `source_url` oszlop a `recipe` táblán (az importált recept forrás-címe). Kézzel: `ALTER TABLE "recipe" ADD COLUMN "source_url" text;`

## 5. Deploy

A környezeti változók módosítása csak új deploynál lép életbe. A Vercel projektben: **Deployments**, a legutóbbi mellett **Redeploy**. Ezután minden `main`-re érkező push magától épít.

## Szerkesztés, törlés és dupla mentés

- A recept oldalán belépve **Szerkesztés** és **Törlés** gomb van. A Szerkesztés ugyanazt az űrlapot tölti elő a recept adataival (a hozzávalók mennyiség és név szerint külön mezőkben, úgy, ahogy el vannak mentve; az űrlap nem bontja újra szét őket), a Mentés felülírja a receptet, és visszavisz a recept oldalára. A recept **címe (a link) átnevezésnél sem változik**, így a meglévő linkek nem törnek el. Szerkesztésnél nincs előzmény, a régi tartalom nem állítható vissza; legfeljebb 12 mentés 15 percenként (címenként és az egész oldalra). Egy recept nem szerkeszthető egy MÁSIK recept pontos másolatává (409, a másik recept címével).
- A recept oldalán belépve **Törlés** gomb van; egy kattintás csak rákérdez ("Biztosan törlöd?"), a törlést a megerősítő gomb küldi el. A törlés végleges (a hozzávalók is törlődnek, a recepthez nincs visszaállítás). Nincs hozzá migráció (a `ingredient` tábla a `recipe`-hez `ON DELETE CASCADE`-del kötődik).
- Korlát: legfeljebb 7 törlés 15 percenként (címenként és az egész oldalra); 429 esetén néhány perc múlva újra lehet próbálni.
- Ugyanaz a recept (azonos név, hozzávalók, leírás, adag, idő, kategória, kép és forrás) egy percen belül kétszer mentve **egy** recept marad: a Mentés gomb küldés közben le van tiltva, és a szerver is felismeri az ismételt kérést, ilyenkor a meglévő recept oldalára visz. Ha bármelyik mező eltér (egy javított adag, idő, kategória vagy kép), az új recept: szerkesztés nincs, az újramentés a javítás módja. Ritka versenyhelyzetben (két kérés ugyanabban a pillanatban) a szerver "próbáld újra" választ adhat, ilyenkor érdemes a listán megnézni, hogy a recept megvan-e, mielőtt másodszor mented. Ugyanebből a ritka versenyből két további eset következik, ezért a lista az igazság: (1) a mentés után megnyíló recept egy pillanattal később mégis eltűnhet, ha a másik másolat egy még régebbi példánynak adta át a helyét; (2) ha az órában már 29 recept van (a 30-as korlát utolsó szabad helye) és két mentés pontosan egyszerre érkezik, az egyik "mentve" választ kaphat egy olyan receptre, amelyet a korlát végül elutasít. Valódi dupla kattintásnál (két másolat, nem a korlát szélén) ez a mérések szerint nem fordul elő.

## Az "Import linkből" funkció

Az Új recept űrlap tetején egy cím beillesztésével az oldal strukturált (schema.org, JSON-LD) recept-adatát betölti az űrlapba. Mentés csak a Mentés gombbal, átnézés után történik. Nincs hozzá külön beállítás vagy környezeti változó.

- csak belépve használható; csak nyilvános `https://` cím (alapport, IP-cím, `localhost`, belső név és `felhasználó:jelszó@` nélkül) lehet;
- a szerver csak nyilvános címekre csatlakozik (a névfeloldás után is ellenőrizve, átirányításoknál is, legfeljebb 3 átirányítás), 8 másodperc és 5 MB a korlát, csak HTML;
- ha az oldalon nincs strukturált recept-adat, az oldal ezt kimondja, és nem próbál kitalálni semmit; a hozzávalók sor elején álló mennyiség és mértékegység (pl. `50 dkg`, `2-3 db`, `1 kis csokor`, `1/2 tk`) a mennyiség mezőbe kerül, a többi a névbe; ahol a felbontás nem egyértelmű (nincs szám az elején, `kb.`, `vagy`, zárójel, kötőjel a mennyiség után), a teljes sor a névben marad, semmi nem vész el és nem módosul;
- korlát: címenként 10 import 15 percen belül, az egész oldalra 30 (a számláló az adatbázisban él);
- az importált recept oldalán "Forrás: <hoszt>" link jelenik meg.

## Opcionális: külön Preview-adatbázis

Alapból a Preview (a nem `main` ágakról és a pull requestekből épülő) környezet is a Production adatbázisát és titkait használja, így egy kipróbált ág éles adatot írhat. Tisztább, ha a Preview külön adatbázist kap:

1. A Neon dashboardon hozz létre egy második adatbázist vagy egy **branch**et (az ingyenes csomagban is van).
2. A Vercel projektben, **Settings > Environment Variables**: a `DATABASE_URL` Production értéke maradjon az éles adatbázis, a Preview környezethez add meg a másodikat (a Neon integráció által felvett változót szűkítsd Productionre, és vegyél fel egy külön Preview-os `DATABASE_URL`-t).
3. Futtasd le a Preview-adatbázison is a migrációt (4. lépés, a `DATABASE_URL` a Preview-adatbázisé legyen).
4. Preview-ra is érdemes külön `RECIPE_ADMIN_PASSWORD` és `RECIPE_SESSION_SECRET` értéket adni.

Ez a lépés nem kötelező, az oldal nélküle is működik.

## 6. Ellenőrzés az éles oldalon

1. A főoldal betölt, „Még nincs recept." látszik.
2. `/belepes`: rossz jelszóra „Hibás jelszó.", a jó jelszóval az „Új recept" űrlapra visz.
3. Vegyél fel egy próbareceptet; megjelenik a listán, a recept oldala megnyílik, a keresés ékezet nélkül is megtalálja (pl. „porkolt" a „Pörkölt"-et).
4. Kilépés után az `/uj` a belépés oldalra irányít.
5. Böngésző fejlesztői eszközei, Application > Cookies: az `rk_session` süti **HttpOnly**, **Secure** és **SameSite=Strict**.

## Jelszócsere

1. Írd át a `RECIPE_ADMIN_PASSWORD` értékét.
2. Cseréld a `RECIPE_SESSION_SECRET` értékét is (új `openssl rand -base64 48`): ez minden meglévő munkamenetet érvénytelenít.
3. Redeploy.

## Hibakeresés

| Tünet | Valószínű ok |
|---|---|
| a belépés 503-at ad | hiányzik vagy rövid a `RECIPE_ADMIN_PASSWORD`, a `RECIPE_SESSION_SECRET` (min. 32) vagy a `RECIPE_IP_SALT` (min. 16); javítás után redeploy |
| az exportfelület 503-at ad | hiányzik vagy rövid (min. 32) a `RECIPE_EXPORT_TOKEN`; 401-et ad, ha a kérő tokenje más vagy nem `Bearer` fejlécben jön |
| a főoldal vagy a mentés 500-at ad | hiányzik a `DATABASE_URL`, vagy a migráció (4. lépés) nem futott le |
| a belépés 429-et ad | 15 percen belül 5 hibás jelszópróba érkezett ugyanarról a címről; 15 perc múlva magától oldódik |
| a Vercel nem engedi a deployt a commit szerzője miatt | a commit szerzője a `teo69-dev` GitHub-fiók (noreply) címe legyen |
| mentéskor 429 | egy óra alatt kb. 30 recept vehető fel (egy megszakadt kérés miatt ritkán 1-2 többlet előfordulhat) |

## Ismert kockázat

Ha a jelszó gyenge vagy kiszivárog, bárki kaphat írási jogot: spam-recepteket vehet fel (legfeljebb kb. 30-at óránként), és TÖRÖLHET vagy ÁTÍRHAT meglévő recepteket (törlésből legfeljebb 7-et, átírásból legfeljebb 12-t 15 percenként az egész oldalra, azaz sebességfékkel kb. 670 törlést vagy kb. 1150 átírást naponta; mindkettő végleges, előzmény és visszaállítás nincs). A jelszócsere kódváltoztatás nélkül megoldja; az adatbázis rendszeres mentése (Neon: branch vagy exportálás) a végleges törlés ellen véd.
