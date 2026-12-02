// Native DataWindow geometry is measured by UnitsToPixels in the installed
// PB10.5 runtime. These constants are not browser font approximations.
export const nativePrintScale = Object.freeze({x:14/64,y:1/4});
// PB DataWindow Units: 0=PBU, 1=display pixel, 2=1/1000 inch,
// 3=1/1000 cm. The Source property retains its original value.
export function nativeUnitScale(units=0){
 if(units===0)return nativePrintScale;
 const scalar={1:1,2:96/1000,3:96/2540}[units];
 if(scalar===undefined)throw new Error('원본 출력 단위를 확인해 주세요.');
 return{x:scalar,y:scalar};
}
const own=(object,key)=>Object.prototype.hasOwnProperty.call(object,key);
const nullable=value=>value===null||value===undefined;
export function nativePaper(schema,{paper='A4'}={}){
 if(!['A4','Letter'].includes(paper))throw new Error('지원하는 용지 크기를 확인해 주세요.');
 const landscape=schema.print.orientation===1;
 const mm=paper==='A4'?[210,297]:[215.9,279.4],size=landscape?[mm[1],mm[0]]:mm;
 const source=schema.print.margins,scale=nativeUnitScale(schema.print.units);
 const margins={left:source.left*scale.x,right:source.right*scale.x,
  top:source.top*scale.y,bottom:source.bottom*scale.y};
 return{paper,landscape,width:size[0]*96/25.4,height:size[1]*96/25.4,margins,
  sourceDefaultPaper:schema.print.paperSize===0,sourcePaperSize:schema.print.paperSize};
}

