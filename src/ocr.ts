import {createWorker,OEM,PSM} from 'tesseract.js'
import {openPdf} from './browserParser'
import {api,isBrowserMode} from './data'
import {originalFile} from './localEngine'

export async function recognizePages(id:string,pages:number[],progress:(text:string)=>void,original?:File,replace=false){
  if(!pages.length)return 0
  const file=original||(isBrowserMode()?await originalFile(id):undefined)
  if(!file&&isBrowserMode())throw Error('Original PDF missing. Reimport this PDF for OCR.')
  const base=location.origin+'/ocr'
  progress('Loading English OCR…')
  const worker=await createWorker('eng',OEM.LSTM_ONLY,{
    workerPath:base+'/worker.min.js',workerBlobURL:false,
    corePath:base+'/tesseract-core-lstm.wasm.js',langPath:base,
    errorHandler:()=>{}
  })
  let doc:Awaited<ReturnType<typeof openPdf>>|undefined
  let recognized=0
  try{
    if(file)doc=await openPdf(await file.arrayBuffer())
    await worker.setParameters({tessedit_pageseg_mode:PSM.AUTO,user_defined_dpi:'250'})
    for(const [i,n] of pages.entries()){
      progress('OCR · Page '+n+' ('+(i+1)+' of '+pages.length+')')
      const canvas=document.createElement('canvas')
      if(doc){
        const page=await doc.getPage(n)
        const size=page.getViewport({scale:1})
        const viewport=page.getViewport({scale:2600/Math.max(size.width,size.height)})
        canvas.width=Math.ceil(viewport.width)
        canvas.height=Math.ceil(viewport.height)
        await page.render({canvas,viewport}).promise
        page.cleanup()
      }else{
        const image=new Image()
        image.src='/api/sources/'+id+'/image/'+n
        await image.decode()
        canvas.width=image.naturalWidth;canvas.height=image.naturalHeight
        canvas.getContext('2d')!.drawImage(image,0,0)
      }
      const result=await worker.recognize(canvas,{rotateAuto:true})
      let text=result.data.text.trim()
      if(!text||result.data.confidence<45){
        await worker.setParameters({tessedit_pageseg_mode:PSM.SPARSE_TEXT})
        const retry=await worker.recognize(canvas)
        if(retry.data.confidence>result.data.confidence||!text)text=retry.data.text.trim()
        await worker.setParameters({tessedit_pageseg_mode:PSM.AUTO})
      }
      canvas.width=canvas.height=0
      if(!/[a-z0-9]{2}/i.test(text))continue
      await api('/sources/'+id+'/ocr',{n,text,replace})
      recognized++
    }
    return recognized
  }finally{
    await worker.terminate()
    await doc?.destroy()
  }
}
