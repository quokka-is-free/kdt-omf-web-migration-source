import{nativePrintScale,nativeUnitScale,nativePaper,nativeGroupRanges,nativePropertyValue,nativeObjectValue,formatNativePrintValue}from'./native-print-model.mjs';
const x=value=>value*nativePrintScale.x,y=value=>value*nativePrintScale.y;
const visible=(object,context)=>Number(nativePropertyValue(object.visible??'1',context))!==0;

function printText(object, value) {
 const text = formatNativePrintValue(value, object.format);
 // The I-123 DataWindow prints CYMD using its minute edit mask. Including
 // seconds wraps the time into a second line outside the original cell.
 if (object.kind === 'column' && object.format?.toLowerCase() === '[shortdate] [time]' &&
     object.raw?.['editmask.mask'] === 'yyyy-mm-dd HH:MM') {
  return text.replace(/^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}):\d{2}$/, '$1');
 }
 return text;
}

// I-123 measured on the original PB10.5 form with the A4 virtual printer.
// The group advances 36.24pt per one-row group. The original Tahoma font
// links Hangul to Malgun Gothic at the embedded font sizes below.
const i123Print = Object.freeze({detailAdvance: 0.4, trailerAdvance: -0.08, wrappedLine: 14.4, wrappedPadding: 2,
 textOffset: 0.6, subtotalBackground: '#c8c8c8', linkedSizes: {9:7.56,15:13.44}});
const i123Calibration = schema => schema.name === 'd_i_123_js' ? i123Print : null;
const groupedAttendanceSource = schema => [
  'd_r_110_p_201611', 'd_r_110_p_h_201611',
  'd_r_120_p_201611', 'd_r_120_p_h_201611',
  'd_r_121_p', 'd_r_121_p_h', 'd_r_121_p_201611', 'd_r_121_p_h_201611',
  'd_r_130_p_201611', 'd_r_130_p_h_201611',
  'd_r_140_p_201702',
].includes(schema.name);
const repeatedGroupHeaders = schema => groupedAttendanceSource(schema) || schema.name === 'd_z_980_p1';
const groupedLinkedSizes = {7:6,9:7.56};

