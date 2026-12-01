import { adminRoute, serviceClient, json, logAction } from '@/lib/server/adminServer';

export const dynamic = 'force-dynamic';

/**
 * Redemptions the fraud check is holding, oldest first (public.fraud_review_queue).
 * The app tells the runner "within 48 hours"; this is where that happens.
 */
export const GET = adminRoute(async () => {
  const { data, error } = await serviceClient().rpc('fraud_review_queue', { p_partner_id: null });
  if (error) return json({ error: error.message }, 500);
  return json({ items: data ?? [] });
});

/** { id, approve } → releases the code (approve), or refunds the PACE and returns the code to the pool (reject). */
export const POST = adminRoute(async (req) => {
  const body = (await req.json().catch(() => null)) as { id?: unknown; approve?: unknown; label?: unknown } | null;
  const id = typeof body?.id === 'string' && /^[0-9a-f-]{36}$/i.test(body.id) ? body.id : null;
  if (!id || typeof body?.approve !== 'boolean') return json({ error: 'id and approve are required' }, 400);
  const { data, error } = await serviceClient().rpc('review_redemption', { p_redemption_id: id, p_approve: body.approve });
  if (error) return json({ error: error.message }, 400);
  if (data === 'not_found') return json({ error: 'Redemption not found' }, 404);
  if (data === 'not_held') return json({ error: 'Already reviewed' }, 409);
  await logAction(req, {
    action: body.approve ? 'approve' : 'reject', kind: 'redemption', id,
    label: typeof body.label === 'string' ? body.label : null,
  });
  return json({ ok: true, result: data });
});
