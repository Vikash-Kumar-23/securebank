import { PoolClient } from 'pg';
import { config } from '../config';
export type TransferInput = { userId: string; fromAccountId: string; toAccountId: string; amount: number; category: string; description?: string; idempotencyKey: string };
export async function executeTransfer(client: PoolClient, input: TransferInput) {
  await client.query('BEGIN');
  try {
    const existing = await client.query('SELECT response FROM transfer_requests WHERE user_id=$1 AND idempotency_key=$2 FOR UPDATE', [input.userId,input.idempotencyKey]);
    if (existing.rowCount) { await client.query('COMMIT'); return { ...existing.rows[0].response, replayed: true }; }
    const reserved = await client.query('INSERT INTO transfer_requests(user_id,idempotency_key,status) VALUES($1,$2,\'processing\') RETURNING id', [input.userId,input.idempotencyKey]);
    const ids = [input.fromAccountId,input.toAccountId].sort();
    const accounts = await client.query('SELECT id,user_id,balance,is_frozen FROM accounts WHERE id=ANY($1::uuid[]) ORDER BY id FOR UPDATE', [ids]);
    if (accounts.rowCount !== 2) throw Object.assign(new Error('One or more accounts not found'),{status:404});
    const from = accounts.rows.find(a=>a.id===input.fromAccountId); const to = accounts.rows.find(a=>a.id===input.toAccountId);
    if (from.user_id !== input.userId || to.user_id !== input.userId) throw Object.assign(new Error('Both accounts must belong to you'),{status:403});
    if (from.is_frozen || to.is_frozen) throw Object.assign(new Error('Account is frozen'),{status:423});
    if (Number(from.balance) < input.amount) throw Object.assign(new Error('Insufficient balance'),{status:400});
    const recent = await client.query('SELECT count(*)::int AS count FROM transactions WHERE account_id=$1 AND type=\'transfer_debit\' AND created_at > now()-interval \'1 minute\'', [from.id]);
    const suspicious = input.amount >= config.fraudThreshold || recent.rows[0].count >= config.fraudPerMinute;
    const transferId = reserved.rows[0].id;
    const newFrom = Number(from.balance)-input.amount, newTo = Number(to.balance)+input.amount;
    await client.query('UPDATE accounts SET balance=$1 WHERE id=$2', [newFrom,from.id]);
    await client.query('UPDATE accounts SET balance=$1 WHERE id=$2', [newTo,to.id]);
    await client.query('INSERT INTO transactions(account_id,transfer_id,type,amount,category,description,resulting_balance) VALUES($1,$2,\'transfer_debit\',$3,$4,$5,$6),($7,$2,\'transfer_credit\',$3,$4,$5,$8)', [from.id,transferId,input.amount,input.category,input.description || null,newFrom,to.id,newTo]);
    if (suspicious) await client.query('INSERT INTO fraud_flags(transfer_id,account_id,reason,severity) VALUES($1,$2,$3,$4)', [transferId,from.id,input.amount >= config.fraudThreshold ? `Transfer exceeds ${config.fraudThreshold}` : 'Unusual transfer frequency', input.amount >= config.fraudThreshold ? 'high':'medium']);
    const response = { transferId, fromAccountId: from.id, toAccountId: to.id, amount: input.amount, status: 'completed', flagged: suspicious };
    await client.query('UPDATE transfer_requests SET status=\'completed\',response=$1 WHERE id=$2', [response,transferId]);
    await client.query('COMMIT'); return response;
  } catch (e) { await client.query('ROLLBACK'); throw e; }
}
