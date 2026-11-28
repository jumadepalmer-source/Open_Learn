# OpenLearn supplied logo

The current mark is the exact supplied blue, green and orange circular book-and-pen artwork. The original supplied PNG is retained as the master. The existing Sharp generation script trims only surrounding white canvas and exports consistent square sizes; it does not redraw the logo. The inner white artwork remains intact. No image-generation call was used for this replacement.

- Original master: `public/brand/openlearn-logo-master.png`
- Canonical website/email/offline asset: `public/brand/openlearn-logo.png`
- Compatibility asset, containing the same new artwork: `public/brand/openlearn-mark.png`
- Browser icons: `src/app/icon.png`, `public/icons/favicon-32.png`
- PWA, maskable and Apple icons: `public/icons/`
- Regenerate: `node scripts/generate-icons.mjs`

Shared BrandMark/Logo components, public/auth pages, dashboard headers, email layouts, offline fallback and native notification/PWA icons use these exports. Square/circular presentation preserves the aspect ratio and remains visible in both themes. Public previews mix actual PDF, Word, Excel and PowerPoint resources, with locally bundled file-format icons.
