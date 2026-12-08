# Pianopret

Leer piano spelen met live feedback van een MIDI-keyboard (getest met een Fazley FKB-180).

## Gebruiken
1. Sluit het keyboard met een USB-kabel aan op de USB MIDI-poort (USB-B) en zet het aan.
2. Open `index.html` in **Chrome** of **Edge** (Safari en Firefox ondersteunen geen Web MIDI) en sta MIDI-toegang toe.
3. Kies een profiel. Op het **Leerpad** speel je de lessen stap voor stap: noten leren, dan het liedje met één hand, op tempo, met links en met beide handen. Een stap gaat pas open als je de stap ervoor met **3 sterren** hebt gehaald; een stap die je al eens gespeeld hebt blijft altijd open.
   Met elk gespeeld liedje verdien je **punten** (noten, sterren, nieuw gehaald, eerste keer vandaag, extra bij Precies). Met punten ga je een **niveau** omhoog, en er zijn **prestaties** om te ontgrendelen. Klik op 🏅 bij je naam om ze te bekijken.
4. Bij **Vrij spelen** kies je zelf een liedje, en daarna:
   - **Handen:** rechts, links of beide. De hand die je niet oefent speelt de app mee.
   - **Modus:** *Wachten* (het liedje loopt pas verder als je de juiste toets speelt) of *Op tempo* (het liedje loopt door; je krijgt punten voor perfect ≤100 ms, goed ≤250 ms).
   - **Weergave:** vallende noten of bladmuziek met een meelopende cursor.
   - **Oefenen:** het hele liedje, of *in stukjes* van 4 of 8 maten. Elk stukje heeft eigen sterren en een eigen opbouwtempo; na het laatste stukje speel je het hele liedje.
   - **Tempo:** *Vast* (kies 50–120%) of *Opbouwen* (begint op 60%; na elke keer goed spelen 10% sneller, tot 100%).
   - **Aftellen:** het liedje start pas als je een toets indrukt (of Start/spatie), daarna telt een klok 3, 5 of 10 seconden af en volgt één maat aftellen. Na een pauze krijg je 3 seconden.
   - **🎧 Luisteren:** de app speelt het hele liedje eerst voor, met alle partijen, en daarna speel je het zelf.

**Als app op je computer:** open https://w0u43r.github.io/PianoPret/ in Chrome en klik rechts in de adresbalk op *Installeren* (of menu ⋮ → *Opslaan en delen* → *Pianopret installeren*).
Pianopret krijgt dan een eigen venster en een icoon in het Dock/Launchpad, en werkt daarna ook zonder internet.

Geen keyboard bij de hand? Speel met het computertoetsenbord (A = C, S = D, D = E …, Z/X = octaaf lager/hoger) of klik op de toetsen in beeld.

## Op de iPad

Safari en Chrome op de iPad kunnen geen MIDI lezen. Gebruik daarom de app **MIDIWeb** (App Store).

1. Sluit het keyboard aan met een kabel van USB-C naar USB-B, of met een adapter van USB-C naar USB-A en de gewone kabel. Die moet goed recht en vast zitten: een losse of scheve adapter geeft een wisselende verbinding.
2. Zet het keyboard aan op zijn eigen stroomadapter.
3. Controle: werkt het keyboard in GarageBand? Dan ziet de iPad het.
4. Open in MIDIWeb `w0u43r.github.io/PianoPret/`. Rechtsboven staat dan "MIDIWeb Out, MIDIWeb In verbonden".

Werkt iets niet, open dan `w0u43r.github.io/PianoPret/diag.html`. Die pagina test het apparaat (JavaScript, opslag, MIDI, toetsen) en toont het logboek van de laatste keer dat Pianopret opstartte. Met `?debug` achter het adres staat dat logboek ook live in beeld.

## Spelletjes

Onder het tabblad **Spelletjes**:

- **Op het gehoor**: je hoort een noot en zoekt hem op het keyboard. Na een foute toets hoor je of hij hoger of lager is. Er zijn 10 noten per ronde, en je punten komen van de noten die je in één keer vindt.
- **Hoger of lager**: je hoort twee noten en kiest of de tweede omhoog of omlaag ging. Dat kan met de knoppen of met je keyboard (links = lager, rechts = hoger). Daarna schat je hoe ver de noten uit elkaar liggen. Je telt alleen witte toetsen (C → D = 1 stapje, C → hoge C = 7), en beide noten zijn witte toetsen. Je hebt vijf hartjes: een foute richting kost er 2, een foute afstand 1 (allebei fout: 2).
- **Simon zegt**: de app speelt een reeks toetsen voor en jij speelt ze na. Elke ronde komt er één bij.

