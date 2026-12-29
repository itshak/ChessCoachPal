# Keyboard acceptance gate — workspace redesign

Mandatory cross-cutting requirement. See docs/adr/0041-keyboard-first-workspace-navigation.md.

- [ ] Verify every workspace in the screen inventory has deterministic initial entry, accessible names and visible focus, natural Tab order, linear row arrows/Home/End, explicit entry and exact Escape restoration.
- [ ] Verify nested editors/dialogs consume Escape and restore their invoker; no accidental save or lost draft.
- [ ] Verify Students reference with production authenticated browser tests and synthetic preview tests; EN/RU/HE, RTL, light/dark, narrow and wide widths; empty/filtered/archived, failed navigation and delayed loads.
- [ ] Adopt shared primitives in Home, Calendar, Lessons, Materials, Stats and secondary routes; exercise each route, including contextual shortcuts and content/metric reading.
- [ ] Native keyboard and screen-reader acceptance: Safari/VoiceOver, Windows browser/NVDA or JAWS, braille where applicable. Record actual evidence and known limitations; do not close from static audit alone.
