'use client';
import { useState } from 'react';
import { Form } from '@/components/Form';
import { api } from '@/lib/api';
import { showAmount } from '@/lib/format';
import { useApi, useWorkspace } from '@/lib/workspace';
import { DocumentSelect, Verified, useDocuments, type CtPeriod, type CtPreview } from './common';

/**
 * V4-M6 (DEC-104): the losses tab: the losses of the period as the computation works them (V4-M4), and the trading losses brought forward into
 * the first period kept here, entered with evidence and verified by a second person.
 */
interface Opening { id: string; asOf: string; amount: string; reason: string; verificationStatus: string }
const dayBefore = (s: string) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };

export function LossesTab({ period }: { period: CtPeriod }) {
  const w = useWorkspace();
  const preview = useApi<CtPreview>(w.path(`/ct-periods/${period.id}/computation`));
  const openings = useApi<{ items: Opening[] }>(w.path('/ct-loss-openings'));
  const docs = useDocuments(w.can('ct:prepare'));
  const [o, setO] = useState({ asOf: dayBefore(period.startDate), amount: '', evidenceDocumentId: '', reason: '' });
  const [verify, setVerify] = useState({ id: '', notes: '' });
  const reload = async () => { await preview.reload(); await openings.reload(); };
  const r = preview.data?.result;
  return (
    <>
      <div className="card">
        <h2>Trading losses</h2>
        {preview.error && <p className="error" role="alert">{preview.error}</p>}
        {r && (
          <table data-testid="ct-losses">
            <tbody>
              <tr><td>Brought forward</td><td className="num">{showAmount(r.lossesBroughtForward)}</td></tr>
              <tr><td>Set against this period&apos;s trading profit</td><td className="num">{showAmount(r.lossesBroughtForwardUsed)}</td></tr>
              <tr><td>Trading loss of this period</td><td className="num">{showAmount(r.tradingLoss)}</td></tr>
              <tr><td>Carried back to the previous period</td><td className="num">{showAmount(r.carryBack)}</td></tr>
              <tr><td>Carried back into this period from the next</td><td className="num">{showAmount(r.lossCarriedBackFromFollowing)}</td></tr>
              <tr className="total"><td>Carried forward</td><td className="num" data-testid="ct-losses-cf">{showAmount(r.lossesCarriedForward)}</td></tr>
            </tbody>
          </table>
        )}
        <p className="muted">A carry-back claim is made when the loss period&apos;s computation is prepared (Computation and return).</p>
      </div>
      <div className="card">
        <h2>Losses brought forward into the first period</h2>
        <table data-testid="ct-loss-openings">
          <thead><tr><th>At</th><th className="num">Amount</th><th>Reason</th><th>State</th></tr></thead>
          <tbody>{(openings.data?.items ?? []).map((x) => <tr key={x.id}><td>{x.asOf}</td><td className="num">{showAmount(x.amount)}</td><td>{x.reason}</td><td><Verified status={x.verificationStatus} /></td></tr>)}</tbody>
        </table>
        {w.can('tax:rule-verify') && (openings.data?.items ?? []).some((x) => x.verificationStatus !== 'VERIFIED') && (
          <Form submit="Verify the balance" success="Verified." onSubmit={async () => {
            await api(w.path(`/ct-loss-openings/${verify.id}/verify`), { body: { notes: verify.notes }, idempotencyKey: crypto.randomUUID() }); setVerify({ id: '', notes: '' }); await reload();
          }}>
            <div className="row">
              <div><label htmlFor="lv-id">Balance to verify</label>
                <select id="lv-id" required value={verify.id} onChange={(e) => setVerify({ ...verify, id: e.target.value })}>
                  <option value="">Choose a balance</option>
                  {(openings.data?.items ?? []).filter((x) => x.verificationStatus !== 'VERIFIED').map((x) => <option key={x.id} value={x.id}>{x.asOf} {showAmount(x.amount)}</option>)}
                </select></div>
              <div><label htmlFor="lv-notes">What you checked</label><input id="lv-notes" required value={verify.notes} onChange={(e) => setVerify({ ...verify, notes: e.target.value })} /></div>
            </div>
          </Form>
        )}
        {w.can('ct:prepare') && (
          <details>
            <summary>Enter losses brought forward</summary>
            <Form submit="Enter the balance" success="Entered. It is used once a second person verifies it." onSubmit={async () => {
              await api(w.path('/ct-loss-openings'), { body: o, idempotencyKey: crypto.randomUUID() }); setO({ ...o, amount: '', reason: '' }); await reload();
            }}>
              <div className="row">
                <div><label htmlFor="lo-asof">At</label><input id="lo-asof" type="date" required value={o.asOf} onChange={(e) => setO({ ...o, asOf: e.target.value })} /></div>
                <div><label htmlFor="lo-amount">Losses brought forward</label><input id="lo-amount" required value={o.amount} onChange={(e) => setO({ ...o, amount: e.target.value })} /></div>
                <DocumentSelect id="lo-evidence" label="Evidence" value={o.evidenceDocumentId} onChange={(v) => setO({ ...o, evidenceDocumentId: v })} docs={docs} />
                <div><label htmlFor="lo-reason">Reason</label><input id="lo-reason" required value={o.reason} onChange={(e) => setO({ ...o, reason: e.target.value })} /></div>
              </div>
            </Form>
          </details>
        )}
      </div>
    </>
  );
}
