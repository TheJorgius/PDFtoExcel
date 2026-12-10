'use strict';

const path = require('path');
const { convertPdf } = require('../src/convert');

async function main() {
  const [input, outputDirArg, modeArg] = process.argv.slice(2);
  if (!input) {
    console.error('Uso: node tools/convert-cli.js <archivo.pdf> [carpeta-salida] [auto|wise|generic] [--overwrite]');
    process.exit(1);
  }

  const outputDir = outputDirArg ? path.resolve(outputDirArg) : path.dirname(path.resolve(input));
  const mode = modeArg || 'auto';
  const overwrite = process.argv.includes('--overwrite');

  const result = await convertPdf(path.resolve(input), {
    outputDir,
    mode,
    overwrite,
    onProgress: (progress) => {
      if (process.env.VERBOSE) {
        console.log(`[${progress.percent}%] ${progress.message}`);
      }
    },
  });

  console.log(JSON.stringify(result, null, 2));
}

main().catch((error) => {
  console.error('ERROR:', error.message);
  process.exit(1);
});
