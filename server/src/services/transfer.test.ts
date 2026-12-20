import { describe, expect, it, vi } from 'vitest';
import { executeTransfer } from './transfer';

function client(rows: any[] = []) {
  const calls: string[] = [];
  const query = vi.fn(async (sql: string) => {
    calls.push(sql);
    if (sql.includes('SELECT response')) return { rowCount: 0, rows: [] };
    if (sql.includes('INSERT INTO transfer_requests')) return { rows: [{ id: 'transfer-1' }] };
    if (sql.includes('SELECT id,user_id')) return { rowCount: 2, rows };
    if (sql.includes('count(*)')) return { rows: [{ count: 0 }] };
    return { rows: [] };
  });
  return { calls, query } as any;
}

describe('atomic transfer', () => {
  it('commits debit, credit, ledger and result', async () => {
    const c = client([{ id: 'a', user_id: 'u', balance: '100', is_frozen: false }, { id: 'b', user_id: 'u', balance: '0', is_frozen: false }]);
    const r = await executeTransfer(c, { userId: 'u', fromAccountId: 'a', toAccountId: 'b', amount: 25, category: 'rent', idempotencyKey: 'k' });
    expect(r.status).toBe('completed');
    expect(c.calls.at(-1)).toContain('COMMIT');
  });
  it('rolls back on insufficient funds', async () => {
    const c = client([{ id: 'a', user_id: 'u', balance: '10', is_frozen: false }, { id: 'b', user_id: 'u', balance: '0', is_frozen: false }]);
    await expect(executeTransfer(c, { userId: 'u', fromAccountId: 'a', toAccountId: 'b', amount: 25, category: 'x', idempotencyKey: 'k' })).rejects.toThrow('Insufficient balance');
    expect(c.calls.at(-1)).toContain('ROLLBACK');
  });
  it('returns stored response for duplicate key', async () => {
    const c = client();
    c.query
      .mockImplementationOnce(async () => { c.calls.push('BEGIN'); return { rows: [] }; })
      .mockImplementationOnce(async () => { c.calls.push('SELECT response'); return { rowCount: 1, rows: [{ response: { status: 'completed', transferId: 'old' } }] }; });
    const r = await executeTransfer(c, { userId: 'u', fromAccountId: 'a', toAccountId: 'b', amount: 25, category: 'x', idempotencyKey: 'same' });
    expect(r.replayed).toBe(true);
    expect(c.calls.at(-1)).toContain('COMMIT');
  });
});