function setPrintedText(node, text, object, schema) {
 const compositeWorkSource = /^d_r_230_p[123](?:_h)?_201611$/.test(schema.name);
 const linkedSizes = schema.linkedFontSizes ?? (repeatedGroupHeaders(schema) || compositeWorkSource
  ? groupedLinkedSizes : i123Calibration(schema)?.linkedSizes);
 const size = object.font?.face === 'Tahoma' && (object.font.linkedHangulPoints ?? linkedSizes?.[object.font.points]);
 if (!size) { node.textContent = text; return; }
 for (const part of text.split(/(\p{Script=Hangul}+)/u)) {
  if (!part) continue;
  if (!/^\p{Script=Hangul}+$/u.test(part)) { node.append(part); continue; }
  const run = document.createElement('span');
  run.textContent = part;
  run.style.fontFamily = '"Malgun Gothic",sans-serif';
  run.style.fontSize = `${size}pt`;
  node.append(run);
 }
}
function geometrySchema(schema){
 if(!schema.print.units)return schema;
 const unit=nativeUnitScale(schema.print.units),sx=unit.x/nativePrintScale.x,sy=unit.y/nativePrintScale.y;
 return{...schema,print:{...schema.print,units:0},bands:Object.fromEntries(Object.entries(schema.bands).map(([key,value])=>[key,{...value,height:value.height*sy}])),objects:schema.objects.map(object=>({...object,x:object.x*sx,y:object.y*sy,width:object.width*sx,height:object.height*sy,...(object.x2===undefined?{}:{x2:object.x2*sx,y2:object.y2*sy,weight:object.weight*sy})}))};
}
function color(value,fallback='#000'){
 const number=Number(value);if(!Number.isFinite(number)||number>=16777216||number<0)return fallback;
 return'#'+[number&255,(number>>8)&255,(number>>16)&255].map(part=>part.toString(16).padStart(2,'0')).join('');
}
function defaultMeasure(text,object,calibration){
 const width=x(object.width),lineHeight=Math.max(1,(object.font.points??9)*96/72*1.16);
 if(!text||width<=0)return y(object.height);
 if(!defaultMeasure.canvas&&globalThis.document)defaultMeasure.canvas=document.createElement('canvas');
 const context=defaultMeasure.canvas?.getContext('2d');if(!context)return y(object.height);
 const face=`${object.font.bold?'bold ':''}${object.font.points??9}pt "${object.font.face??'Tahoma'}", "Malgun Gothic", sans-serif`;
 context.font=face;
 const linkedSize=object.font.face==='Tahoma'&&calibration?.linkedSizes[object.font.points];
 if(linkedSize){
  let lines=0;
  for(const line of String(text).replaceAll('\r\n','\n').split('\n')){
   let used=0;lines++;
   for(const character of line){
    context.font=/\p{Script=Hangul}/u.test(character)?`${object.font.bold?'bold ':''}${linkedSize}pt "Malgun Gothic"`:face;
    const advance=context.measureText(character).width;
    if(used&&used+advance>width){lines++;used=0;}
    used+=advance;
   }
  }
  return y(object.height)+(lines>1?calibration.wrappedPadding+(lines-1)*calibration.wrappedLine:0);
 }
 let lines=0;for(const line of String(text).replaceAll('\r\n','\n').split('\n')){
  if(!line){lines++;continue;}let held='';for(const character of line){if(held&&context.measureText(held+character).width>Math.max(1,width-2)){lines++;held=character;}else held+=character;}lines++;
 }return Math.max(y(object.height),Math.ceil(lines*lineHeight));
}
function contextFor(schema,rows,args,row,rowNumber,groups){return{schema,rows,args,row:row??rows[0]??{},rowNumber:rowNumber??1,groups,page:1,pageCount:1};}
function bandItems(schema,band,context,options,baseX=0){
 const result=[],breaks=[];let height=y(schema.bands[band]?.height??0),expansions=[];
 const objects=schema.objects.filter(object=>object.band===band);
 for(const object of objects.filter(object=>object.kind==='report').sort((a,b)=>a.y-b.y)){
  const child=options.children?.[object.dataobject];if(!child)throw new Error('원본 중첩 출력 '+object.dataobject+' 자료가 없습니다.');
  const childContext={...options,children:child.children??options.children};
  const segments=bodySegments(child.schema,child.rows,child.args??options.args,childContext,true);
  const childHeight=segments.reduce((sum,segment)=>sum+segment.height,0);
  expansions.push({object,segments,height:Math.max(y(object.height),childHeight),delta:Math.max(0,childHeight-y(object.height))});
 }
 for(const object of objects){
  const shifted=expansions.filter(entry=>entry.object!==object&&entry.object.y+entry.object.height<=object.y).reduce((sum,entry)=>sum+entry.delta,0);
  const top=y(object.y)+shifted,left=baseX+x(object.x);
  if(object.kind==='report'){
   const nested=expansions.find(entry=>entry.object===object);let offset=top;
   breaks.push(offset);for(const segment of nested.segments){result.push(...segment.items.map(item=>({...item,left:item.left+left,top:item.top+offset})));offset+=segment.height;breaks.push(offset);}
   height=Math.max(height,top+nested.height);continue;
  }
  if(!visible(object,context)&&!String(object.visible).includes('\t'))continue;
  const value=nativeObjectValue(object,context,options.resolveValue),text=printText(object,value);
  const objectHeight=object.kind==='line'?Math.abs(y(object.y2-object.y)):object.autosize?(options.measureText??defaultMeasure)(text,object,i123Calibration(schema)):y(object.height);
  result.push({object,context,left,top,width:x(object.width),height:objectHeight,value});
  if(schema.bands[band]?.autosize)height=Math.max(height,top+objectHeight);
 }
 // DataWindow objects outside a fixed band's printable rectangle are clipped.
 // I101/I131 carry auxiliary Nxx columns below detail.height; those are inputs
 // to displayed expressions, not extra lines on the printed page.
 if (band === 'detail') height += i123Calibration(schema)?.detailAdvance ?? 0;
 if (band === 'trailer.1') height += i123Calibration(schema)?.trailerAdvance ?? 0;
 const clipped=result.filter(item=>item.top<height&&item.top+Math.max(0.01,item.height)>0).map(item=>({...item,height:Math.min(item.height,height-item.top)}));
 return{items:clipped,height,breaks};
}
function splitNestedBand(band){
 const cuts=new Set([0,band.height,...(band.breaks??[])]);
 // Avoid chopping a source text/row at every shape edge. Only use an edge if
 // it does not bisect another text rectangle. Long blank remainder may split.
 const points=[...cuts].sort((a,b)=>a-b).filter(point=>point===0||point===band.height||!band.items.some(item=>!['line','rectangle'].includes(item.object.kind)&&item.top<point-0.1&&item.top+item.height>point+0.1));
 const segments=[];for(let index=1;index<points.length;index++){
  const start=points[index-1],end=points[index];if(end-start<0.01)continue;
  const items=band.items.filter(item=>item.top<end+0.01&&item.top+Math.max(0.01,item.height)>=start).map(item=>({...item,top:item.top-start}));
  segments.push({height:end-start,items,blank:items.length===0});
 }return segments;
}
function bodySegments(schema,rows,args,options,nested=false){
 const segments=[],ranges=nativeGroupRanges(schema,rows),groups=[...(schema.groups??[])].sort((a,b)=>a.level-b.level);
 const append=(band,row,index,extra={})=>{
  if(!schema.bands[band]||schema.bands[band].height===0&&!schema.bands[band].autosize&&!extra.breakBefore&&!extra.breakAfter)return;
  const groupRows=Object.fromEntries(Object.entries(ranges[index]??{}).map(([level,range])=>[level,range.rows]));
  const context=contextFor(schema,rows,args,row,index+1,groupRows),layout=bandItems(schema,band,context,{...options,args});
  const hasNested=schema.objects.some(object=>object.band===band&&object.kind==='report');
  for(const segment of hasNested?splitNestedBand(layout):[layout])segments.push({...segment,...extra,rowIndex:index,band,schema});
 };
 if(nested)append('header',rows[0],0);
 for(const[rowIndex,row]of rows.entries()){
  const opening=groups.filter(group=>ranges[rowIndex]?.[group.level]?.start===rowIndex);
  const breakGroup=opening.some(group=>group.raw?.['newpage']==='yes'||group.raw?.['header.newpage']==='yes');
  // Nested group boundaries at one row start one page together, rather than
  // printing the parent caption alone then breaking again for its child.
  for(const[index,group]of opening.entries())append('header.'+group.level,row,rowIndex,{breakBefore:index===0&&breakGroup});
  append('detail',row,rowIndex);
  for(const group of [...groups].reverse()){const range=ranges[rowIndex]?.[group.level];if(range?.end===rowIndex+1)append('trailer.'+group.level,row,rowIndex,{breakAfter:group.raw?.['trailer.newpage']==='yes'});}
 }
 append('summary',rows[0],0);if(nested)append('footer',rows.at(-1),Math.max(0,rows.length-1));
 return segments;
}
export function layoutNativePrint({schema,rows,args={},children={},resolveValue,measureText,paper}={}){
 if(!schema||!Array.isArray(rows))throw new Error('원본 출력 양식과 자료를 확인해 주세요.');
 const dimensions=nativePaper(schema,{paper});schema=geometrySchema(schema);const options={args,children,resolveValue,measureText};
 const headHeight=y(schema.bands.header?.height??0),footHeight=y(schema.bands.footer?.height??0);
 const capacity=dimensions.height-dimensions.margins.top-dimensions.margins.bottom-headHeight-footHeight;
 if(capacity<=0)throw new Error('원본 출력 머리글과 여백이 용지보다 큽니다.');
 const pages=[];let page;
 const begin=()=>{page={segments:[],used:0,rowIndex:0};pages.push(page);return page;};
 begin();
 const segments=bodySegments(schema,rows,args,options);
 // PB keeps the final detail and its subtotal with the settlement total and
 // signature fields when the summary needs another sheet.
 const settlement=i123Calibration(schema);
 const finalDetail=settlement?segments.findLastIndex(segment=>segment.band==='detail'):-1;
 const finalGroupHeight=finalDetail<0?0:segments.slice(finalDetail).reduce((sum,segment)=>sum+segment.height,0);
 const repeatHeaders=repeatedGroupHeaders(schema);
 const keepGroupedDetail=groupedAttendanceSource(schema);
 const continuationRanges=repeatHeaders ? nativeGroupRanges(schema,rows) : null;
 const startPage=(segment)=>{
  begin();
  if(!repeatHeaders)return;
  const {rowIndex,band}=segment;
  const level=band.startsWith('header.') ? Number(band.slice(7)) : Infinity;
  const ranges=continuationRanges[rowIndex]??{};
  const groups=Object.fromEntries(Object.entries(ranges).map(([key,range])=>[key,range.rows]));
  const context=contextFor(schema,rows,args,rows[rowIndex],rowIndex+1,groups);
  for(const {level:groupLevel} of schema.groups??[]){
   if(groupLevel>=level||!ranges[groupLevel])continue;
   const headerBand='header.'+groupLevel;
   const header=bandItems(schema,headerBand,context,options);
   if(!header.height)continue;
   page.segments.push({...header,band:headerBand,rowIndex,top:page.used});
   page.used+=header.height;
  }
  page.rowIndex=rowIndex;
 };
 for(const [index,segment] of segments.entries()){
  if(segment.breakBefore&&page.segments.length)startPage(segment);
  if(segment.blank){let remaining=segment.height;while(remaining>0.01){let available=capacity-page.used;if(available<0.01){begin();available=capacity;}const amount=Math.min(remaining,available);page.segments.push({...segment,height:amount,top:page.used});page.used+=amount;remaining-=amount;}continue;}
  if(segment.height>capacity+0.1)throw new Error('한 출력 행의 높이가 용지를 넘습니다. 용지 크기를 확인해 주세요.');
  let required=segment.height;
  if(schema.keepTrailersWithDetail&&segment.band==='detail'){
   // R-240's DataWindow moves the last line of a group with its closing subtotals.
   for(let next=index+1;segments[next]?.band.startsWith('trailer.');next++)required+=segments[next].height;
  }
  if((settlement||keepGroupedDetail)&&segment.band==='detail'&&segments[index+1]?.band==='trailer.1')required+=segments[index+1].height;
  if(keepGroupedDetail&&segment.band.startsWith('header.')&&segments[index+1]?.band==='detail'){
   required+=segments[index+1].height;
   if(segments[index+2]?.band==='trailer.1')required+=segments[index+2].height;
  }
  if(index===finalDetail)required=finalGroupHeight;
  // PowerBuilder fits the visible R-140 subtotal at the end of a page,
  // even when its trailing blank padding extends beyond the nominal body.
  if(schema.name==='d_r_140_p_201702'){
   let subtotal=segment.band==='trailer.1'?segment:null;
   if(segment.band==='detail'&&segments[index+1]?.band==='trailer.1')subtotal=segments[index+1];
   if(segment.band.startsWith('header.')&&segments[index+1]?.band==='detail'&&segments[index+2]?.band==='trailer.1')subtotal=segments[index+2];
   if(subtotal){
    const bottom=Math.max(0,...subtotal.items.map(item=>item.top+Math.max(item.height,y(item.object.weight??0))));
    required-=Math.max(0,subtotal.height-bottom);
   }
  }
  if(required>capacity)required=segment.height;
  if(page.used+required>capacity+0.1&&page.segments.length)startPage(segment);
  if(!page.segments.length)page.rowIndex=segment.rowIndex;
  page.segments.push({...segment,top:page.used});page.used+=segment.height;
  if(segment.breakAfter)begin();
 }
 if(pages.length>1&&!pages.at(-1).segments.length)pages.pop();
 return{schema,rows,args,dimensions,headHeight,footHeight,capacity,pages,options};
}
function putObject(container,item,context,options){
 const object=item.object;if(!visible(object,context))return;
 const shape=['line','rectangle','roundrectangle','ellipse'].includes(object.kind);
 const node=document.createElement(shape?'div':'span');node.className='native-print-object native-print-'+object.kind;
 node.dataset.sourceObject=object.name??'';node.dataset.band=object.band??'';if(object.key)node.dataset.field=object.key;
 node.style.left=item.left+'px';node.style.top=item.top+'px';
 if(object.kind==='line'){
  const dx=x(object.x2-object.x),dy=y(object.y2-object.y);node.style.width=Math.hypot(dx,dy)+'px';node.style.height='0';
  node.style.borderTop=`${Math.max(0.25,y(object.weight??1))}px solid ${color(object.raw?.['pen.color'])}`;
  node.style.transform=`rotate(${Math.atan2(dy,dx)}rad)`;node.style.transformOrigin='left top';
 }else{
  node.style.width=Math.max(0,item.width)+'px';node.style.height=Math.max(0,item.height)+'px';
  if(shape){node.style.border=`${Math.max(0.25,y(Number(object.raw?.['pen.width']??1)))}px solid ${color(object.raw?.['pen.color'])}`;if(object.kind==='ellipse')node.style.borderRadius='50%';if(object.kind==='roundrectangle')node.style.borderRadius='4px';}
  else{
   const value=nativeObjectValue(object,context,options.resolveValue);setPrintedText(node,printText(object,value),object,context.schema);
   node.style.fontFamily=`"${String(object.font?.face??'Tahoma').replaceAll('"','')}", "Malgun Gothic", sans-serif`;
   node.style.fontSize=(object.font?.points??9)+'pt';node.style.fontWeight=object.font?.bold?'700':'400';node.style.fontStyle=object.font?.italic?'italic':'normal';
   node.style.textAlign=({0:'left',1:'right',2:'center',3:'justify'})[object.align]??'left';node.style.color=color(nativePropertyValue(object.raw?.color??'33554432',context));
   const calibration = i123Calibration(context.schema);
   if (calibration && (object.band === 'detail' || object.name === 'compute_1')) node.style.transform = `translateY(${calibration.textOffset}pt)`;
   if (calibration && object.autosize) node.style.wordBreak='keep-all';
   if (repeatedGroupHeaders(context.schema) && object.band === 'header') {
    // Both Source objects have print.cliptext=no. The short header boxes
    // let static labels extend to their natural width on the printed page.
    node.style.whiteSpace='pre';
    node.style.overflow='visible';
   }
   if(object.raw?.['font.underline']==='1')node.style.textDecoration='underline';
   const border=Number(object.raw?.border??0);if(border)node.style.border='0.5px solid #000';
  }
  if(object.raw?.['background.mode']==='2'){
   const value=nativePropertyValue(object.raw?.['background.color'],context);
   const subtotalBackground=object.band==='trailer.1'&&Number(value)===134217728&&i123Calibration(context.schema)?.subtotalBackground;
   const buttonFace = groupedAttendanceSource(context.schema) && Number(value)===67108864 ? '#f0f0f0' : undefined;
   node.style.backgroundColor=subtotalBackground||buttonFace||color(value,'transparent');
  }
 }
 container.append(node);
}
function createNativeReport(schema, dimensions){
 const report=document.createElement('div');report.className='native-print-report';report.dataset.source=schema.name;report.dataset.paper=dimensions.paper;report.dataset.orientation=dimensions.landscape?'landscape':'portrait';
 report.style.setProperty('--native-paper-width',dimensions.width+'px');report.style.setProperty('--native-paper-height',dimensions.height+'px');
 const printRule=document.createElement('style');printRule.textContent=`@media print{@page{size:${dimensions.paper} ${dimensions.landscape?'landscape':'portrait'};margin:0}}`;report.append(printRule);
 return report;
}

