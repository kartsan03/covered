# Third-party notices

Covered's own code is in this repository. These parts come from other projects, under their own licences.

## ObsidianUI (MIT)

Source: https://github.com/Atharvsinh-codez/ObsidianUI at commit 36313f85a6c105b7c02c523fa6d216fd4d409d7a.
Copied as source into `app/_components/ui/`, with TypeScript types removed and imports made relative. Each file
names its original path in its first lines. Only these files were taken:

| File here | Original |
|---|---|
| `app/_components/ui/alert.jsx` | `src/components/ui/alert.tsx` |
| `app/_components/ui/badge.jsx` | `src/components/ui/badge.tsx` |
| `app/_components/ui/button.jsx` | `src/components/ui/button.tsx` |
| `app/_components/ui/field.jsx` | `src/components/ui/field.tsx` |
| `app/_components/ui/input.jsx` | `src/components/ui/input.tsx` |
| `app/_components/ui/label.jsx` | `src/components/ui/label.tsx` |
| `app/_components/ui/separator.jsx` | `src/components/ui/separator.tsx` |
| `app/_components/ui/spinner.jsx` | `src/components/ui/spinner.tsx` |
| `app/_components/ui/theme-provider.jsx` | `src/components/providers/theme-provider.tsx` |
| `app/_components/ui/utils.js` | `src/lib/utils.ts` |

`app/globals.css` keeps ObsidianUI's colour token names (`--background`, `--primary`, `--border` and the rest), which
these components read; their values, the one light theme and `--signal` are Covered's own.

```text
MIT License

Copyright (c) 2026 ObsidianUI

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Inter (SIL Open Font License 1.1)

The text face of every page and of the share card. Copyright (c) 2016 The Inter Project Authors
(https://github.com/rsms/inter). The pages load the variable font with its optical-size axis, cut to the Latin range,
from `app/fonts/InterVariable-latin.woff2`. The share card (`/card`) uses two static cuts, `Inter-Regular.ttf` (400)
and `Inter-SemiBold.ttf` (600), because the image renderer cannot read a weight axis. The full licence text is in
`app/fonts/Inter-OFL.txt`.

## Geist Mono (SIL Open Font License 1.1)

Sets wallet addresses and transaction signatures. Loaded from the `geist` npm package. Copyright (c) 2023 Vercel, in
collaboration with basement.studio. The full licence text ships in `node_modules/geist/LICENSE.txt` and at
https://openfontlicense.org.

## CoinGecko and GeckoTerminal marks

The grey lockups in `public/brand/` are CoinGecko's and GeckoTerminal's own logos, used unchanged as data attribution
on the share card (`/card`), as CoinGecko's attribution guide allows. They remain the trademarks of their owner and are
not covered by this repository's licence.
