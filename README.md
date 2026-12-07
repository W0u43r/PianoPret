# Pianopret

Leer piano spelen met live feedback van een MIDI-keyboard (getest met een Fazley FKB-180).

## Gebruiken
1. Sluit het keyboard met een USB-kabel aan op de USB MIDI-poort (USB-B) en zet het aan.
2. Open `index.html` in **Chrome** of **Edge** (Safari en Firefox ondersteunen geen Web MIDI) en sta MIDI-toegang toe.
3. Kies een profiel en een liedje, en daarna:
   - **Handen:** rechts, links of beide. De hand die je niet oefent speelt de app mee.
   - **Modus:** *Wachten* (het liedje loopt pas verder als je de juiste toets speelt) of *Op tempo* (het liedje loopt door; je krijgt punten voor perfect ≤100 ms, goed ≤250 ms).
   - **Weergave:** vallende noten of bladmuziek met een meelopende cursor.

Geen keyboard bij de hand? Speel met het computertoetsenbord (A = C, S = D, D = E …, Z/X = octaaf lager/hoger) of klik op de toetsen in beeld.

## Liedjes toevoegen
Liedjes staan in `js/songs.js`. Elke noot is `NOOT/DUUR/VINGER`, bijvoorbeeld `E4/1/3` (E4, één tel, vinger 3).
Akkoorden voor de begeleiding: één per maat, of `["G","C"]` voor twee per maat.
De linkerhand (`left`) wordt uit de akkoorden gemaakt (`'whole'` of `'half'`), of je schrijft hem uit zoals de melodie.

## Online zetten
Het is een statische site zonder build-stap: zet de map in een GitHub-repository en zet GitHub Pages aan (branch `main`, map `/`).

## Met dank aan
- Pianogeluid: [Salamander Grand Piano](https://archive.org/details/SalamanderGrandPianoV3) door Alexander Holm (CC-BY 3.0), via tonejs.github.io.
- Bladmuziek: [VexFlow](https://www.vexflow.com/) (MIT).
