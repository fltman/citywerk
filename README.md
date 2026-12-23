# Citywerk

En stadsdel som modulsynt. Verksamheterna är moduler, öppettiderna är rattar och signalen är människor. Syskon till Patchwerk och Soundwerk.

![Vällingby en vardagskväll med patchen Långbordet inkopplad](docs/vallingby.png)

Skriv namnet på en stadsdel. Citywerk hämtar kartan, läser in sig på just den platsen, befolkar den och låter dig koppla om den. Sedan kan den leta efter egna patchar som gör att fler kommer, stannar längre och träffar varandra.

## Starta

```bash
./start.sh        # öppnar http://localhost:8290
```

Kräver Node och en webbläsare med WebGL2. Assistenten och inläsningen av nya platser behöver `OPENROUTER_API_KEY` (i miljön eller i `.env`). Allt annat fungerar utan nyckel. Nyckeln stannar på servern.

## Så spelar man

| Signal | Kabel | Betyder |
|---|---|---|
| Folk (gul) | UT → IN | De som lämnar ett ställe bjuds in till nästa |
| Grind (röd) | ÖPPET → TID | Ett ställe håller öppet så länge ett annat är igång |
| Tryck (lila) | TRYCK → DRAG | Trängsel på ett ställe höjer eller sänker lockelsen på ett annat |

- **Dygnsratten** visar öppettiderna. Dra i ändarna. Strålarna är besök per timme.
- **DRAG, PRIS, PLATS, STANNA** är lockelse, prisnivå, kapacitet och hur länge man blir kvar.
- **+ Modul** ställer dit något nytt: torgbastu, långbord, skiftlokal, klätterrum eller Skymning, en klocka som slår till när solen går ner.
- **Patch** visar vad du ändrat. *Prova varje drag* testar patchen på nya människor och visar vad varje drag bidrar med.
- **Upptäck** söker själv och sparar den bästa patchen för varje grupp och del av dygnet.
- **Tio år** jämför två framtider: allt får vara som det är, eller din patch.
- **Platsen** visar fakta med källor, vad modellen antar och vilken forskning den bygger på.
- **✦ AI** diskuterar platsen, kopplar själv och provar sina förslag i simulatorn.

Tangenter: mellanslag spelar, Tab lägger till, R fäller racket, F visar allt, H gömmer allt utom staden, ⌘Z ångrar.

## Research för varje plats

En ny stadsdel hämtas från OpenStreetMap på några sekunder. Sedan söker en språkmodell efter invånare, resande, besökstal, ägare, planer, konflikter och historia. Varje siffra får en etikett: *uppmätt*, *härlett*, *påstått* eller *antaget*. Länkar som inte går att öppna tas bort, och det som inte hittades listas.

Uppmätt kostnad: 0,61 dollar för inläsningen av Skärholmen och 0,28 dollar för en fråga till assistenten där den kopplade och provade själv. Modellen är `anthropic/claude-opus-5.6`. Byt med `CITYWERK_MODEL`.

Tre platser följer med: **Vällingby**, **Skärholmen** (`?plats=skarholmen`) och **Kvarnholmen** i Kalmar (`?plats=kvarnholmen`). För Kvarnholmen hittades inget besökstal, så där är antalet besökare modellens egen uppskattning.

## Så räknar den

5 200–9 000 simulerade personer har hem eller ingång, tidsbudget och behov. De väljer mellan allt som är öppet med hänsyn till avstånd, folkliv, mörker, pris och kablar. Samma personer används före och efter en ändring, så skillnaden beror på ändringen och inte på slumpen. Domen fälls på personer som sökningen aldrig har sett.

`npm run check` jämför med det lilla som är känt om Vällingby:

| | Modellen | Känt |
|---|---|---|
| Besökare en vardag | 19 100 | 19 200 (ägarens uppgift, kalibrerad) |
| Besök per 100 boende och vecka, 0–250 m | 408 | 430 (1957) |
| 250–600 m | 278 | 270 (1957) |
| 600–1000 m | 307 | 150 (1957) |
| Tio år utan åtgärder | −37 % | cirka −36 % (ägarnas uppgifter från 2015 till nu, takten är inställd efter dem) |

## Vad den inte kan

**Resultaten är hypoteser att pröva, inte prognoser.**

- De som bor 600–1000 meter bort kommer dubbelt så ofta som i mätningen från 1957.
- I Skärholmen säljs för 4,7 miljarder om året i modellen, mot uppgivna 2 miljarder 2015. Läs procenten, inte kronorna.
- Hyror och marginaler är okända. Läs mönstret i *Tio år*, inte vilken butik som stänger.
- Hur starkt en kabel verkar är ett antagande. Forskningen ger riktningen, sällan storleken.
- Besökstalen kommer från fastighetsägarna, och hur de mätt är okänt.
- Öppettider som saknas i kartan är gissade efter typ av verksamhet.

## Kommandon

```bash
npm test                       # hela logiken och servern
npm run smoke                  # i en riktig webbläsare, servern ska vara igång
npm run check skarholmen       # modellen mot kända siffror
npm run city -- "Rosengård"    # hämta en karta från terminalen
npm run ideas vallingby        # prova platsens idéer på nya människor
```

Inget byggsteg. `src/city` gör karta till stadsdel, `src/sim` är människorna, `src/discover` söker, `src/view` ritar, `src/ui` är racket och panelerna, `src/ai` är assistenten och researchen.

Kartdata © OpenStreetMaps bidragsgivare (ODbL). Koden är MIT.
