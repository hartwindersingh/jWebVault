# jWebVault

**Browser-native website archiver for offline HTML capture.** No Node.js, local server, package manager, build step or remote CDN is required.

jWebVault now includes two modes:

- **Standalone dashboard** — open the root `index.html` for local HTML import, optional asset-folder matching, sandboxed preview and single-file export. URL fetch is limited by browser CORS.
- **Chromium capture extension** — use `extension/` to capture the currently rendered active tab with extension host permissions, including accessible cross-origin frames and resources.

## Install the Chromium extension

Works with Chromium-based browsers that support Manifest V3 (Chrome, Edge, Brave, Opera and compatible browsers).

1. Download or clone this repository.
2. Open the browser's extensions page (for example `chrome://extensions`).
3. Enable **Developer mode**.
4. Choose **Load unpacked**.
5. Select the repository's `extension` folder.
6. Open the target website, wait for it to finish loading, then click the jWebVault extension icon.
7. Review capture options and select **Capture current page**.
8. Read the capture report. Use **Preview offline copy** to inspect the result, then **Save HTML** to export one portable HTML file.

No Node.js or build step is involved.

## Capture features

- Captures the live DOM of the active tab, not just the original response source.
- Optional live DOM-mutation highlighting outlines elements as the page updates; the overlay is removed from the exported snapshot.
- Reads current form values, selected options and checked states.
- Attempts to snapshot canvas elements as PNG images.
- Serializes open Shadow DOM roots using declarative shadow DOM templates.
- Captures accessible frames when enabled.
- Embeds fetchable classic JavaScript files. External classic scripts marked async/defer are retained as data URLs to preserve scheduling behavior.
- Embeds linked stylesheets, nested CSS imports, CSS `url(...)` assets, inline styles and common images/media resources.
- Embeds image `srcset` candidates when they can be fetched.
- Offers independent switches for frames, scripts and styles/resources.
- Opens a sandboxed, network-restricted offline preview so broken remote dependencies are easier to identify before saving.
- Produces one HTML file and reports unresolved external references, module graphs, CSP constraints and other known limitations.
- Applies a 20-second per-resource timeout, a 12 MB per-resource cap and an 80 MB resource-total cap to avoid unbounded captures.
- Includes a standalone local-file workflow in the root `index.html`.

## Permissions and privacy

The extension requests `activeTab`, `scripting`, `downloads` and host access to websites. Broad host access is needed to fetch cross-origin page assets from the extension context. Capture begins only when the user presses the extension's capture button. The current implementation processes page content locally in the browser and does not send captures to a jWebVault server. Browser permissions are powerful; install the extension only from source you trust.

## Known limitations

No general-purpose HTML exporter can guarantee that every modern web application will work offline. This build does **not** fully rewrite ES module graphs, dynamic imports, workers, service workers, import maps, runtime code-split chunks, WebSockets, authenticated API/backend calls, origin-bound storage, browser DRM or server-side functionality. Some cross-origin resources may still refuse access, and strict Content Security Policy can block embedded scripts or data URLs. Static URL auditing cannot prove that runtime-generated network calls are absent.

A saved page is a snapshot, not a portable copy of its server. Review the diagnostics and test the saved HTML with networking disabled before relying on it.

## Project layout

```
jWebVault/
├── index.html                 # Standalone local-file dashboard
├── extension/
│   ├── manifest.json          # Manifest V3 extension
│   ├── popup.html
│   ├── popup.css
│   └── popup.js               # Live capture and resource embedding engine
├── README.md
├── LICENSE
└── THIRD_PARTY_NOTICES.txt
```

## Licence

The jWebVault code in this repository is provided under the MIT License. See [LICENSE](LICENSE). Third-party projects are not bundled in the current build; see [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt).

## Author

Hartwinder Singh