function appendNativePage(report, dimensions, pageNumber) {
 const page=document.createElement('section');page.className='native-print-page';page.setAttribute('aria-label',`${pageNumber}쪽`);page.dataset.page=pageNumber;page.style.width=dimensions.width+'px';page.style.height=dimensions.height+'px';
 const inner=document.createElement('div');inner.className='native-print-content';inner.style.left=dimensions.margins.left+'px';inner.style.top=dimensions.margins.top+'px';inner.style.width=(dimensions.width-dimensions.margins.left-dimensions.margins.right)+'px';inner.style.height=(dimensions.height-dimensions.margins.top-dimensions.margins.bottom)+'px';page.append(inner);
 report.append(page);
 return inner;
}

export function renderNativePrint(input){
 const plan=layoutNativePrint(input),{schema,rows,args,dimensions,options}=plan;
 const report=createNativeReport(schema,dimensions);
 for(const[pageIndex,pagePlan]of plan.pages.entries()){
  const inner=appendNativePage(report,dimensions,pageIndex+1);
  const context={...contextFor(schema,rows,args,rows[pagePlan.rowIndex],pagePlan.rowIndex+1),page:pageIndex+1,pageCount:plan.pages.length};
  const header=bandItems(schema,'header',context,options);for(const item of header.items)putObject(inner,item,{...item.context,page:context.page,pageCount:context.pageCount},options);
  let lastDetailRow;
  for(const segment of pagePlan.segments){
   if(segment.band.startsWith('header.'))lastDetailRow=undefined;
   for(const item of segment.items){
    const field=item.object.key;
    const sparseIndex=schema.sparse?.indexOf(field)??-1;
    const precedingKeys=schema.sparsePrefix ? schema.sparse?.slice(0,sparseIndex+1) : [field];
    const repeated=segment.band==='detail'&&sparseIndex>=0&&lastDetailRow&&precedingKeys.every(key=>lastDetailRow[key]===item.context.row[key]);
    if(!repeated)putObject(inner,{...item,top:plan.headHeight+segment.top+item.top},{...item.context,page:context.page,pageCount:context.pageCount},options);
   }
   if(segment.band==='detail')lastDetailRow=rows[segment.rowIndex];
  }
  const footer=bandItems(schema,'footer',context,options);const footerY=dimensions.height-dimensions.margins.top-dimensions.margins.bottom-plan.footHeight;
  for(const item of footer.items)putObject(inner,{...item,top:item.top+footerY},{...item.context,page:context.page,pageCount:context.pageCount},options);
 }
 report.dataset.pageCount=String(plan.pages.length);return report;
}

