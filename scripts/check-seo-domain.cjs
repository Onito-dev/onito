// Use the installed compiler in this test process, including Nest decorators.
const ts = require('typescript');
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
// The production backend uses Node directly, without this test's TS hook.
const runtime = spawnSync(process.execPath, ['-e', "require('@onito/shared-types'); require('@onito/shared-types/seo');"], { encoding: 'utf8', windowsHide: true });
if (runtime.status !== 0) throw new Error(runtime.error?.message || runtime.stderr);
require.extensions['.ts'] = (module, filename) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
      experimentalDecorators: true, emitDecoratorMetadata: true, esModuleInterop: true,
    },
  });
  module._compile(outputText, filename);
};
require('./check-seo-domain.ts');
