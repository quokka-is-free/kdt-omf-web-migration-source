import { nativeGroupRanges, nativeObjectValue, nativePaper, nativePropertyValue } from './native-print-model.mjs';

// Column widths and Excel row bands measured from the original preview's Excel command.
const leaveWidths = [2.18359375, 17.0390625, 11.68359375, 15.21875, 10.859375, 11.6484375,
  15.25390625, 4.1484375, 2.68359375, 4.6484375, 31.25390625];
const travelWidths = [2.18359375, 15.57421875, 11.82421875, 15.3984375, 9.859375, 7.75390625,
  24.71875, 15.8984375, 11.6484375, 11.50390625];
const settlementWidths = [2.0390625, 3.1484375, 9.859375, 10.0390625, 10.00390625, 40.8984375,
  9.859375, 10.00390625, 10.0390625, 9.859375, 10.0390625, 9.14];
const days = Array.from({ length: 31 }, (_, index) => String(index + 1).padStart(2, '0'));
const monthWidths = id => [id === 'i101' ? 5.2890625 : 5.109375, 5.2890625, 6.43359375, 6.43359375,
  ...days.map(() => 5.2890625), 7.8984375];
const count = values => Math.round(values.reduce((sum, value) => sum + Number(value ?? 0), 0) * 1000) / 1000;
const text = value => value == null ? '' : String(value);
const gap = length => ' '.repeat(length);

function createSheet(id, name, widths, dataCount, isCurrent, paper) {
  const matrix = [], merges = [], rowHeights = [];
  return {
    row(height, border = 'none') {
      const cells = widths.map((_, index) => ({ value: '', role: 'detail', align: index ? 'center' : 'general', wrap: false,
        border: index ? border : 'none' }));
      const index = matrix.push(cells) - 1;
      rowHeights.push(height);
      return (column, value, { end = column, ...style } = {}) => {
        Object.assign(cells[column], { value: value ?? '', ...style });
        if (end > column) merges.push({ s: { r: index, c: column }, e: { r: index, c: end } });
      };
    },
    model: { id, name, matrix, merges, rowHeights, nativeCoordinateLayout: true,
      columns: widths.map((width,index) => [String(index), '', width * 8]), columnWidths: widths,
      dataCount, isCurrent, headerRows: 0, printLayout: paper,
      pageMargins: { left: .2496, right: .2496, top: .2184, bottom: .2184, header: .5, footer: .5 } },
  };
}

