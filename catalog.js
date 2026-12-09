// Satu kode unik = satu SKU. Label SKU tidak membutuhkan alamat box.
export function uniqueSku(items) {
  const byCode = new Map();
  for (const it of items) {
    const c=String(it.c ?? '').trim();
    if(c && !byCode.has(c)) byCode.set(c,{...it,c});
  }
  return [...byCode.values()];
}
export function catalogStats(items, assign={}, slots=[]) {
  const list=uniqueSku(items), valid=new Set(slots.map(x=>x.code));
  const assigned=new Set(Object.entries(assign).filter(([k])=>valid.has(k)).flatMap(([,a])=>a));
  return {total:list.length,duplicates:items.length-list.length,active:list.filter(i=>i.active!==false).length,
    sourceMapped:list.filter(i=>i.ar||i.gr).length,proposed:list.filter(i=>assigned.has(i.c)).length,
    unplaced:list.filter(i=>!assigned.has(i.c)).length,labels:list.length,
    units:[...new Set(list.map(i=>i.u))].sort(),moving:list.filter(i=>i.x>0).length};
}
export function skuLabels(items,slotOf={},options={}) {
  const {q='',rack='all',active='all'}=options, term=q.trim().toUpperCase();
  return uniqueSku(items).filter(i=>(!term||`${i.c} ${i.n} ${i.bc||''}`.toUpperCase().includes(term))&&
    (active==='all'||(active==='yes'?i.active!==false:i.active===false))&&
    (rack==='all'||(rack==='none'?!slotOf[i.c]:String(slotOf[i.c]||'').startsWith(rack))))
    .sort((a,b)=>a.c.localeCompare(b.c)).map(i=>({kind:'sku',id:i.c,name:i.n,unit:i.u,slot:slotOf[i.c]||'',zone:i.z||'',active:i.active!==false}));
}
export function qrTarget(base,row) {
  const url=new URL(base);if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw Error('Alamat QR harus berupa HTTP/HTTPS tanpa kredensial.');
  url.search='';url.hash='';url.pathname=url.pathname.replace(/\/$/,'')+'/';url.searchParams.set(row.kind==='sku'?'sku':'loc',row.id);return url.href;
}
export function labelBatch(rows,page=1,size=24) {
  size=Math.max(1,Math.min(192,Math.floor(Number(size)||24)));
  const pages=Math.max(1,Math.ceil(rows.length/size));page=Math.max(1,Math.min(pages,Math.floor(Number(page)||1)));
  const offset=(page-1)*size;return {rows:rows.slice(offset,offset+size),page,pages,size,start:rows.length?offset+1:0,end:Math.min(offset+size,rows.length),total:rows.length};
}