// Child DataWindows retain their own bands within a composite printout.
export function renderNativeCompositePrint({schema, sections}) {
 const dimensions = nativePaper(schema);
 const capacity = dimensions.height - dimensions.margins.top - dimensions.margins.bottom;
 const options = {};
 const pages = [[]];
 let cursor = 0;
 let previousReportEnd = 0;
 const mark = (layout, top, left, child) => {
  for (const item of layout.items) {
   pages.at(-1).push({...item, top:item.top+top, left:item.left+left,
    child, childPage:pages.length-child.firstPage+1});
  }
 };
 const startPage = () => {
  pages.push([]);
  cursor = 0;
 };

 for (const report of schema.objects.filter(object => object.kind === 'report')) {
  const {schema: source, rows} = sections[report.dataobject];
  // A child with no rows slides out of the flow. The following child still
  // retains the gap between the two original report objects.
  const gap = y(report.y-previousReportEnd);
  previousReportEnd = report.y+report.height;
  if (!rows.length) continue;
  const part = geometrySchema(source);
  const left = x(report.x);
  const header = bandItems(part,'header',contextFor(part,rows),options);
  const footer = bandItems(part,'footer',contextFor(part,rows,{},rows.at(-1),rows.length),options);
  const segments = bodySegments(part,rows,{},options);
  if (gap+header.height+(segments[0]?.height??0)+footer.height > capacity-cursor && cursor) startPage();
  const child = { firstPage:pages.length, pageCount:1 };
  cursor += gap;
  mark(header,cursor,left,child);
  cursor += header.height;
  for (const [index,segment] of segments.entries()) {
   if (segment.height+header.height+footer.height > capacity) {
    throw new Error('한 출력 행의 높이가 용지를 넘습니다. 용지 크기를 확인해 주세요.');
   }
   const following = segments[index+1];
   const trailerHeight = segment.band === 'detail' && following?.band.startsWith('trailer.') ? following.height : 0;
   const required = segment.height+trailerHeight+header.height+footer.height <= capacity
    ? segment.height+trailerHeight : segment.height;
   if (cursor+required+footer.height > capacity+0.1) {
    mark(footer,capacity-footer.height,left,child);
    startPage();
    mark(header,0,left,child);
    cursor = header.height;
   }
   mark(segment,cursor,left,child);
   cursor += segment.height;
  }
  mark(footer,cursor,left,child);
  cursor += footer.height;
  child.pageCount = pages.length-child.firstPage+1;
 }

 const report = createNativeReport(schema,dimensions);
 for (const [index, items] of pages.entries()) {
  const page = index+1;
  const inner = appendNativePage(report,dimensions,page);
  for (const item of items) {
   putObject(inner,item,{...item.context,page:item.childPage,pageCount:item.child.pageCount},options);
  }
 }
 report.dataset.pageCount = String(pages.length);
 return report;
}
