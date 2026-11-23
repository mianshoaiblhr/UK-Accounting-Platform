'use client';
import { useState } from 'react';
import { Form } from '@/components/Form';
import { api } from '@/lib/api';
import { showAmount } from '@/lib/format';
import { useApi, useWorkspace } from '@/lib/workspace';
import { DocumentSelect, Verified, useAction, useDocuments, type CtPeriod } from './common';

/**
 * V4-M6 (DEC-104): the capital allowances tab: the computation as the API works it from the fixed-asset register's tax fields (V4-M3), stored
 * as read; the stored computations with their stale marks; the pools' opening balances, entered with evidence and verified by a second person.
 */
interface Pool { pool: string; assetId: string | null; opening: string; additions: string; disposals: string; available: string; rate: string; writingDownAllowance: string; smallPool: boolean;
  balancingAllowance: string; balancingCharge: string; closing: string }
interface Preview {
  computation: { fraction: string; aia: { limit: string; available: string; claimed: string; claims: { assetId: string; number: number; description: string; acquiredOn: string; cost: string; aia: string; toMainPool: string }[] };
    pools: Pool[]; disposals: { assetId: string; number: number; description: string; disposedOn: string; pool: string | null; proceeds: string; cost: string; disposalValue: string }[];
    totals: { aia: string; writingDownAllowances: string; balancingAllowances: string; allowances: string; balancingCharges: string } };
  notQualifying: { number: number; description: string; cost: string }[]; problems: string[]; fingerprint: string; notice: string;
}
interface Stored { id: string; preparedAt: string; supersededById: string | null; stale: boolean; fingerprint: string }
interface Opening { id: string; pool: string; assetId: string | null; asOf: string; amount: string; reason: string; verificationStatus: string }
const POOL_NAMES: Record<string, string> = { MAIN: 'Main pool', SPECIAL_RATE: 'Special rate pool', SINGLE_ASSET: 'Single asset pool' };
const day = (s: string) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };

