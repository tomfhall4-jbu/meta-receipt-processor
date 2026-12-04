import {parsePage,glFor,money} from './parser.mjs';
const $=id=>document.getElementById(id);
const codes=()=>Object.fromEntries(['TUG','GRAD','OUG'].map(k=>[k,$(k).value.trim()]));
let invoices=[], errors=[], busy=false, timer;
function notify(s){$('toast').textContent=s;$('toast').style.display='block';clearTimeout(timer);timer=setTimeout(()=>$('toast').style.display='none',1800);}
async function copy(s){try{await navigator.clipboard.writeText(s);notify('Copied');}catch{notify('Clipboard unavailable. Select and copy manually.');}}
function el(tag,text,cls){const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;}
function btn(text,fn,cls){const b=el('button',text,cls);b.type='button';b.onclick=fn;return b;}
const valid=d=>!d.issues.length;
const values=d=>d.items.map(i=>[i.name,money(i.amount),glFor(i.name,codes())]);
const tsv=rs=>rs.map(r=>r.join('\t')).join('\n');
const all=()=>invoices.filter(valid).flatMap(values);
function render(){
 $('results').hidden=!invoices.length&&!errors.length;
 $('count').textContent=invoices.length;$('items').textContent=invoices.reduce((n,d)=>n+d.items.length,0);
 $('reconciled').textContent=invoices.filter(valid).length+' / '+invoices.length;
 $('errors').replaceChildren(...errors.map(s=>el('div',s,'error')));
 $('rows').replaceChildren();
 for(const d of invoices){
  const tr=el('tr',null,'invoice'),td=el('td'),bar=el('div',null,'invoice-bar');td.colSpan=3;tr.append(td);td.append(bar);
  bar.append(btn(d.ref||'Unknown reference',()=>copy(d.ref)),el('span',d.date+' · '+d.items.length+' line items · '+money(d.total)),el('span',valid(d)?'Reconciled':'Review required',valid(d)?'ok':'bad'));
  const actions=el('div',null,'actions');
  if(valid(d)){actions.append(btn('Copy rows',()=>copy(tsv(values(d)))),btn('Names',()=>copy(values(d).map(r=>r[0]).join('\n'))),btn('Amounts',()=>copy(values(d).map(r=>r[1]).join('\n'))),btn('GL codes',()=>copy(values(d).map(r=>r[2]).join('\n'))));}
  bar.append(actions);$('rows').append(tr);
  if(!valid(d)){const r=el('tr'),c=el('td',d.issues.join('; ')+' — '+d.source,'bad');c.colSpan=3;r.append(c);$('rows').append(r);}
  for(const row of values(d)){const r=el('tr');row.forEach((v,i)=>{const c=el('td',null,'cell'+(i===1?' amount':''));c.append(btn(v,()=>copy(v),'cell-btn'));r.append(c);});$('rows').append(r);}
 }
 for(const id of ['copyAll','csv','html'])$(id).disabled=!all().length||busy;
 $('clear').disabled=busy;
}
async function process(files){
 if(busy)return;busy=true;render();$('progress').textContent='Loading PDF and ZIP libraries…';
 try{
  const {pdfFiles,readPages}=await import('./files.mjs');let n=0;
  for await(const f of pdfFiles(files)){
   $('progress').textContent='Processing '+(++n)+': '+f.name;
   if(f.error){errors.push(f.name+': '+f.error);continue;}
   try{
    const pages=await readPages(f.bytes);
    if(pages.length!==1)throw Error('Multi-page PDF not supported in this version; upload individual one-page receipts.');
    const d={...parsePage(pages[0]),source:f.name};
    if(d.ref&&invoices.some(x=>x.ref===d.ref)){errors.push(f.name+': duplicate reference '+d.ref+'; skipped.');continue;}
    invoices.push(d);
   }catch(e){errors.push(f.name+': '+e.message);}
  }
 }catch(e){errors.push('Unable to load or process files: '+e.message);}
 finally{busy=false;invoices.sort((a,b)=>(Date.parse(a.date)||0)-(Date.parse(b.date)||0)||a.ref.localeCompare(b.ref));$('progress').textContent='Processing complete.';$('files').value='';render();}
}
$('files').onchange=e=>process([...e.target.files]);
const drop=$('drop');drop.ondragover=e=>{e.preventDefault();drop.classList.add('active');};drop.ondragleave=()=>drop.classList.remove('active');drop.ondrop=e=>{e.preventDefault();drop.classList.remove('active');process([...e.dataTransfer.files]);};
function saveCodes(){try{if($('remember').checked)localStorage.setItem('meta-gl-v1',JSON.stringify(codes()));else localStorage.removeItem('meta-gl-v1');}catch{}}
try{const stored=JSON.parse(localStorage.getItem('meta-gl-v1')||'null');if(stored){$('remember').checked=true;for(const k of ['TUG','GRAD','OUG'])$(k).value=stored[k]||'';}}catch{}
for(const k of ['TUG','GRAD','OUG'])$(k).oninput=()=>{saveCodes();render();};
$('remember').onchange=saveCodes;
$('clear').onclick=()=>{invoices=[];errors=[];$('progress').textContent='';render();};
$('copyAll').onclick=()=>copy(tsv(all()));
function download(name,content,type){const url=URL.createObjectURL(new Blob([content],{type}));const a=el('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
const csvCell=s=>'"'+(/^[=+\-@\t\r]/.test(s)?"'"+s:s).replaceAll('"','""')+'"';
$('csv').onclick=()=>download('meta-receipts.csv',[['Campaign name','Amount','GL code','Reference','Payment date'],...invoices.filter(valid).flatMap(d=>values(d).map(r=>[...r,d.ref,d.date]))].map(r=>r.map(csvCell).join(',')).join('\r\n'),'text/csv;charset=utf-8');
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
$('html').onclick=()=>{
 const rows=invoices.filter(valid).map(d=>'<tr class="invoice"><th colspan="3">'+esc(d.ref+' — '+d.date+' — '+d.items.length+' line items')+'</th></tr>'+values(d).map(r=>'<tr>'+r.map(v=>'<td><button data-copy="'+esc(v)+'">'+esc(v)+'</button></td>').join('')+'</tr>').join('')).join('');
 const html='<!doctype html><html lang="en"><meta charset="utf-8"><title>Meta receipt line items</title><style>body{font:14px system-ui;margin:32px}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ccc;text-align:left;padding:8px}td:nth-child(2){text-align:right}button{font:inherit;border:0;background:none;cursor:pointer;text-align:inherit;width:100%;padding:6px}button:hover{background:#e8effa}.invoice{background:#e8edf4}#status{position:fixed;bottom:10px;right:10px;background:#222;color:white;padding:8px}</style><h1>Meta receipt line items</h1><p>Reconciled invoices only. Click a value to copy.</p><table><thead><tr><th>Campaign name</th><th>Amount</th><th>GL code</th></tr></thead><tbody>'+rows+'</tbody></table><div id="status" role="status" hidden></div><script>document.addEventListener("click",async e=>{const b=e.target.closest("[data-copy]");if(!b)return;const s=document.getElementById("status");try{await navigator.clipboard.writeText(b.dataset.copy);s.textContent="Copied";}catch{const t=document.createElement("textarea");t.value=b.dataset.copy;document.body.append(t);t.select();s.textContent=document.execCommand("copy")?"Copied":"Copy failed";t.remove();}s.hidden=false;setTimeout(()=>s.hidden=true,1500);});<\/script></html>';
 download('meta-receipts.html',html,'text/html;charset=utf-8');
};
render();
