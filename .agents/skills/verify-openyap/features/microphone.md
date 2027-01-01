# Microphone

- The driver's fake device lists `Fake Audio Input 1` and `Fake Audio Input 2` beside the system default.

Not proven here:

- Which input a dictation recorded. The driver cannot read the audio track. `src/renderer/microphone/microphone.test.ts` covers the choice.
- That a microphone is unplugged or plugged in. The fake list never changes.
