# Accepted design choices

The audit reports none of these. Add a line when the user keeps a finding as it is: the file, what stays, and why.

Hand edits in `components/ui` that fix a real problem, so the `vendor` check does not count them:

- `components/ui/sonner.tsx`: no `next-themes`. The app has no theme provider, and its themes are `data-theme` on `<html>`.
- `components/ui/sidebar.tsx`: no cookie, because the app saves the sidebar state in its settings. ⌘B also works with Caps Lock. `SidebarInset` is a `div`, because each page brings its own `<main>`.
