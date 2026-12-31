import {copyFile,mkdir} from 'node:fs/promises'
const folder='public/ocr'
await mkdir(folder,{recursive:true})
for(const path of [
  'tesseract.js/dist/worker.min.js',
  'tesseract.js-core/tesseract-core-lstm.wasm.js',
  '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'
]) await copyFile('node_modules/'+path,folder+'/'+path.split('/').pop())
