'use client';

import { useCallback, useEffect, useState } from 'react';
import { ShieldCheck } from '@phosphor-icons/react/ssr';
import { adminFetch } from '@/lib/auth/adminApi';
import { thClass, ErrorNote, Spinner, Button, SectionHeader, TableCard, EmptyState } from '../ui';

interface Item {
  redemption_id: string; created_at: string; username: string; account_age_days: number; total_runs: number;
  reward_title: string; partner_name: string | null; pace_spent: number; review_reason: string | null;
}

/** Redemptions the fraud check is holding. Approve releases the code; reject refunds the PACE. */
export default function RedemptionsSection() {
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setLoading(true);
    adminFetch<{ items: Item[] }>('/redemptions')
      .then(d => { setItems(d.items); setError(''); })
      .catch(e => setError((e as Error).message))
      .finally(() => setLoading(false));
  }, []);
  useEffect(load, [load]);

  const decide = async (it: Item, approve: boolean) => {
    const what = approve ? 'Release the code to' : 'Refund the PACE to';
    if (!window.confirm(`${what} ${it.username} for "${it.reward_title}"?`)) return;
    setBusy(it.redemption_id);
    try {
      await adminFetch('/redemptions', { method: 'POST', body: JSON.stringify({ id: it.redemption_id, approve, label: `${it.username}: ${it.reward_title}` }) });
      setItems(prev => prev.filter(x => x.redemption_id !== it.redemption_id));
      setError('');
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(null); }
  };

  return (
    <div>
      <SectionHeader
        title="Redemptions on hold"
        description="The app tells runners these are checked within 48 hours. Approve to release the code, or reject to refund their PACE and put the code back."
        action={<Button variant="secondary" onClick={load}>Refresh</Button>}
      />
      <ErrorNote message={error} />
      {loading ? <Spinner /> : items.length === 0 && !error ? (
        <EmptyState icon={<ShieldCheck className="w-8 h-8" />} title="Nothing on hold." hint="Redemptions from runners with a flagged run in the last 30 days appear here." />
      ) : items.length > 0 && (
        <TableCard>
          <table className="w-full text-sm">
            <thead><tr className="bg-gray-50 border-b border-gray-100">
              <th className={thClass}>Runner</th>
              <th className={thClass}>Reward</th>
              <th className={`${thClass} hidden sm:table-cell`}>Why held</th>
              <th className={thClass}>Asked</th>
              <th className={thClass}></th>
            </tr></thead>
            <tbody className="bg-white divide-y divide-gray-50">
              {items.map(it => (
                <tr key={it.redemption_id}>
                  <td className="px-4 py-3 font-medium text-gray-900">{it.username}
                    <span className="block text-xs text-gray-400 font-normal">{it.account_age_days} days old · {it.total_runs} runs</span></td>
                  <td className="px-4 py-3 text-gray-700">{it.reward_title}
                    <span className="block text-xs text-gray-400">{it.partner_name ?? 'No partner'} · {it.pace_spent} PACE</span></td>
                  <td className="px-4 py-3 text-xs text-gray-500 hidden sm:table-cell">{it.review_reason ?? '–'}</td>
                  <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">{new Date(it.created_at).toLocaleString()}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <div className="flex gap-2">
                      <Button onClick={() => decide(it, true)} disabled={busy === it.redemption_id}>Approve</Button>
                      <Button variant="secondary" onClick={() => decide(it, false)} disabled={busy === it.redemption_id}>Reject</Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableCard>
      )}
    </div>
  );
}