Elk spelletje heeft drie moeilijkheden (Makkelijk, Normaal, Moeilijk), een record per moeilijkheid en prestaties. Punten: Normaal ×1,5, Moeilijk ×2. Je kiest en start met de pianotoetsen. "Nog eens horen" kan ook met de laagste toetsen (C2–B2, helemaal links) of met de spatiebalk.

## Voortgang synchroniseren (iPad ↔ computer)

Met de wolk-knop rechtsboven koppel je een apparaat aan je GitHub-account. De voortgang (spelers, sterren, punten, prestaties, eigen liedjes) staat dan in een geheime gist `pianopret.json`. De app synchroniseert vanzelf bij het opstarten, na het spelen en als je terugkomt in de app. Het bolletje bij de wolk is groen als het gelukt is, oranje als het bezig is en rood bij een fout.

- Maak één token aan op github.com/settings/tokens/new, met alleen het vinkje **gist**. Plak het op elk apparaat één keer in het venster. Het token blijft op dat apparaat bewaard en heeft alleen toegang tot gists.
- Samenvoegen: punten en tellers worden niet dubbel geteld, per liedje blijft de beste score staan en verwijderde dingen blijven weg. Spelers met dezelfde naam worden de eerste keer samengevoegd.
- Instellingen (tempo, precisie, weergave) blijven per apparaat.

## Eigen liedjes (MIDI en MusicXML)
Bij **Vrij spelen** → *Liedje toevoegen* kies je een bestand of sleep je het in het venster: `.mid`, `.midi`, `.mxl` of `.musicxml`.
Per partij kies je rechterhand, linkerhand, splitsen bij C4, begeleiding (speelt de app) of niet gebruiken.
MusicXML werkt het mooist: handen, vingerzetting en maatsoort komen mee. Tip: open een MIDI-bestand in MuseScore, ruim het op en exporteer als MusicXML.

Andere partijen (viool, fluit, bas, drums …) kun je als begeleiding laten meespelen met hun eigen klank. Het instrument wordt uit het bestand gehaald en je kunt het per partij veranderen. Wat je bij het toevoegen kiest blijft vast voor dat liedje; wil je het anders, voeg het liedje dan opnieuw toe. Drums kun je niet zelf spelen, die spelen altijd op de achtergrond.
Eigen liedjes worden in de browser bewaard (gedeeld door alle profielen). Herhalingstekens worden niet gevolgd; mollen worden als kruizen getoond.

## Lastige stukjes
Maak je fouten in een maat, dan onthoudt de app dat stukje (twee maten). Op het leerpad verschijnt dan "Lastige stukjes": je speelt het drie keer achter elkaar op oefentempo (60% → 100%). Gaat het goed, dan komt het later terug (na 1, 2, 4, 7, 14 en 30 dagen); gaat het mis, dan morgen weer.

## Liedjes en lessen toevoegen
Lessen staan in `js/lessons.js`.

Liedjes staan in `js/songs.js`. Elke noot is `NOOT/DUUR/VINGER`, bijvoorbeeld `E4/1/3` (E4, één tel, vinger 3).
Akkoorden voor de begeleiding: één per maat, of `["G","C"]` voor twee per maat.
De linkerhand (`left`) wordt uit de akkoorden gemaakt (`'whole'` of `'half'`), of je schrijft hem uit zoals de melodie.

## Ontwerp
De app gebruikt het ontwerp **Strak** (wit, zwart en blauw, zoals de puzzelmaker). In `ontwerpen.html` zie je alle ontwerpen naast elkaar,
met verzonnen spelers (je eigen profielen worden niet aangeraakt). Een ander ontwerp de standaard maken: pas `DEFAULT` aan in de `<head>` van `index.html`
(`strak`, `nacht`, `speels`, `concert` of `muziekboek`). Eenmalig bekijken kan met bijvoorbeeld `index.html?theme=speels`.
De kleuren staan in `css/themes.css`; ook het speelveld en de bladmuziek halen hun kleuren daaruit.

**Donkere modus:** met de maan-knop rechtsboven. Zolang je die niet gebruikt, volgt de app de instelling van je computer. De keuze wordt onthouden. Eenmalig bekijken kan met `?mode=dark` of `?mode=light`.

## Online zetten
Het is een statische site zonder build-stap: zet de map in een GitHub-repository en zet GitHub Pages aan (branch `main`, map `/`).

## Met dank aan
- Pianogeluid: [Salamander Grand Piano](https://archive.org/details/SalamanderGrandPianoV3) door Alexander Holm (CC-BY 3.0), via tonejs.github.io.
- Andere instrumenten: FluidR3 GM-soundfont via [midi-js-soundfonts](https://github.com/gleitz/midi-js-soundfonts) (MIT). De klanken worden pas geladen als een liedje ze gebruikt. Drums maakt de app zelf.
- Bladmuziek: [VexFlow](https://www.vexflow.com/) (MIT).
