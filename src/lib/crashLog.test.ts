import { redact } from './crashLog';

jest.mock('./db/client', () => ({ getDb: () => null }));

it('redact keeps the error but not the data', () => {
  const out = redact('Failed query: insert into "transactions" for me@x.com amount 12500\nparams: Doctor visit,12500');
  expect(out).toMatch(/^Failed query: insert into/);
  expect(out).not.toMatch(/Doctor|12500|me@x\.com/);
});
