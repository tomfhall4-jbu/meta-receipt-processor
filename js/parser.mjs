// Monetary values are integer cents; never infer missing amounts.
export function cents(s) {
  const m=String(s).trim().match(/^\$\s*([\d,]+)\.(\d{2})$/);
  if(!m) return null;
  const n=Number(m[1].replaceAll(',',''))*100+Number(m[2]);
  return Number.isSafeInteger(n)?n:null;
}
export const money=n=>n==null?'':(n/100).toFixed(2);
export function glFor(name,codes) {
  const hits=['TUG','GRAD','OUG'].filter(k=>new RegExp('(^|[^A-Za-z0-9])'+k+'($|[^A-Za-z0-9])','i').test(name));
  return hits.length===1?(codes[hits[0]]||''):'';
}
// Input: pages of positioned text runs, x/y measured in PDF points from top left.
export function lines(runs) {
  const groups=[];
  for(const r of [...runs].filter(r=>r.text.trim()).sort((a,b)=>a.y-b.y||a.x-b.x)){
    let g=groups.at(-1);
    if(!g||Math.abs(g.y-r.y)>2){g={y:r.y,parts:[]};groups.push(g);}
    g.parts.push(r);
  }
  return groups.map(g=>{
    const p=g.parts.sort((a,b)=>a.x-b.x);
    return {y:g.y,x:p[0].x,text:p.map(r=>r.text.trim()).join(' '),parts:p};
  });
}
const cash=/^\$\s*[\d,]+\.\d{2}$/;
const datePattern=/\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},\s+\d{4}(?:,\s+\d{1,2}:\d{2}\s*[AP]M)?/i;
export function parsePage(runs) {
  const rows=lines(runs), ref=rows.map(r=>r.text).join('\n').match(/Reference Number:\s*([A-Z0-9-]+)/i)?.[1]||'';
  const heading=rows.findIndex(r=>r.text==='Campaigns');
  const header=rows.slice(0,heading<0?rows.length:heading);
  const dateRow=header.findIndex(r=>r.text.includes('Invoice/Payment Date'));
  const date=header.slice(Math.max(0,dateRow),dateRow+5).map(r=>r.text).join(' ').match(datePattern)?.[0]||'';
  const paid=header.find(r=>r.parts.some(p=>/^(Paid|Failed|Pending|Refunded)$/i.test(p.text.trim())));
  const status=paid?.parts.find(p=>/^(Paid|Failed|Pending|Refunded)$/i.test(p.text.trim()))?.text.trim()||'Unknown';
  const totals=paid?header.filter(r=>r.y>=paid.y&&r.y<paid.y+70).flatMap(r=>r.parts).filter(p=>cash.test(p.text.trim())):[];
  const total=totals.length===1?cents(totals[0].text):null;
  if(heading<0) throw Error('Campaigns section not found');
  const left=rows[heading].x;
  const footer=rows.findIndex((r,i)=>i>heading&&/^Meta Platforms, Inc\.|^Powered by TCPDF/.test(r.text));
  const body=rows.slice(heading+1,footer<0?undefined:footer);
  const anchors=body.filter(r=>Math.abs(r.x-left)<6&&/^From\s/i.test(r.text));
  const items=[];
  for(const a of anchors){
    const i=body.indexOf(a);
    // Campaign headings are left aligned; ad set details are indented.
    const prev=body.slice(0,i).filter(r=>Math.abs(r.x-left)<6&&!/^From\s/i.test(r.text)&&!cash.test(r.text)).at(-1);
    if(!prev) continue;
    const parts=body.filter(r=>r.y>=prev.y-2&&r.y<=a.y+3).flatMap(r=>r.parts);
    const amounts=parts.filter(p=>cash.test(p.text.trim()));
    const name=prev.parts.filter(p=>!cash.test(p.text.trim())).map(p=>p.text.trim()).join(' ');
    if(name&&amounts.length===1) items.push({name,amount:cents(amounts[0].text)});
  }
  const sum=items.reduce((a,b)=>a+b.amount,0);
  const issues=[];
  if(status.toLowerCase()!=='paid')issues.push('Payment status: '+status+' — excluded from accounting exports');
  if(!ref)issues.push('Missing reference number');
  if(!date||!Number.isFinite(Date.parse(date)))issues.push('Missing or invalid payment date');
  if(total===null)issues.push('Paid total not identified uniquely');
  if(!items.length||items.length!==anchors.length)issues.push('Incomplete campaign extraction');
  if(total!==null&&sum!==total)issues.push('Campaign sum does not match paid total');
  return {ref,date,total,sum,status,items:items.sort((a,b)=>a.name.localeCompare(b.name,'en',{sensitivity:'base'})),issues};
}
