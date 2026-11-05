// Editor serialization and the storefront renderer must agree on persisted text.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
for (const ext of ['.ts', '.tsx']) {
  require.extensions[ext] = (module, filename) => {
    const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      fileName: filename, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    });
    module._compile(outputText, filename);
  };
}
require.extensions['.css'] = module => { module.exports = { __esModule: true, default: new Proxy({}, { get: (_, name) => String(name) }) }; };
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { MarkdownManager } = require('@tiptap/markdown');
const { richTextExtensions } = require('../packages/rich-text/src/extensions.ts');
const { RichText } = require('../packages/rich-text/src/viewer.tsx');
const { normalizeMarkdown } = require('../packages/rich-text/src/normalize.ts');

const manager = new MarkdownManager({ extensions: richTextExtensions() });
const markdown = '# معرفی\n\n**پررنگ و *کج*** و <u>زیرخط</u> و ~~خط‌خورده~~\n\n- مورد اول\n  - مورد تو در تو\n- مورد دوم\n\n1. مرحله اول\n2. مرحله دوم\n\n> نقل‌قول\n\n[راهنما](https://example.com)\n\n| نام | مقدار |\n| --- | --- |\n| زمان | ۶۰ |\n\n---';
const stored = manager.serialize(manager.parse(markdown));
const reopened = manager.serialize(manager.parse(stored));
assert.equal(reopened, stored, 'reopening a saved document must preserve formatting');
const html = renderToStaticMarkup(React.createElement(RichText, { text: stored }));
for (const tag of ['h2', 'strong', 'em', 'u', 'del', 'ul', 'ol', 'blockquote', 'table', 'hr']) {
  assert.match(html, new RegExp(`<${tag}[ />]`), `missing ${tag} in storefront output`);
}
assert.match(html, /href="https:\/\/example.com"/);
assert.match(html, /noopener noreferrer/);
const legacy = renderToStaticMarkup(React.createElement(RichText, { text: 'متن قدیمی\n\n<big>بزرگ</big> و <small>کوچک</small>' }));
assert.match(legacy, /<big>بزرگ<\/big>/);
assert.match(legacy, /<small>کوچک<\/small>/);
const savedLegacy = manager.serialize(manager.parse('متن <big>بزرگ</big> و <small>کوچک</small>'));
assert.match(savedLegacy, /<big>بزرگ<\/big>/);
assert.match(savedLegacy, /<small>کوچک<\/small>/);
assert.equal(normalizeMarkdown('• فهرست قدیمی\n\n```\n• نمونه کد\n```'), '- فهرست قدیمی\n\n```\n• نمونه کد\n```');
const hostile = renderToStaticMarkup(React.createElement(RichText, { text: '<script>alert(1)</script><img src="x" onerror="alert(2)"/><a href="javascript:alert(3)">لینک</a><iframe src="https://evil.test"></iframe>' }));
assert.doesNotMatch(hostile, /<script|onerror|javascript:|<iframe|alert\(/i);
console.log('Rich text: editor round trip, nested formatting, lists, table, legacy content and safe rendering passed.');
