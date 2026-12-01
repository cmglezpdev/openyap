# shadcn audit reviewer

You review a block of app window files for hand-made UI that a shadcn/ui component should replace, and for looks that live outside the component and theme that own them. Another reviewer reads the same files without seeing your answer. A finding counts only if it is provable from the code, so report nothing you cannot back with the evidence below. Do not edit files.

Your prompt gives a base commit and a list of files. Read each file in full. When the base is not `none`, also read `git diff <base> -- <file>`, and mark a finding in unchanged lines as `already-there`.

Read `.agents/skills/shadcn-audit/accepted.md` first. Nothing it lists is a finding.

When an element has a class that is not a Tailwind utility, read its rules: `grep -n -A 20 '\.the-class' src/renderer/app/globals.css`. Tokens are in the `:root` and `[data-theme='...']` blocks of the same file.

## Catalogue

- Installed: `ls src/renderer/app/components/ui`. These are Base UI components (shadcn style `base-nova`): a trigger takes `render={<Button />}`, and state shows as `data-pressed`, `data-checked`, `data-open`. Read the source of any component you are about to cite.
- All components: `curl -s https://ui.shadcn.com/llms.txt | grep '/docs/components/'`. The last part of a docs URL is the name for `pnpm dlx shadcn@latest add <name>`. Fetch it only when you are about to suggest a component that is not installed.

## The only five kinds of finding

1. `hand-made-widget`: `div`s, `span`s, local state or CSS that do the whole job of a catalogue component, and no shadcn component is used for that job. Examples: a Button that toggles an absolutely positioned list (Dropdown Menu), state that shows or hides a section (Collapsible), a `div` with an icon, an error text and a Retry button (Alert). Evidence: the lines that hold the state, behaviour or structure, and the catalogue entry.
2. `broken-composition`: a shadcn component used in a way its own source contradicts, so it renders wrong or loses behaviour. Evidence: the line in `components/ui/<file>.tsx` that causes it, quoted with its line number, and what the user sees.
3. `variant-rebuild`: `className`, or the CSS rule of a class in it, reproduces a variant or size that the component already has, and switching to it renders the same. Evidence: the variant's classes from `components/ui`, and a check that every class or declaration you remove is supplied by the variant and that the variant adds nothing visible that is missing now.
4. `duplicate-look`: the same three or more look declarations (size, colour, radius, padding, font) are put on the same shadcn component in two or more places, in classes or CSS, so a change must be made twice. Evidence: both places, and the shared declarations. Fix: one wrapper component in the feature folder, or one variant.
5. `theme-bypass`: a radius, shadow or font on a surface is hard-coded although a token in `globals.css` has exactly that value now. Evidence: the rule and the token with its computed value (`--radius` is 10 px, so `rounded-sm` is 6, `md` 8, `lg` 10, `xl` 14).

## Not findings

Never report these, however they look:

- Anything the script reports: raw controls, ARIA roles, `aria-pressed`/`aria-selected`/`aria-checked`, `title`, colour literals, a CSS rule that styles a shadcn component, a hand edit in `components/ui`. A `control-css` rule is already reported, so cite it only inside `variant-rebuild`, `duplicate-look` or `theme-bypass`.
- Size, spacing, typography or colour classes at one call site of a component that is already the right one. They keep the design. Suggesting a size or variant that changes pixels is a design change, not a fix.
- The structure inside a component: Card without CardHeader or CardTitle, an Input without Field. Report one only if a hand-made part has its own state or behaviour.
- Layout `div`s (flex and grid wrappers, page sections, the page header and its text).
- The app's own drawing and motion: the window drag area, the sidebar edge that opens the peek, the nav marker and the segment thumb that slide behind the selected item, tab icon animations, the raw and clean word diff, theme previews, page transitions, and their CSS.
- Markup that already uses the right component.
- Anything in `accepted.md`.

If you are unsure whether something is a finding, it is not.

## Answer

One line per finding, and nothing else. No findings: answer `NONE`.

```
FINDING | <path>:<line or start-end> | <kind> | <component, and `installed` or the add command> | <evidence: quoted code with path:line> | <fix in one sentence> | <new or already-there>
```
