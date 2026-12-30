# ProseMirror / minicss prototype

Open `test/content-editor.html` through Laragon (HTTP, not `file://`). This is a WYSIWYG-only editor with paragraph, H1–H3, UL/OL, bold, italic, links, Markdown tables, and uploaded images. Minicss supplies typography, controls and themes; the editor stylesheet supplies layout and ProseMirror selection mechanics.

## Files and integration

- `js/md-svenps-ui.js`: schema, commands, toolbar, Markdown parsing/serialization, upload and host integration.
- `css/md-svenps-ui.css`: editor layout.
- `js/content-editor.js`: source entry that initializes editor roots with `data-content-editor`.
- `js/md-svenps-ui.bundle.js`: generated, minified editor with all ProseMirror and Markdown dependencies included.
- `css/content-editor.css`: compatibility stylesheet for the existing filename.
- `test/content-editor.html`: working prototype loading the local bundle.

Mark the root with `data-content-editor` containing JSON options, the hidden Markdown field with `data-editor-input`, the mount point with `data-editor-mount`, and the status element with `data-editor-status`. Give the field a Laravel `name` (or provide `options.name`) and its initial Markdown value. HTML-escape JSON placed in the attribute. The bundle initializes these roots without a frontend framework. There is no Markdown editing mode or text fallback.

The bundle initializes editor roots when it loads and observes added/removed roots. New roots initialize automatically, removed roots are destroyed, and moved roots retain their controller. Repeated mounting is idempotent. `window.MdSvenpsUI` exposes `mountContentEditor(root, options)`, `initContentEditors(container)`, `destroyContentEditors(container)` and `validateContentEditors(form)`. The controller is also available as `root.mdSvenpsEditor`, with `ready`, `getMarkdown()`, `setMarkdown(markdown, { emit: true, saved: false })`, `validate()`, `save()` and `destroy()`. Use `emit: false` when synchronizing mirrored fields to avoid event loops; both the hidden value and visual content update. `saved: true` marks incoming content as the saved baseline. The editor uses plain JavaScript for status updates and lifecycle, so Alpine would add a dependency and template syntax without replacing any editor behavior.

`options.settings` retains `heading_levels`, `bold`, `italic`, `bullet_list`, `ordered_list`, `link`, `allow_images`, and `allow_tables`. These control the toolbar; the schema preserves all supported content in existing documents. `options.label` names the editable textbox.

Every document change updates the hidden field synchronously and emits bubbling `input` and `change` events. Initial Markdown is preserved verbatim until the first edit; subsequent edits serialize the entire supported document. `save()` sends a same-origin `PATCH` to `saveUrl` with `{ [name]: markdown, action: "save" }`. Set `autosave: true` for a 1.5-second debounce. Successful saves emit `content-saved` with `detail.value`. Requests include the page's `meta[name="csrf-token"]` value. Teardown clears timers, aborts requests and destroys the editor.

Image upload sends multipart `image` to `uploadUrl` and expects JSON `{ "url": "/storage/image.png", "altText": "Description" }`. Pending upload positions follow edits, and insertion does not delete a selection's text. Laravel must implement validation and storage. The demo mocks only `/test-save` and `/test-upload`; uploads display `test/sample-image.svg` and do not store the chosen file.

## Editing behavior

Block actions affect every selected paragraph/list item. Selecting P or a heading lifts selected list items; switching UL/OL splits surrounding lists and joins adjacent lists of the requested type. Clicking the active list format converts the selection to paragraphs. Untouched ordered-list fragments retain their starting number. Enter splits items; an empty item exits its list. Ctrl/Cmd+B/I formats text; Ctrl/Cmd+Z undoes; Ctrl/Cmd+Shift+Z redoes. Ctrl/Cmd+[ and ] adjust list nesting. Link opens an in-page dialog with a URL field and save, cancel, and remove actions. It preserves the editor selection and works without native browser prompts; an empty URL also removes a link.

The minimal schema deliberately omits code, blockquotes, horizontal rules, raw HTML and hard-break nodes. Unsupported Markdown syntax remains literal text where possible, H4–H6 normalize to H3, and soft/hard line breaks normalize to spaces. Supported nested lists and inline marks round-trip. Paste is constrained to the schema. Test migration with representative stored content before replacing a production editor with a broader content set.

## Single-file bundle

Load minicss and the generated editor bundle alongside the editor stylesheet:

```html
<link rel="stylesheet" href="/assets/minicss/minicss.min.css">
<link rel="stylesheet" href="/css/md-svenps-ui.css">
<script src="/js/md-svenps-ui.bundle.js" defer></script>
```

After editing the JavaScript sources, run `npm run build` to regenerate the bundle. `npm ci` installs the pinned build/test dependencies from the lockfile. The generated file includes ProseMirror, Markdown-it, their dependencies, and the editor integration. Serving it needs no npm installation or build on the web server. Keep the source files for maintenance; deploy the bundle, the editor stylesheet, and `minicss.min.css` from minicss's `dist/` directory.