function lex(source){
 const result=[];let offset=0;
 while(offset<source.length){
  const rest=source.slice(offset),space=/^\s+/.exec(rest);if(space){offset+=space[0].length;continue;}
  if(rest[0]==="'"||rest[0]==='"'){
   const quote=rest[0];let text='',i=1,ended=false;
   for(;i<rest.length;i++){if(rest[i]===quote){if(rest[i+1]===quote){text+=quote;i++;}else{ended=true;i++;break;}}else text+=rest[i];}
   if(!ended)throw new Error('원본 출력 문자열이 닫히지 않았습니다.');result.push({kind:'value',value:text});offset+=i;continue;
  }
  const number=/^(?:\d+(?:\.\d*)?|\.\d+)/.exec(rest);if(number){result.push({kind:'value',value:Number(number[0])});offset+=number[0].length;continue;}
  const identifier=/^[A-Za-z_][A-Za-z0-9_.]*/.exec(rest);if(identifier){result.push({kind:'name',value:identifier[0].toLowerCase()});offset+=identifier[0].length;continue;}
  const operator=/^(?:<>|<=|>=|!=|[()+\-*/=<>%,])/.exec(rest);if(operator){result.push({kind:'operator',value:operator[0]});offset+=operator[0].length;continue;}
  throw new Error('원본 출력 수식의 지원하지 않는 토큰: '+rest.slice(0,24));
 }
 result.push({kind:'end',value:''});return result;
}
const precedence={or:1,and:2,'=':3,'<>':3,'!=':3,'<':3,'>':3,'<=':3,'>=':3,'+':4,'-':4,'*':5,'/':5,'%':5};
function parse(source){
 const tokens=lex(source);let at=0;const peek=()=>tokens[at],take=()=>tokens[at++];
 const expect=value=>{if(take().value!==value)throw new Error('원본 출력 수식의 괄호/인수를 확인해 주세요.');};
 function expression(minimum=0){
  let token=take(),left;
  if(token.kind==='value')left={kind:'value',value:token.value};
  else if(['-','+','not'].includes(token.value))left={kind:'unary',operator:token.value,value:expression(6)};
  else if(token.value==='('){left=expression();expect(')');}
  else if(token.kind==='name'){
   if(peek().value==='('){take();const args=[];let scope;
    if(peek().value!==')'){
     while(true){args.push(expression());
      if(peek().value==='for'){take();const name=take().value;if(name==='all')scope={kind:'all'};else if(name==='group'){const level=take();if(level.kind!=='value'||!Number.isInteger(level.value))throw new Error('원본 그룹 번호를 확인해 주세요.');scope={kind:'group',level:level.value};}else throw new Error('원본 합계 범위를 확인해 주세요.');}
      if(peek().value!==',')break;take();
     }
    }
    expect(')');left={kind:'call',name:token.value,args,scope};
   }else left={kind:'field',name:token.value};
  }else throw new Error('원본 출력 수식의 값이 없습니다.');
  while((precedence[peek().value]??-1)>=minimum){const operator=take().value,rank=precedence[operator];left={kind:'binary',operator,left,right:expression(rank+1)};}
  return left;
 }
 const tree=expression();if(peek().kind!=='end')throw new Error('원본 출력 수식의 남은 인수를 확인해 주세요.');return tree;
}
const expressions=new Map();
function lookup(name,context){
 const key=name.toUpperCase();
 if(key==='TRUE')return true;if(key==='FALSE')return false;if(key==='NULL')return null;
 if(context.row&&own(context.row,key))return context.row[key];
 if(context.args&&own(context.args,name))return context.args[name];
 if(context.args&&own(context.args,key))return context.args[key];
 if(context.values&&own(context.values,name))return context.values[name];
 const computed=context.schema?.objects?.find(object=>object.kind==='compute'&&object.name?.toLowerCase()===name);
 if(computed){const path=context.computedPath??[];if(path.includes(name))throw new Error('원본 출력 계산항목이 순환 참조합니다.');return evaluateNativeExpression(computed.expression,{...context,computedPath:[...path,name]});}
 throw new Error('원본 출력 값 '+key+'을 읽지 못했습니다.');
}
function numeric(value){if(nullable(value))return null;const number=Number(value);if(!Number.isFinite(number))throw new Error('원본 출력 숫자를 확인해 주세요.');return number;}
// The original computes sums as decimals before applying the print mask.
// Summing 0.15 seventeen times with float addition can print 2.5 instead of 2.6.
function sumPrintDecimals(numbers){
 const parts=numbers.map(number=>{
  const [mantissa,exponent='0']=String(number).split('e');
  const [whole,fraction='']=mantissa.split('.');
  return {digits:BigInt(whole+fraction),places:fraction.length-Number(exponent)};
 });
 const scale=parts.reduce((maximum,{places})=>Math.max(maximum,places),0);
 const sum=parts.reduce((total,{digits,places})=>total+digits*10n**BigInt(scale-places),0n);
 return Number(String(sum)+'e-'+String(scale));
}
function evaluate(tree,context){
 if(tree.kind==='value')return tree.value;
 if(tree.kind==='field')return lookup(tree.name,context);
 if(tree.kind==='unary'){const value=evaluate(tree.value,context);if(nullable(value))return null;return tree.operator==='not'?!value:tree.operator==='-'?-numeric(value):numeric(value);}
 if(tree.kind==='binary'){
  const a=evaluate(tree.left,context),b=evaluate(tree.right,context);if(nullable(a)||nullable(b))return null;
  switch(tree.operator){case'+':return typeof a==='string'||typeof b==='string'?String(a)+String(b):a+b;case'-':return numeric(a)-numeric(b);case'*':return numeric(a)*numeric(b);case'/':return numeric(b)===0?null:numeric(a)/numeric(b);case'%':return numeric(a)%numeric(b);
   case'=':return a===b;case'<>':case'!=':return a!==b;case'<':return a<b;case'>':return a>b;case'<=':return a<=b;case'>=':return a>=b;case'and':return Boolean(a&&b);case'or':return Boolean(a||b);default:throw new Error('원본 출력 연산자를 확인해 주세요.');}
 }
 const arg=index=>evaluate(tree.args[index],context);
 if(tree.name==='if'){if(tree.args.length!==3)throw new Error('원본 IF 인수를 확인해 주세요.');return arg(0)?arg(1):arg(2);}
 if(['sum','count','avg','min','max'].includes(tree.name)){
  const rows=tree.scope?.kind==='group'?context.groups?.[tree.scope.level]??[]:context.rows??[];
  const values=rows.map((row,index)=>evaluate(tree.args[0],{...context,row,rowNumber:index+1})).filter(value=>!nullable(value));
  if(tree.name==='count')return values.length;if(!values.length)return null;
  const numbers=values.map(numeric);
  if(tree.name==='sum'){
   // R-240 sums DataWindow number columns as doubles before formatting hours.
   return context.schema?.sumAsDouble ? numbers.reduce((sum,number)=>sum+number,0) : sumPrintDecimals(numbers);
  }
  if(tree.name==='avg')return numbers.reduce((a,b)=>a+b,0)/numbers.length;return tree.name==='min'?Math.min(...numbers):Math.max(...numbers);
 }
 switch(tree.name){
  case'page':return context.page??1;case'pagecount':return context.pageCount??1;case'rowcount':return context.rows?.length??0;case'currentrow':case'getrow':return context.rowNumber??1;
  case'isnull':return nullable(arg(0));
  case'mid':return nullable(arg(0))?null:String(arg(0)).slice(Math.max(0,numeric(arg(1))-1),tree.args.length>2?Math.max(0,numeric(arg(1))-1)+numeric(arg(2)):undefined);
  case'left':return nullable(arg(0))?null:String(arg(0)).slice(0,numeric(arg(1)));
  case'right':return nullable(arg(0))?null:String(arg(0)).slice(-numeric(arg(1)));
  case'trim':return nullable(arg(0))?null:String(arg(0)).replace(/^ +| +$/g,'');
  case'len':return nullable(arg(0))?null:String(arg(0)).length;
  case'round':{const value=numeric(arg(0)),digits=numeric(arg(1)),scale=10**digits;return value===null?null:Math.sign(value)*Math.round((Math.abs(value)+Number.EPSILON)*scale)/scale;}
  case'int':case'truncate':{const value=numeric(arg(0));return value===null?null:Math.trunc(value);}
  case'abs':{const value=numeric(arg(0));return value===null?null:Math.abs(value);}
  case'rgb':{const channels=[arg(0),arg(1),arg(2)].map(numeric);if(channels.some(value=>value===null))return null;if(channels.some(value=>!Number.isInteger(value)||value<0||value>255))throw new Error('원본 출력 색상 범위를 확인해 주세요.');return channels[0]+channels[1]*256+channels[2]*65536;}
  case'string':return tree.args.length>1?formatNativePrintValue(arg(0),arg(1)):nullable(arg(0))?null:String(arg(0));
  default:throw new Error('원본 출력 함수 '+tree.name+'은 명시적인 연결이 필요합니다.');
 }
}
export function evaluateNativeExpression(expression,context={}){
 const source=String(expression).trim();if(!expressions.has(source))expressions.set(source,parse(source));return evaluate(expressions.get(source),context);
}
export function nativePropertyValue(value,context){
 if(typeof value!=='string'||!value.includes('\t'))return value;
 return evaluateNativeExpression(value.slice(value.indexOf('\t')+1),context);
}
export function formatNativePrintValue(value,format='[general]'){
 if(nullable(value))return'';
 if(/^\[general\]$/i.test(format)||!format)return String(value);
 const numericFormat=/^#?(?:,##)?0(?:\.(0+))?(?:;.*)?$/i.exec(format);
 if(numericFormat){const places=numericFormat[1]?.length??0;return new Intl.NumberFormat('ko-KR',{minimumFractionDigits:places,maximumFractionDigits:places,useGrouping:format.includes(',')}).format(Number(value));}
 // Installed PB10.5 String / DW Evaluate agree: optional # mask suppresses
 // zero, and rounds integer values while retaining thousands separators.
 if(format==='#,###'){const rounded=Math.sign(Number(value))*Math.round(Math.abs(Number(value)));return rounded===0?'':new Intl.NumberFormat('ko-KR',{maximumFractionDigits:0}).format(rounded);}
 const text=String(value);
 if(format==='@@@@-@@-@@'||format==='####-##-##')return text.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3');
 if(format==='@@:@@')return text.padEnd(4,' ').slice(0,2)+':'+text.padEnd(4,' ').slice(2,4);
 if(/^\[shortdate\] \[time\]$/i.test(format)){const match=/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2})(?::(\d{2}))?)?/.exec(text);return match?match[1]+' '+(match[2]??'00:00')+':'+(match[3]??'00'):text;}
 if(/^\[shortdate\]$/i.test(format))return text.slice(0,10);
 return text;
}
export function nativeObjectValue(object,context,resolveValue){
 if(resolveValue){const result=resolveValue(object,context);if(result!==undefined)return result;}
 if(object.kind==='text')return object.text??'';
 if(object.kind==='column')return context.row?.[object.key]??null;
 if(object.kind==='compute')return evaluateNativeExpression(object.expression,context);
 return null;
}
export function nativeGroupRanges(schema,rows){
 const ranges={};for(const group of schema.groups??[]){const keys=(schema.groups??[]).filter(parent=>parent.level<=group.level).flatMap(parent=>parent.keys);let start=0;
  while(start<rows.length){let end=start+1;while(end<rows.length&&keys.every(key=>rows[end][key]===rows[start][key]))end++;
   for(let index=start;index<end;index++)(ranges[index]??={})[group.level]={start,end,rows:rows.slice(start,end)};start=end;
  }
 }return ranges;
}
