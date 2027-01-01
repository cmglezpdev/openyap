# Dictation

- Confirming before `$C wait-audio` passes ends in `No audio detected` and no provider request. That is the silence path, not a failed delivery.
- One delivery is one `POST /audio/transcriptions` and one `POST /chat/completions`, a session that ends `delivered`, a kept `recordings/<id>.webm`, and the same clipboard SHA-256 as before. `target.bundleId` is `test.clipboard`.
- With no Cleanup model the pill still shows `Cleaning up`. Read `$C requests` to know which path ran.
- For overlapping dictations, launch with `--provider-delay 2000` and wait for `[data-state="transcribing"]` before the second recording. They are delivered in spoken order.
- A cancelled recording makes no request, and leaves no file unless `Save cancelled dictations` is on and it lasted at least 1 second. Then its History row reads `Cancelled` and offers `Transcribe`. `$C wait-audio` can pass sooner than that, so sleep a second before the cancel. A failed one keeps its audio, and so does one whose cleanup failed.
