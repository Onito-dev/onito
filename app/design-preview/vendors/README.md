# Publisher storefront preview

- Directory: `/design-preview/vendors`
- Conceptual Himero page: `/design-preview/vendors/himero`
- Fictional Choobin page: `/design-preview/vendors/choobin`

`vendor-data.ts` owns the publisher configuration schema, defaults and validation. Each publisher selects a base template, accent, cover copy and an ordered list of visible sections. The `registry` in `vendors-preview.tsx` renders the supported section components. To add a custom section, extend `BlockKind`, provide its label and add its component to the registry; existing publishers need not enable it.

The editor is a demonstrator, accessible to anyone viewing this preview. It previews changes, rolls them back on cancel/Escape, and saves validated settings to a separate localStorage key for each publisher. It does not edit server data or provide a production admin permission model. A production integration would load these configurations from the publisher record and save through authorized management APIs.

The Himero identity is only a concept based on the user's raven cue, using a generic Lucide bird symbol. Choobin is fictional. Copy, images and product assignments are illustrative, not official publisher information. The shared shop, search, theme and demo cart remain part of Onito.
