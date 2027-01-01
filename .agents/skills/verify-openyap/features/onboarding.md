# Setup checklist

Launch with `$C launch --accessibility denied --microphone not-determined`, without `configure-models`. Add the key as in [model-settings.md](./model-settings.md).

- `$C set-microphone` and `$C set-accessibility` stand in for System Settings. The wizard polls every 500 ms, and an Accessibility request turns to Denied after 15 seconds.
- The names of checklist rows include their status, such as `Microphone Done`. Wait for that name after a grant.
- The key and the speech model are required before the last step. In clipboard-only mode its textarea stays empty, so leave with `Skip for now`. Do not fill the textarea and call it a paste.
- Choosing the speech model already saves setup as done. A `reload` or `restart` after it opens History and skips the last step.
- After setup, `$C set-accessibility --value denied` must show the warning above the current page and keep the page and its drafts.
- Check it at 780×540, the smallest window: the footer stays visible.

Not proven here: the real macOS permission dialogs. Never change the user's own permissions.
