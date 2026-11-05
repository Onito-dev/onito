# Shared rich text

`@onito/rich-text/editor` exports the RTL Tiptap editor used by the admin and
publisher panels. It accepts a controlled Markdown string through `value` and
`onChange`; existing product/campaign API fields need no schema migration.

`@onito/rich-text/viewer` exports `RichText` for storefront content and editor
previews. GFM supports nested formatting, lists, tables, and strikethrough.
Raw HTML is parsed and sanitized with a restrictive schema; legacy `big`,
`small`, and underline tags are retained. Never render saved content using
`dangerouslySetInnerHTML`.

The editor supports formatted paste, headings, bold/italic/underline/strike,
lists, quotes, links, tables, undo/redo, preview, Markdown source, and fullscreen.
Data stays local to the form until its existing save action runs. Link editing
and toolbar buttons do not submit the parent form.

Run `npm run test:rich-text` from the repository root to check editor
serialization, reopening, legacy formatting, and safe storefront rendering.
