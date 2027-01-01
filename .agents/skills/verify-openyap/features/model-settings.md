# Models and API keys

Do not run `configure-models`. Take `providerUrl` from `$C launch` as the base URL of an `OpenAI-compatible` key, with any fixture key. Its models are `whisper-1, OpenAI, No price listed` and `Cleanup, Other, No price listed`.

- `$C requests` shows a key only by its last four characters. `$C grep-data --text <key>` must find no match: keys are encrypted in `secrets.json`.
- With no key, or a gateway key, Speech to text loads the public Vercel catalog over the network. That request does not carry the key, but `Add key` sends a gateway key to the real Vercel, even in this instance.
- An OpenRouter key always goes to the real `openrouter.ai`, even in this instance. A fixture key there proves the refusal. Never `fill` a real key without removing it from `actions.jsonl` afterwards.
- With a real OpenRouter key, audio needs at least $0.50 of balance, even for `:free` speech models.
- A key of another server has no model at first, and the saved model stays in use until you choose one.
- The fake provider accepts every key, so it cannot show a refused key.
- The fake models are never marked `Real-time` or `Real-time only`. See both in the public Vercel catalog, before you add a key.

Not proven here: the Ogg upload. A server of your own gets the recording as WebM. `src/main/models/ogg.test.ts` covers the conversion, and `src/main/models/pipeline.test.ts` the format that each provider kind receives.
