import * as pdfjs from 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.mjs';
import JSZip from 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm';
pdfjs.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.mjs';
export async function* pdfFiles(files){
  for(const f of files){
    try{
      if(/\.pdf$/i.test(f.name)){yield {name:f.name,bytes:new Uint8Array(await f.arrayBuffer())};continue;}
      if(!/\.zip$/i.test(f.name))throw Error('Unsupported file type');
      const z=await JSZip.loadAsync(await f.arrayBuffer());
      const entries=Object.values(z.files).filter(e=>!e.dir&&/\.pdf$/i.test(e.name)&&!e.name.startsWith('__MACOSX/')&&!e.name.split('/').at(-1).startsWith('._'));
      if(!entries.length)throw Error('ZIP contains no PDF receipts');
      if(entries.length>500)throw Error('ZIP exceeds 500 PDF limit');
      for(const e of entries){try{yield {name:e.name,bytes:await e.async('uint8array')};}catch(err){yield {name:e.name,error:err.message};}}
    }catch(err){yield {name:f.name,error:err.message};}
  }
}
export async function readPages(bytes){
  const task=pdfjs.getDocument({data:bytes,isEvalSupported:false});
  try{
    const doc=await task.promise, pages=[];
    for(let i=1;i<=doc.numPages;i++){
      const p=await doc.getPage(i), v=p.getViewport({scale:1}), content=await p.getTextContent();
      pages.push(content.items.filter(t=>t.str&&t.transform).map(t=>{const [x,y]=v.convertToViewportPoint(t.transform[4],t.transform[5]);return {text:t.str,x,y};}));
    }
    return pages;
  }finally{await task.destroy();}
}