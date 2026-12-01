// Wraps ts-jest so ESM-only dependencies (NestJS 12+) can run under Jest's CommonJS runtime.
// `import.meta.url` is a syntax error in CommonJS, so it is rewritten to the CJS equivalent.
const { readFileSync } = require('node:fs');
const { TsJestTransformer } = require('ts-jest');

// Included in the cache key so editing this file invalidates stale transforms.
const SELF_SOURCE = readFileSync(__filename, 'utf8');

// `const require = createRequire(import.meta.url)` would redeclare CommonJS's own `require`.
const CREATE_REQUIRE =
  /const require = \(0, \w+\.createRequire\)\(import\.meta\.url\);?/g;
const IMPORT_META_URL = /import\.meta\.url/g;
const CJS_FILE_URL = "require('node:url').pathToFileURL(__filename).href";

module.exports = {
  createTransformer(options) {
    const inner = new TsJestTransformer(options);
    return {
      canInstrument: inner.canInstrument,
      getCacheKey: (...args) =>
        `esm-compat:${SELF_SOURCE.length}:${inner.getCacheKey(...args)}`,
      process(sourceText, sourcePath, transformOptions) {
        const result = inner.process(sourceText, sourcePath, transformOptions);
        if (typeof result.code === 'string') {
          return {
            ...result,
            code: result.code
              .replace(CREATE_REQUIRE, '')
              .replace(IMPORT_META_URL, CJS_FILE_URL),
          };
        }
        return result;
      },
    };
  },
};
