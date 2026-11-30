# jWebVault

A compact, browser-only offline HTML archiver. No Node.js, build system, or remote CDN is required.

## Current build

Open `index.html` in a modern Chromium-based browser. Enter a URL and choose **Fetch & capture**, or load an HTML file from disk. Review the preview and capture diagnostics, then export the generated single-file HTML.

## Features

- URL fetch where the destination permits browser CORS access.
- Local HTML import.
- Optional local asset-folder matching for common image, stylesheet, source and script references.
- Best-effort embedding of fetchable images, stylesheets, media and classic scripts.
- Sandboxed preview and single-HTML export.
- Diagnostics for inaccessible resources and module/async/defer scripts.
- No Node.js and no external CDN dependency.

## Important limitations

This is a browser-only capture tool, not a universal website cloning engine. Browsers enforce same-origin and CORS rules, and this page cannot bypass them. The current build does not fully rewrite arbitrary module graphs, dynamic imports, workers, service workers, import maps, runtime-loaded chunks, authenticated API calls, server-side rendering dependencies, or origin-bound storage. Such applications may not work offline even when the HTML and accessible assets are saved. The diagnostics flag some known cases, but cannot prove complete offline functionality.

For broader capture fidelity, integrate the official SingleFile browser extension as the capture engine and retain jWebVault's inspection/validation layer. SingleFile is a separate AGPL-3.0 project; preserve its notices and comply with its licence when incorporating its source.

## Licence

The jWebVault wrapper and interface in this repository are provided under the MIT License. Third-party components retain their own licences; see `THIRD_PARTY_NOTICES.txt`.

## Author

Hartwinder Singh
