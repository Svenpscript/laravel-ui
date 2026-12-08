# Changelog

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
