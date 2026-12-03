# Onboarding prototype brief (Linear CMG-17)

Throwaway HTML prototypes of OpenYap's first-run onboarding. The user opens `index.html`, switches between variants A, B and C, and picks one. The winner is rebuilt later in React with `src/renderer/app/components/ui`. No app code changes in this round. Product copy is English.

## What the user asked for

- A few intro screens (about four) that show what OpenYap is, like a wizard or tabs, before anything is asked.
- Then a permissions wizard that asks one permission at a time and makes each one interactive:
  - **Microphone.** A mic visual, where to go in System Settings (Privacy & Security → Microphone), and a live test: speak and see the level move, so the user knows the mic really works.
  - **Accessibility** (pastes text and lets the global hotkey work). Where to go (Privacy & Security → Accessibility). A live test: "dictate something and see if it gets pasted" into a text box in the wizard.
- OpenYap has no free tier. After the permissions the user must add an API key (required, cannot be skipped) and then choose models. Today these live on separate pages; in onboarding they are steps.
- Teaching by doing, the way Wispr Flow does it: each step is accepted one by one, the user sees it work.

## Facts from the code

- Electron, macOS first. Main window 1200 × 860 default, design for 900 × 640 and up. Onboarding today is one card asking for Accessibility (`src/renderer/app/App.tsx`), then the Speech page if no transcription model is set.
- Hotkeys (`src/shared/hotkeys.ts`): **toggle** is ⌥D (press to start, press to stop), **hold** is the right Option key (hold, speak, release). Both are changeable in Settings → Hotkeys.
- The pill: a small floating capsule at the bottom centre of the screen that shows frequency bars while recording, a shimmer while transcribing, then the text is pasted into the focused app. See `docs/prototypes/p10-pill-animations.html` and `src/renderer/pill/`.
- Pipeline: audio → speech-to-text model → optional cleanup model (fixes punctuation, filler words, applies the Dictionary) → paste. History keeps every dictation.
- Providers: **Vercel AI Gateway** (one key, many labs, reports cost) or any **OpenAI-compatible** endpoint (base URL + key). Keys have a user-given name. Mock models, logos and prices: `docs/prototypes/ui2/data/models.js`, `logos.js`. Read `docs/prototypes/ui2/data/FACTS.md` for the model and key pages.
- Without a key nothing transcribes, so any test before the key step must be simulated (the mic level test is real audio, the paste test can show a canned sentence). After the key step, a "first real dictation" can run.

## Look

Same look as the shipped app. Start from `src/renderer/app/globals.css` (copy the exact `:root` and `[data-theme='gradient']` tokens, the easings `--out`, `--spring-soft`, `--spring`) and `docs/prototypes/ui1-shell.html`. Near-black and grays, 12 to 14 px text, sparing accent. Every colour is a token. Use shadcn-like parts (Button, Card, Badge, Input, Kbd, Progress, Tabs) so each maps to a component. Ship less: no filler text, no helper sentence under every field.

Motion: soft spring for things that appear, press scales 0.96, step transitions slide and crossfade, the mic meter reacts to real audio. Nothing loops unless work runs. `prefers-reduced-motion` turns motion off.

## Rules for your file

- One self-contained file `docs/prototypes/onboarding/<letter>.html`, no network, no CDN, opens from `file://` and inside an iframe. Inline SVG icons.
- Real microphone with `navigator.mediaDevices.getUserMedia({audio:true})` and an `AnalyserNode`. If it is unavailable or denied, show the denied state with the System Settings path and a "Simulate" link so the prototype stays clickable. Stop the tracks when leaving the step.
- Simulate permission states with a small, clearly prototype-only control (for example a corner menu: Not asked / Denied / Granted) so the user can see every state. Show the "denied" state, the "waiting for System Settings" state, and the "granted" state.
- Simulate the hotkey: pressing ⌥D or holding right Option inside the page starts a fake recording in a pill at the bottom, then "pastes" a canned sentence into the test text box. Also a button for users who do not want to press keys.
- The whole flow is clickable from the first intro screen to "You're ready" with Back and Continue. A `#step=<id>` hash jumps to a step, so screenshots are easy.
- Fits 900 × 640 without horizontal scroll and still looks right at 1200 × 860.
- Verify it yourself: open it headless (Playwright is in the repo, `node_modules/playwright`), take a screenshot of each step into `/private/tmp/claude-501/-Users-cmglezpdev--t3-worktrees-openyap-t3-6d264d73-64e8dd592ac5a211/d5fe6def-ec22-438f-a259-c49519252b98/scratchpad/shots/<letter>/`, and check there are no console errors. Fix what looks wrong.

Report: the idea of your variant in two sentences, its trade-offs, the screenshot paths, and anything you could not do.
