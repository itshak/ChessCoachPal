# Production Ark UI consistency

Scope: the production application and shared teacher surfaces; the experimental design lab is excluded.
The production JSX audit covers 156 files and 27 nested page routes (plus the root page). It guards raw interactive tags but does not prove runtime usability.

## Shared controls

- Every former ArkSelect call site (150 at the audited baseline) uses the shared Ark Select composite. Existing string/number choices, disabled options, empty selections, form values, labels, keyboard selection and API calls are retained.
- Popup controls have 44px minimum targets, design-system colors, viewport-aware positioning, portal rendering, a bounded independent scroll area, highlighted/selected/disabled states and RTL support.
- Native input backing fields remain for browser validation, autofill and form submission. Date/time, file upload, and text inputs retain native semantics via the Ark Field foundation.
- The notification and account surfaces use Ark Popover, the theme toggle uses Ark Switch, payment settings, profile photo cropping and the onboarding spotlight use Ark Dialog; photo zoom uses Ark Slider. The shared confirmation and record editors already use Ark Dialog.
- Charts (Recharts), rich text (Tiptap), chess-specific board/editor interactions, calendar reading inspector are specialized domain or visualization surfaces, not competing generic form libraries.

## Verification

- Source audit, localization checks, catalog integrity and strict type checking. Isolated Chromium smoke verified 82 options, scrolling, disabled items, required validation, actual FormData, clearing an empty selection, external/wrapping labels, nested popover/dialog and RTL viewport fit.
- Existing website/MCP scenarios choose actual popup options rather than forcing the native backing select. Backing controls are used only to assert exact values and available options.
- Account timezone regression verifies full catalog, wheel scrolling, keyboard navigation, mobile width, persistence and independent MCP readback.
- Required CI and full browser regression must pass before merge or deployment; source inspection is not a substitute for visual runtime evidence.
