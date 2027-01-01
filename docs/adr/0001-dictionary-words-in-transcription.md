# 1. Dictionary words in a transcription

- Status: accepted
- Date: 2026-12-31

## Context

The dictionary words must be right in the transcription itself, because the cleanup model is optional. There is no common option for them. Each lab has its own, and a wrong one is ignored or fails the whole dictation.

We sent synthetic speech with three invented names, in Spanish and English, through AI Gateway credits, with a dictionary of 26 words:

| Models                                        | Option             | Names right with the words                                 |
| --------------------------------------------- | ------------------ | ---------------------------------------------------------- |
| OpenAI `gpt-4o-transcribe`                    | `prompt`           | All                                                        |
| OpenAI `gpt-transcribe`                       | `keywords`         | All in 11 of 12 runs                                       |
| OpenAI `whisper-1`, `gpt-4o-mini-transcribe`  | `prompt`           | Some                                                       |
| Google `gemini-3.5-transcribe`, `gemini-transcribe-1`          | `customVocabulary` | All                                                        |
| Mistral `voxtral-*-transcribe-3` and `3.1`    | `contextBias`      | All                                                        |
| Deepgram `nova-3`, `nova-3-medical`           | `keyterm`          | Close in English. Spanish needs a language option          |
| ElevenLabs `scribe-v2`, `scribe-v3`           | `keyterms`         | None: no error and no effect                               |
| AssemblyAI `stt-3.7`, `universal-2`           | `keytermsPrompt`   | Refused without the user's own AssemblyAI key              |
| xAI `grok-stt`                                | `keyterm`          | One at most                                                |
| Microsoft `mai-transcribe-2`, `2.5`           | `phraseList`       | Not known: they refuse our WebM audio even without words   |

No option was tried for Inworld, and Fish Audio has none in the AI SDK.

The size of the list matters too:

- Whisper reads the last 224 tokens of a prompt and drops the rest.
- `gpt-4o-transcribe` bills the prompt. A 6-second clip costs $0.0006 without words, $0.0026 with 896 characters and $0.017 with 8,900.
- `gpt-transcribe` wrote words from the list that nobody said when it got 100 made-up words or more. It fails with 1,000 keywords.
- Google takes 503 words and fails with 2,003. `gpt-4o-transcribe` fails with 39,000 characters.

## Decision

- Send the words only to models whose own option worked: OpenAI, Google and Mistral on AI Gateway.
- Send them as `prompt` to OpenRouter and to OpenAI-compatible servers, whose transcription API is OpenAI's. OpenAI's `gpt-transcribe` gets `keywords` on a compatible server.
- Send at most 896 characters, in dictionary order, to every model. That is Whisper's 224 tokens at about 4 characters each. The words that do not fit reach only the cleanup model.

One limit for every model is a choice. Only Whisper needs 896, but a longer list costs more on some models and made `gpt-transcribe` worse.

## Consequences

- About 75 words of 10 characters reach the transcription. The order of the dictionary decides which.
- A model from another lab transcribes as before, and only cleanup corrects its words.
- To support another lab, prove its option with a real transcription. Then add it to `vocabularies` in `src/main/providers/transcriber.ts` and choose it in `vocabulary` in `src/main/providers/gateway.ts`.
- OpenRouter, OpenAI's own address and other compatible servers were not tried against the real service.
