const day = (field,label) => ({field,label,input:'date'});
const clock = (field,label,nextDay=false) => ({field,label,input:'time',nextDay});
const destination = {field:'destination',label:'출장 장소',input:'text'};
const fieldsByType = {
  JAN: [day('from','잔업일'),clock('start','시작 시각'),clock('end','종료 시각',true)],
  CIN: [day('from','출장일'),clock('start','출발 시각'),destination],
  COU: [day('from','출장 시작일'),day('to','출장 종료일'),clock('start','출발 시각'),clock('end','도착 시각'),destination],
};

export const correctionFields = type => fieldsByType[type] ?? [];

export function displayCorrectionValue(definition,value) {
  if (!value) return '미입력';
  const raw = String(value).trim();
  if (definition.input === 'date') return raw.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3');
  if (definition.input !== 'time' || !/^\d{3,4}$/.test(raw)) return raw;
  const digits=raw.padStart(4,'0');
  const hours=Number(digits.slice(0,2));
  return (hours>=24?'다음 날 ':'')+String(hours%24).padStart(2,'0')+':'+digits.slice(2);
}

export function prepareCorrectionChanges(snapshot,changes) {
  const definitions = correctionFields(snapshot.type);
  if (!Array.isArray(changes) || !changes.length || changes.length>definitions.length) {
    throw new Error('정정할 항목을 선택해 주세요.');
  }
  const requested = new Map();
  const output = [];
  for (const item of changes) {
    const definition=definitions.find(({field})=>field===item?.field);
    if (!definition || requested.has(item.field) || typeof item.value!=='string' || !item.value.isWellFormed()) {
      throw new Error('정정 항목을 다시 확인해 주세요.');
    }
    const value=item.value.trim();
    if (definition.input==='date') {
      const date=new Date(value+'T00:00:00Z');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(date.valueOf()) || date.toISOString().slice(0,10)!==value) {
        throw new Error(definition.label+'을(를) 달력에서 확인해 주세요.');
      }
      requested.set(item.field,value.replaceAll('-',''));
    } else if (definition.input==='time') {
      const pattern=definition.nextDay?/^(?:[0-2]\d[0-5]\d|3000)$/:/^(?:[01]\d|2[0-3])[0-5]\d$/;
      if (!pattern.test(value)) throw new Error(definition.nextDay ? '종료 시각을 확인해 주세요. 익일 잔업 종료는 다음 날 오전 6시까지 입력할 수 있습니다.' : definition.label+'을(를) 확인해 주세요.');
      requested.set(item.field,value);
    } else {
      if (!value || value.length>100 || /[\x00-\x1f\x7f]/.test(value)) throw new Error('출장 장소를 100자 이내로 입력해 주세요.');
      requested.set(item.field,value);
    }
    const before=displayCorrectionValue(definition,snapshot[item.field]);
    const after=displayCorrectionValue(definition,requested.get(item.field));
    if (before===after) throw new Error(definition.label+'의 요청 값이 기존 값과 같습니다.');
    output.push({ field:item.field,label:definition.label,before,after });
  }
  const value=field=>requested.get(field)??snapshot[field];
  if (snapshot.type==='COU' && value('from') && value('to') && value('from')>value('to')) {
    throw new Error('출장 종료일은 시작일과 같거나 이후여야 합니다.');
  }
  if (snapshot.type==='JAN' && (requested.has('start')||requested.has('end')) && value('start') && value('end') && Number(value('end'))<=Number(value('start'))) {
    throw new Error('종료 시각은 시작 시각 이후여야 합니다. 자정 이후 퇴근은 다음 날을 선택해 주세요.');
  }
  return { changes:output,proposed:output.map(({label,after})=>label+' '+after).join('\n') };
}
