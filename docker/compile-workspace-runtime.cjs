// Next.js consumes workspace TypeScript directly. The backend's plain Node.js
// process needs compiled CommonJS packages, including their relative imports.
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function compileWorkspaceRuntime(destination) {
  const root = path.resolve(__dirname, '..');
  for (const name of ['shared-types', 'logger']) {
    const source = path.join(root, 'packages', name);
    const output = path.join(destination, name);
    const config = ts.readConfigFile(path.join(source, 'tsconfig.json'), ts.sys.readFile);
    if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, '\n'));
    const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, source, {
      module: ts.ModuleKind.CommonJS,
      moduleResolution: ts.ModuleResolutionKind.Node10,
      rootDir: path.join(source, 'src'),
      outDir: path.join(output, 'src'),
      noEmit: false,
      noEmitOnError: true,
      declaration: false,
      incremental: false,
      sourceMap: false,
    });
    const program = ts.createProgram(parsed.fileNames, parsed.options);
    const result = program.emit();
    const errors = [...parsed.errors, ...ts.getPreEmitDiagnostics(program), ...result.diagnostics]
      .filter(diagnostic => diagnostic.category === ts.DiagnosticCategory.Error);
    if (errors.length || result.emitSkipped) {
      throw new Error(ts.formatDiagnosticsWithColorAndContext(errors, {
        getCanonicalFileName: file => file,
        getCurrentDirectory: () => root,
        getNewLine: () => '\n',
      }));
    }

    const manifest = JSON.parse(fs.readFileSync(path.join(source, 'package.json'), 'utf8'));
    manifest.type = 'commonjs';
    manifest.main = manifest.main.replace(/\.ts$/, '.js');
    if (manifest.exports) {
      manifest.exports = Object.fromEntries(Object.entries(manifest.exports)
        .map(([key, value]) => [key, value.replace(/\.ts$/, '.js')]));
    }
    delete manifest.types;
    delete manifest.devDependencies;
    delete manifest.scripts;
    fs.mkdirSync(output, { recursive: true });
    fs.writeFileSync(path.join(output, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  }
}

module.exports = { compileWorkspaceRuntime };

if (require.main === module) {
  if (!process.argv[2]) throw new Error('Usage: node docker/compile-workspace-runtime.cjs <destination>');
  compileWorkspaceRuntime(path.resolve(process.argv[2]));
}
