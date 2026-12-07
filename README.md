# Pianopret

Leer piano spelen met live feedback van een MIDI-keyboard (getest met een Fazley FKB-180).

## Gebruiken
1. Sluit het keyboard met een USB-kabel aan op de USB MIDI-poort (USB-B) en zet het aan.
2. Open `index.html` in **Chrome** of **Edge** (Safari en Firefox ondersteunen geen Web MIDI) en sta MIDI-toegang toe.
3. Kies een profiel en een liedje. In de wachtmodus loopt het liedje pas verder als je de juiste toets speelt.

Geen keyboard bij de hand? Speel met het computertoetsenbord (A = C, S = D, D = E …, Z/X = octaaf lager/hoger) of klik op de toetsen in beeld.

## Liedjes toevoegen
Liedjes staan in `js/songs.js`. Elke noot is `NOOT/DUUR/VINGER`, bijvoorbeeld `E4/1/3` (E4, één tel, vinger 3).
Akkoorden voor de begeleiding: één per maat, of `["G","C"]` voor twee per maat.

## Online zetten
Het is een statische site zonder build-stap: zet de map in een GitHub-repository en zet GitHub Pages aan (branch `main`, map `/`).