export function AllowancesTab({ period }: { period: CtPeriod }) {
  const w = useWorkspace();
  const preview = useApi<Preview>(w.path(`/ct-periods/${period.id}/capital-allowances`));
  const stored = useApi<{ items: Stored[] }>(w.path(`/ct-periods/${period.id}/capital-allowances/computations`));
  const openings = useApi<{ items: Opening[] }>(w.path('/ca-pool-openings'));
  const assets = useApi<{ items: { id: string; number: number; description: string }[] }>(w.path('/fixed-assets')).data?.items ?? [];
  const docs = useDocuments(w.can('ct:prepare'));
  const act = useAction();
  const reload = async () => { await preview.reload(); await stored.reload(); await openings.reload(); };
  const assetName = (id: string | null) => { const a = assets.find((x) => x.id === id); return a ? `${a.number} ${a.description}` : ''; };
  // the day before the period starts: the date an opening balance of the first period is entered at (a date for the form, not a figure)
  const [o, setO] = useState({ pool: 'MAIN', assetId: '', asOf: day(period.startDate), amount: '', evidenceDocumentId: '', reason: '' });
  const [verify, setVerify] = useState({ id: '', notes: '' });
  const c = preview.data?.computation;

  return (
    <>
      <div className="card">
        <h2>Capital allowances</h2>
        {preview.error && <p className="error" role="alert">{preview.error}</p>}
        {c && (
          <>
            <p className="muted">Fraction of a year: {c.fraction}. Annual investment allowance available {showAmount(c.aia.available)} of {showAmount(c.aia.limit)}.</p>
            {c.aia.claims.length > 0 && (
              <table data-testid="ca-aia">
                <thead><tr><th>Annual investment allowance</th><th>Acquired</th><th className="num">Cost</th><th className="num">AIA</th><th className="num">To the main pool</th></tr></thead>
                <tbody>{c.aia.claims.map((x) => <tr key={x.assetId}><td>{x.number} {x.description}</td><td>{x.acquiredOn}</td><td className="num">{showAmount(x.cost)}</td><td className="num">{showAmount(x.aia)}</td><td className="num">{showAmount(x.toMainPool)}</td></tr>)}</tbody>
              </table>
            )}
            <table data-testid="ca-pools">
              <thead><tr><th>Pool</th><th className="num">Brought forward</th><th className="num">Additions</th><th className="num">Disposals</th><th className="num">Allowance</th><th className="num">Balancing charge</th><th className="num">Carried forward</th></tr></thead>
              <tbody>{c.pools.map((p) => (
                <tr key={`${p.pool}${p.assetId ?? ''}`}><td>{POOL_NAMES[p.pool]}{p.assetId ? `: ${assetName(p.assetId)}` : ''}{p.smallPool ? <span className="muted"> (small pool)</span> : ''}</td>
                  <td className="num">{showAmount(p.opening)}</td><td className="num">{showAmount(p.additions)}</td><td className="num">{showAmount(p.disposals)}</td>
                  <td className="num">{showAmount(p.balancingAllowance !== '0.00' ? p.balancingAllowance : p.writingDownAllowance)}</td><td className="num">{showAmount(p.balancingCharge)}</td><td className="num">{showAmount(p.closing)}</td></tr>
              ))}</tbody>
            </table>
            <table>
              <tbody>
                <tr><td>Annual investment allowance</td><td className="num">{showAmount(c.totals.aia)}</td></tr>
                <tr><td>Writing-down allowances</td><td className="num">{showAmount(c.totals.writingDownAllowances)}</td></tr>
                <tr><td>Balancing allowances</td><td className="num">{showAmount(c.totals.balancingAllowances)}</td></tr>
                <tr className="total"><td>Capital allowances</td><td className="num" data-testid="ca-total">{showAmount(c.totals.allowances)}</td></tr>
                <tr><td>Balancing charges</td><td className="num">{showAmount(c.totals.balancingCharges)}</td></tr>
              </tbody>
            </table>
            {preview.data!.notQualifying.length > 0 && <p className="muted">Not qualifying: {preview.data!.notQualifying.map((x) => `${x.number} ${x.description}`).join(', ')}.</p>}
          </>
        )}
        {preview.data && preview.data.problems.length > 0 && <div role="status" data-testid="ca-problems"><h3>Before they can be stored</h3><ul>{preview.data.problems.map((x) => <li key={x}>{x}</li>)}</ul></div>}
        {preview.data && w.can('ct:prepare') && stored.data?.items.find((x) => !x.supersededById)?.fingerprint !== preview.data.fingerprint && (
          <div className="inline-actions">
            <button disabled={act.busy || preview.data.problems.length > 0} onClick={() => act.run(async () => {
              await api(w.path(`/ct-periods/${period.id}/capital-allowances`), { body: { fingerprint: preview.data!.fingerprint }, idempotencyKey: crypto.randomUUID() }); await reload();
            })}>Store the capital allowances</button>
          </div>
        )}
        {act.error && <p className="error" role="alert">{act.error}</p>}
        {(stored.data?.items ?? []).length > 0 && (
          <p data-testid="ca-stored">Stored {stored.data!.items[0]!.preparedAt.slice(0, 10)}{stored.data!.items[0]!.stale ? <span className="error"> — the previous period has changed: store them again</span> : ''}</p>
        )}
        {preview.data && <p className="muted">{preview.data.notice}</p>}
      </div>

      <div className="card">
        <h2>Opening balances</h2>
        <p className="muted">The written-down value of each pool before the first period kept here, with its evidence.</p>
        <table data-testid="ca-openings">
          <thead><tr><th>Pool</th><th>At</th><th className="num">Amount</th><th>Reason</th><th>State</th></tr></thead>
          <tbody>{(openings.data?.items ?? []).map((x) => <tr key={x.id}><td>{POOL_NAMES[x.pool]}{x.assetId ? `: ${assetName(x.assetId)}` : ''}</td><td>{x.asOf}</td><td className="num">{showAmount(x.amount)}</td><td>{x.reason}</td><td><Verified status={x.verificationStatus} /></td></tr>)}</tbody>
        </table>
        {w.can('tax:rule-verify') && (openings.data?.items ?? []).some((x) => x.verificationStatus !== 'VERIFIED') && (
          <Form submit="Verify the balance" success="Verified." onSubmit={async () => {
            await api(w.path(`/ca-pool-openings/${verify.id}/verify`), { body: { notes: verify.notes }, idempotencyKey: crypto.randomUUID() }); setVerify({ id: '', notes: '' }); await reload();
          }}>
            <div className="row">
              <div><label htmlFor="cv-id">Balance to verify</label>
                <select id="cv-id" required value={verify.id} onChange={(e) => setVerify({ ...verify, id: e.target.value })}>
                  <option value="">Choose a balance</option>
                  {(openings.data?.items ?? []).filter((x) => x.verificationStatus !== 'VERIFIED').map((x) => <option key={x.id} value={x.id}>{POOL_NAMES[x.pool]} {x.asOf} {showAmount(x.amount)}</option>)}
                </select></div>
              <div><label htmlFor="cv-notes">What you checked</label><input id="cv-notes" required value={verify.notes} onChange={(e) => setVerify({ ...verify, notes: e.target.value })} /></div>
            </div>
          </Form>
        )}
        {w.can('ct:prepare') && (
          <details>
            <summary>Enter an opening balance</summary>
            <Form submit="Enter the balance" success="Entered. It is used once a second person verifies it." onSubmit={async () => {
              await api(w.path('/ca-pool-openings'), { body: { ...o, assetId: o.pool === 'SINGLE_ASSET' ? o.assetId : undefined }, idempotencyKey: crypto.randomUUID() }); setO({ ...o, amount: '', reason: '' }); await reload();
            }}>
              <div className="row">
                <div><label htmlFor="co-pool">Pool</label>
                  <select id="co-pool" value={o.pool} onChange={(e) => setO({ ...o, pool: e.target.value })}>{Object.entries(POOL_NAMES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
                {o.pool === 'SINGLE_ASSET' && (
                  <div><label htmlFor="co-asset">Asset</label>
                    <select id="co-asset" required value={o.assetId} onChange={(e) => setO({ ...o, assetId: e.target.value })}>
                      <option value="">Choose an asset</option>{assets.map((a) => <option key={a.id} value={a.id}>{a.number} {a.description}</option>)}
                    </select></div>
                )}
                <div><label htmlFor="co-asof">At</label><input id="co-asof" type="date" required value={o.asOf} onChange={(e) => setO({ ...o, asOf: e.target.value })} /></div>
                <div><label htmlFor="co-amount">Written-down value</label><input id="co-amount" required value={o.amount} onChange={(e) => setO({ ...o, amount: e.target.value })} /></div>
              </div>
              <div className="row">
                <DocumentSelect id="co-evidence" label="Evidence" value={o.evidenceDocumentId} onChange={(v) => setO({ ...o, evidenceDocumentId: v })} docs={docs} />
                <div><label htmlFor="co-reason">Reason</label><input id="co-reason" required value={o.reason} onChange={(e) => setO({ ...o, reason: e.target.value })} /></div>
              </div>
            </Form>
          </details>
        )}
      </div>
    </>
  );
}