export function attendancePreviewWorkbook(id, title, output, lookup, isCurrent, { paper = 'A4', pages = 1 } = {}) {
  const { schema, args, rows } = output;
  const isMonth = id === 'i101' || id === 'i131';
  const isLeave = id === 'i102';
  const isSettlement = id === 'i123';
  const widths = isMonth ? monthWidths(id) : isLeave ? leaveWidths : isSettlement ? settlementWidths : travelWidths;
  const { landscape } = nativePaper(schema, { paper });
  const sheet = createSheet(id, title, widths, rows.length, isCurrent, { paper, orientation: landscape ? 'landscape' : 'portrait' });
  const last = widths.length - 1;
  const source = new Map(schema.objects.filter(object => object.kind === 'column').map(object => [object.key, object]));
  const named = new Map(schema.objects.map(object => [object.name, object]));
  const headerText = named.get(isMonth ? 'compute_34' : 'compute_1');
  const caption = named.get(isMonth ? 'compute_35' : 'compute_5');
  const context = { schema, args, rows, row: rows[0], page: pages, pageCount: pages };
  const show = (row, key) => source.has(key) ? nativeObjectValue(source.get(key), { ...context, row }, lookup) : row[key];
  const putTitles = (cells, titles) => titles.forEach(([column, label, end]) => cells(column, label, { end }));
  const heading = headerText ? nativeObjectValue(headerText, context, lookup) : title;
  const period = caption ? nativeObjectValue(caption, context, lookup) : '';
  sheet.row(isMonth ? 42 : 61)(1, heading, { end: last, bold: true, fontSize: headerText?.font?.points ?? 15 });
  const periodRow = sheet.row(isMonth ? 12 : 14, 'report-period');
  if (isMonth) periodRow(1, period, { end: 3, align: 'left', fontSize: 7 });
  else periodRow(isLeave ? 8 : 7, period, { end: last, align: 'right' });

  if (isLeave) {
    putTitles(sheet.row(21, 'report-header'), [[1,'부서명'],[2,'이름'],[3,'일자'],[4,'요일'],[5,'종류'],[6,'상세',8],[9,' 내용',10]]);
    for (const row of rows) {
      const line = sheet.row(16, 'thin');
      line(1, show(row,'DEPTNM'), { align: 'left' });
      line(2, show(row,'USERID'));
      line(3, row.HUW_DAY, { format: '####-##-##' });
      line(4, show(row,'WEE'));
      line(5, show(row,'HUW_FCD'));
      line(6, show(row,'HUW_SCD'));
      line(7, row.BAN, { end: 8 });
      line(9, '', { align: 'general' });
      line(10, row.TEXT, { align: 'left' });
    }
    return sheet.model;
  }

  if (isMonth) {
    putTitles(sheet.row(15, 'report-header'), [[1,'순번'],[2,'사번'],[3,'이   름'], ...days.map((day,index)=>[index+4,day]),[35,'계']]);
    for (const row of rows) {
      const line = sheet.row(16, 'thin');
      line(1,row.NO); line(2,row.USERID); line(3,row.USERNM);
      for (const [index, day] of days.entries()) {
        const cell = source.get('D'+day);
        const rgb = nativePropertyValue(cell?.raw?.color, { ...context, row });
        line(index+4, row['D'+day], { color: Number(rgb) === 255 ? 'red' : undefined });
      }
      line(35, count(days.map(day=>row['N'+day])));
    }
    const total = sheet.row(id === 'i101' ? 17 : 15, 'thin');
    const perDay = days.map(day=>count(rows.map(row=>row['N'+day])));
    perDay.forEach((value,index)=>total(index+4,value));
    total(35,count(perDay));
    sheet.row(12)(1, `${pages}/${pages}`, { end: 35 });
    return sheet.model;
  }

  if (isSettlement) {
    const header = sheet.row(20, 'report-header');
    header(1, `성 명${gap(14)}일 자${gap(40)}장 소${gap(43)}금 액${gap(32)}내 용`, { end: 9, align: 'left' });
    header(10, '비 고', { end: 11 });
    const ranges = nativeGroupRanges(schema, rows);
    for (const [index, row] of rows.entries()) {
      const line = sheet.row(16, 'thin');
      const when = text(row.CYMD).replace('T',' ').slice(0,16);
      line(2, `${gap(12)}${when}${text(row.CPOINT_NM)}${gap(43)}${text(row.PRICE)}${gap(32)}${text(row.CTEXT)}`, { end: 9, align: 'left' });
      line(10, show(row,'CWAY'), { end: 11 });
      const group = ranges[index]?.[1];
      if (group && (index === rows.length-1 || rows[index+1].USERNM !== row.USERNM)) {
        const subtotal = sheet.row(18, 'thin');
        subtotal(1, `${text(row.USERNM)}${gap(14)}${text(row.USER_LIST)}`, { end: 4, align: 'left' });
        subtotal(5, `소 계${gap(38)}${count(group.rows.map(item=>item.PRICE))}${gap(32)}${text(row.ACCNO)}`, { end: 10, align: 'left' });
      }
    }
    sheet.row(44)(4, `합 계${gap(38)}${count(rows.map(row=>row.PRICE))}`, { end: 5, align: 'left' });
    putTitles(sheet.row(16), [[2,'작 성'],[3,'검 토'],[4,'확 인'],[6,'지 출'],[7,'검 토'],[8,'확 인'],[9,'확 인'],[10,'승 인']]);
    sheet.row(15)(1, `${pages} / ${pages}`, { end: 11 });
    return sheet.model;
  }

  putTitles(sheet.row(16, 'report-header'), [[1,'부서명'],[2,'이름'],[3,'일자'],[4,'출발시간'],[5,'요일'],[6,'동행자',7],[8,'교통수단'],[9,'차량번호']]);
  putTitles(sheet.row(15, 'thin'), [[1,'장소',2],[3,'출장구분',4],[5,gap(48)+'내용',9]]);
  const dayOrder = schema.name.endsWith('_day_p');
  for (const [index,row] of rows.entries()) {
    const previous = rows[index-1];
    const groupStart = !previous || previous.G !== row.G;
    if (groupStart) sheet.row(19)(1,row.G,{align:'left'});
    const person = dayOrder || groupStart || previous.USERNM !== row.USERNM ? row.USERNM : '';
    const line = sheet.row(17, 'thin');
    line(1,row.DEPTNM,{align:'left'}); line(2,person); line(3,row.YMD,{format:'####-##-##'});
    line(4,row.CTIME,{format:'##:##'}); line(5,show(row,'WEE'));
    line(6,row.USER_LIST,{end:7,align:'left'}); line(8,show(row,'CWAY')); line(9,row.CARNO);
    const detail = sheet.row(14, 'thin');
    detail(1,row.CCUST_NM,{end:2,align:'left'}); detail(3,show(row,'CHU_GUBUN'));
    if (id === 'i132' || !dayOrder) detail(4,row.BAN);
    detail(5,row.CTEXT,{end:9,align:'left'});
  }
  return sheet.model;
}
