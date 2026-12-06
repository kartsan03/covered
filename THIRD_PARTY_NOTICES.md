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
| `app/_components/ui/mode-toggle.jsx` | `src/components/site/mode-toggle.tsx` |
| `app/_components/ui/separator.jsx` | `src/components/ui/separator.tsx` |
| `app/_components/ui/spinner.jsx` | `src/components/ui/spinner.tsx` |
| `app/_components/ui/theme-provider.jsx` | `src/components/providers/theme-provider.tsx` |
| `app/_components/ui/utils.js` | `src/lib/utils.ts` |

The colour tokens in `app/globals.css` (the `:root` and `.dark` blocks) follow ObsidianUI's `src/app/globals.css`;
the dark `--destructive` is lighter so error text stays readable, and `--signal` is Covered's own.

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

## Geist and Geist Mono (SIL Open Font License 1.1)

Loaded from the `geist` npm package. Copyright (c) 2023 Vercel, in collaboration with basement.studio. The full
licence text ships in `node_modules/geist/LICENSE.txt` and at https://openfontlicense.org.

## Instrument Serif (SIL Open Font License 1.1)

The display font of the home page. Copyright 2022 The Instrument Serif Project Authors
(https://github.com/Instrument/instrument-serif). The font files are in `app/fonts/`, with the full licence text in
`app/fonts/InstrumentSerif-OFL.txt`.

## Under the Wave off Kanagawa (public domain)

The picture behind the home page: Katsushika Hokusai, *Under the Wave off Kanagawa (Kanagawa oki nami ura), also known
as The Great Wave*, from the series *Thirty-six Views of Mount Fuji*, ca. 1830–32, woodblock print. The Metropolitan
Museum of Art, H. O. Havemeyer Collection, Bequest of Mrs. H. O. Havemeyer, 1929 (JP1847), released by the museum as a
public-domain image: https://www.metmuseum.org/art/collection/search/45434. It is resized and saved as WebP in
`public/art/`; the page lays a grain texture over it.
