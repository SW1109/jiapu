import { mkdirSync, copyFileSync, cpSync } from 'node:fs'
mkdirSync('dist/ocr', { recursive: true })
for (const path of [
  'tesseract.js/dist/worker.min.js',
  'tesseract.js-core/tesseract-core-lstm.wasm.js',
  '@tesseract.js-data/chi_sim/4.0.0_best_int/chi_sim.traineddata.gz',
]) {
  copyFileSync('node_modules/' + path, 'dist/ocr/' + path.split('/').at(-1))
}
for (const path of ['cmaps', 'wasm', 'standard_fonts'])
  cpSync('node_modules/pdfjs-dist/' + path, 'dist/' + path, { recursive: true })
