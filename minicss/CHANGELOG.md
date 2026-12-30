# Changelog

## 0.1.3 — 2026-12-28

### Opgelost
- Een melding die de server als `<article role="status">` of `<article role="alert">` rendert, was doorzichtig en dus onleesbaar boven andere inhoud. Zo'n article krijgt nu dezelfde vormgeving als de meldingen van de module: achtergrond, rand, schaduw en, met `.success`, `.info`, `.warning` of `.error`, een gekleurde titel. Een gewoon article zonder header blijft neutraal.

## 0.1.2 — 2026-12-27

### Opgelost
- De sluitknop in een dialoogkop werd smaller naast een lange titel en brak dan over meerdere regels. Knoppen in `dialog > header` krimpen niet meer en blijven op één regel.
- Een select in een `.group` (of in een zoekformulier) liep in browsers met `appearance: base-select` over meerdere regels als de tekst niet paste. De gekozen optie blijft nu op één regel en wordt afgeknipt; het pijltje blijft rechts zichtbaar. Een select negeert `overflow`, daarom gebruikt minicss `contain: paint`.
- Een formulier met alleen een editor en een verborgen veld werd opgemaakt als knopformulier (`inline-flex`). Een `label` of een bewerkbaar vlak (`[contenteditable]`, behalve `false`) telt nu als veld.

### Tests
- De printtest controleert elke `nav` apart; sinds de footernavigatie in de demo was de zoekopdracht dubbelzinnig.

## 0.1.1 — 2026-12-08

### Opgelost
- Checkboxes leken rond en waren moeilijk te onderscheiden van radioknoppen. Ze erfden `--mini-radius` (.6rem) op een control van 1.25em.
- In `.group` en in `form:has(> input[type=search])` overschreven de afrondingsregels van minicss ook de vorm van checkboxes, radio’s en schakelaars. Radio’s verloren daardoor hun 50%.

### Toegevoegd
- Variabele `--mini-checkbox-radius` (standaard `.2rem`): een kleine, eigen afronding voor checkboxes.

### Gewijzigd
- Radio’s zijn altijd rond (50%) en schakelaars (`[type=checkbox][role=switch]`) altijd pilvormig (1.25em), ongeacht `--mini-radius`. Dat geldt voor het lichte en het donkere thema.
- De versie in de banner van `dist/` komt nu uit `package.json`.

## 0.1.0

- Eerste versie, gebaseerd op Pico CSS 2.1.1.