## Laravel/Vite alternative

For Laravel/Vite, move the main JS/CSS into the project's source folders, install the same pinned packages as application dependencies, and initialize each editor root:

```js
import { mountContentEditor } from './md-svenps-ui.js';
import '../css/md-svenps-ui.css';

document.querySelectorAll('[data-content-editor]').forEach(root => {
    root.mdSvenpsEditor = mountContentEditor(root, JSON.parse(root.dataset.contentEditor || '{}'));
});
```

When Vite bundles the source itself, omit the standalone bundle to avoid initializing the editor twice. Keep the demo mocks out of Laravel.

## Checks

`npm ci` then `npm test` runs document/selection tests. Run `npm run build` before `npm run test:browser` to test the current source. Chromium checks the bundled demo using a temporary local server and verifies that the editor and minicss load locally without a frontend-framework CDN. Use `npx playwright install chromium` if needed, or set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to an existing compatible executable. The browser script checks interactions and writes light/dark/mobile screenshots to ignored `test-results/`.


## Internal page links

Use the optional `internalLinks` setting to let users choose an internal page in the link dialog:

```js
const options = {
    name: 'content',
    settings: { link: true },
    internalLinks: [
        { title: 'Contact', url: '/contact' },
        { title: 'Kostprijs', url: '/zomerkamp/kostprijs' }
    ]
};
```

Include these options in the root's `data-content-editor` JSON or pass them to `mountContentEditor(root, options)` for a dynamically created editor. Each entry contains a page title and a full root-relative URL. The host application supplies the list and decides which pages are available; the editor does not query an endpoint or depend on application models.

Click the link toolbar button and choose a page under **Interne pagina**. Selecting a page fills the **Link-URL** field. Selected text or a custom link label is preserved; if the label is empty, the page title is used. External links can still be entered manually. Editing the URL updates the selected page when it matches a supplied path.

Only valid internal paths are offered. External URLs, protocol-relative URLs, backslashes, control characters and entries without a title are excluded from the page list. Titles are inserted as plain text, never HTML. Link targets still pass through the editor's URL validation.

The resulting content remains ordinary Markdown:

```markdown
[Kostprijs](/zomerkamp/kostprijs)
```

No page IDs or executable directives are stored. Existing links are not automatically rewritten when a page URL changes.

When `internalLinks` is omitted or contains no valid entries, the internal-page selector is hidden and the existing link dialog remains available. Existing integrations therefore do not need to supply this option.

After updating the source, run `npm ci`, `npm test` and `npm run build`; use `npm run test:browser` to check dialog interaction and Markdown synchronization. Applications that deploy copied assets must copy the rebuilt `js/md-svenps-ui.bundle.js`, `css/md-svenps-ui.css`, and `minicss.min.css` from minicss's `dist/` directory into their asset directories.

## Tables

Enable `settings.allow_tables` to show the table controls. Existing tables are
parsed and preserved regardless of toolbar settings. Insert a table using the
in-page dialog (1-50 rows including the header, 1-20 columns). When the cursor
is in a table, contextual controls add/remove rows and columns, align columns,
delete the table, or continue typing below it. Tab moves forward and adds a row
at the end, Shift+Tab moves back, and Ctrl/Cmd+Enter continues below the table.
The first row is always the header. Row/column operations support undo.

Tables use GitHub-flavored Markdown with one paragraph per cell, including inline
formatting, links and images. Escaped pipes and column alignment round-trip.
Merged cells, nested tables, lists and multiple paragraphs inside cells are not
supported by this storage format. Pasted HTML cells are constrained to the schema.
`prosemirror-tables` 1.7.1 supplies the selection and editing commands and matches
the existing pinned ProseMirror versions. `js/tables.js` handles the Markdown
contract; `js/table-controls.js` handles its toolbar and dialog.

## Forms and layout

Optional `maxLength` (Markdown characters) and `required` options are checked
before native form submission and `save()`. Equivalent attributes are
`data-editor-maxlength` and `data-editor-required`. Hidden or disabled editor
fields are skipped. Invalid fields open their containing details sections and
receive focus. The application must still validate and authorize on the server.

An optional `data-editor-label` names and focuses the textbox. A safe, rendered
`data-editor-fallback` remains visible if initialization fails; it is hidden on
success. The original hidden Markdown value remains intact on failure. Cloned
roots receive unique label/status IDs. Clone unmounted template roots, rather
than already rendered editor DOM.

Use CSS variables `--md-svenps-min-height`, `--md-svenps-surface-min-height` and
`--md-svenps-max-height` for host-specific editor dimensions. Users can drag the
bottom right corner to resize the editor, also beyond the maximum height. Load the
editor stylesheet after minicss. No extra host lifecycle script is needed.
