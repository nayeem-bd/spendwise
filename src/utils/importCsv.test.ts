import { parseCsv, parseImport } from './importCsv';

it('parseCsv handles quotes, line breaks in quotes, semicolons and a BOM', () => {
  expect(parseCsv('\uFEFFa;b\r\n"x;1";"say ""hi""\nthere"\r\n')).toEqual([['a', 'b'], ['x;1', 'say "hi"\nthere']]);
});

it('reads its own export back', () => {
  const { rows, badLines, ambiguousDates } = parseImport(
    '\uFEFFDate,Type,Amount (BDT),Category,Account,To account,Note,Repeating\r\n' +
      `2026-10-02,expense,-250.50,Food,Cash,,"'=1+1, really",\r\n` +
      '2026-10-03,transfer,200.00,,Cash,bKash,,yes\r\n',
  );
  expect(rows).toEqual([
    { date: '2026-10-02', type: 'expense', amount: 25050, category: 'Food', account: 'Cash', toAccount: '', note: '=1+1, really' },
    { date: '2026-10-03', type: 'transfer', amount: 20000, category: '', account: 'Cash', toAccount: 'bKash', note: '' },
  ]);
  expect([badLines, ambiguousDates]).toEqual([[], null]);
});

it('takes the type from the sign or from separate columns, and reports unreadable lines', () => {
  expect(parseImport('Date,Amount\n2026-10-02,"-1,200"\n2026-10-03,৳৫০\n2026-02-30,5\n2026-10-04,').badLines).toEqual([4, 5]);
  expect(parseImport('Date,Amount\n2026-10-02,"-1,200"\n2026-10-03,৳৫০').rows.map((r) => [r.type, r.amount])).toEqual([['expense', 120000], ['income', 5000]]);
  expect(parseImport('Date,Debit,Credit\n2026-10-02,10,\n2026-10-02,,20').rows.map((r) => [r.type, r.amount])).toEqual([['expense', 1000], ['income', 2000]]);
});

it('settles day/month order from the whole file, else asks', () => {
  expect(parseImport('Date,Amount\n03/04/2026,1\n25/04/2026,1')).toMatchObject({ ambiguousDates: null, rows: [{ date: '2026-04-03' }, { date: '2026-04-25' }] });
  expect(parseImport('Date,Amount\n03/04/2026,1')).toMatchObject({ ambiguousDates: 'dmy', rows: [{ date: '2026-04-03' }] });
  expect(parseImport('Date,Amount\n03/04/2026,1', 'mdy')).toMatchObject({ ambiguousDates: 'mdy', rows: [{ date: '2026-03-04' }] });
});

it('refuses a file without the needed columns', () => {
  expect(() => parseImport('Name,City\nA,B')).toThrow('This file needs a Date and an Amount column');
});
