'use client';
import { Fragment, useState } from 'react';
import { Form } from '@/components/Form';
import { api } from '@/lib/api';
import { showAmount } from '@/lib/format';
import { useApi, useWorkspace } from '@/lib/workspace';
import { BASIS_NAMES, CT600_LABELS, bracket, useAction, type CtComputation, type CtPeriod, type CtPreview, type CtReturn } from './common';

/**
 * V4-M6 (DEC-104): the computation and return tab of the approved design: the computation as the API works it (V4-M2 to V4-M4), its problems,
 * preparation and approval by two people, the CT600 from the approved computation with the boxes the return holds (V4-M5), and beside it the
 * rate, the sign-off, the tax profile and the attachments.
 */
interface Statement { accountingProfit: string; adjustments: { source: string; direction: string; amount: string; description: string; category: string }[] }
const amt = (v: string) => bracket(String(showAmount(v)));

export function ComputationTab({ period, reloadPeriods }: { period: CtPeriod; reloadPeriods: () => Promise<void> }) {
  const w = useWorkspace();
  const p = (s: string) => w.path(`/ct-periods/${period.id}${s}`);
  const [claim, setClaim] = useState('');
  const [shownClaim, setShownClaim] = useState('');
  const preview = useApi<CtPreview>(p(`/computation${shownClaim ? `?carryBack=${encodeURIComponent(shownClaim)}` : ''}`));
  const statement = useApi<Statement>(p('/adjusted-profit'));
  const comps = useApi<{ items: CtComputation[] }>(p('/computations'));
  const current = comps.data?.items.find((c) => !c.supersededById);
  const ct600 = useApi<Record<string, unknown> & { financialYears: Record<string, unknown>[] }>(current?.status === 'APPROVED' ? p('/ct600') : null);
  const returns = useApi<{ items: CtReturn[] }>(w.path('/ct-returns'));
  const ret = returns.data?.items.find((r) => r.periodId === period.id && r.status !== 'REJECTED');
  const act = useAction();
  const [notes, setNotes] = useState('');
  const reload = async () => { await preview.reload(); await comps.reload(); await ct600.reload(); };
  const r = preview.data?.result;
  // the API's fingerprints compared as they come: nothing to prepare while the current computation holds the figures shown
  const upToDate = !!current && !!preview.data && current.fingerprint === preview.data.fingerprint;
  const value = (field: string): string | undefined => {
    const d = ct600.data; if (!d) return undefined;
    const [head, tail] = field.split('.');
    const v = head === 'fy1' || head === 'fy2' ? d.financialYears[head === 'fy1' ? 0 : 1]?.[tail!] : tail ? (d[head!] as Record<string, unknown> | undefined)?.[tail] : d[head!];
    return v === undefined || v === null ? undefined : String(v);
  };
  const box = (field: string) => ret?.package.form.boxes.find((b) => b.field === field)?.box ?? null;

  return (
    <div className="split">
      <div>
        <div className="card">
          <h2>Tax computation</h2>
          {preview.error && <p className="error" role="alert">{preview.error}</p>}
          {r && statement.data && (
            <table data-testid="ct-computation">
              <thead><tr><th>Line</th><th className="num">Amount</th></tr></thead>
              <tbody>
                <tr><td>Profit before taxation, per the accounts</td><td className="num">{amt(statement.data.accountingProfit)}</td></tr>
                {(['ADD', 'DEDUCT'] as const).map((d) => {
                  const lines = statement.data!.adjustments.filter((a) => a.direction === d);
                  return lines.length === 0 ? null : [
                    <tr key={d} className="group"><td colSpan={2}><strong>{d === 'ADD' ? 'Add back' : 'Deduct'}</strong></td></tr>,
                    ...lines.map((a, i) => <tr key={`${d}${i}`}><td className="indent">{a.description}</td><td className="num">{amt(d === 'DEDUCT' ? `-${a.amount}` : a.amount)}</td></tr>),
                  ];
                })}
                <tr className="total"><td>Profit adjusted for tax</td><td className="num">{amt(r.adjustedProfit)}</td></tr>
                <tr><td>Capital allowances</td><td className="num">{amt(r.allowances === '0.00' ? r.allowances : `-${r.allowances}`)}</td></tr>
                {r.balancingCharges !== '0.00' && <tr><td>Balancing charges</td><td className="num">{amt(r.balancingCharges)}</td></tr>}
                {r.tradingLoss !== '0.00' ? <tr className="total"><td>Trading loss</td><td className="num" data-testid="ct-trading-loss">{amt(`-${r.tradingLoss}`)}</td></tr>
                  : <tr className="total"><td>Trading profit</td><td className="num">{amt(r.tradingProfit)}</td></tr>}
                {r.lossesBroughtForwardUsed !== '0.00' && <tr><td>Trading losses brought forward</td><td className="num">{amt(`-${r.lossesBroughtForwardUsed}`)}</td></tr>}
                {r.lossCarriedBackFromFollowing !== '0.00' && <tr><td>Loss carried back from the next period</td><td className="num">{amt(`-${r.lossCarriedBackFromFollowing}`)}</td></tr>}
                <tr className="total"><td>Profits chargeable to Corporation Tax</td><td className="num" data-testid="ct-ttp">{amt(r.taxableTotalProfits)}</td></tr>
                {r.financialYears.map((y) => (
                  <tr key={y.financialYear}><td>Financial year {y.financialYear}: {showAmount(y.profit)} at {y.rate}%{y.marginalRelief !== '0.00' ? `, less marginal relief ${showAmount(y.marginalRelief)}` : ''}</td><td className="num">{amt(y.tax)}</td></tr>
                ))}
                <tr className="total"><td>Corporation Tax payable</td><td className="num" data-testid="ct-tax">{amt(r.corporationTax)}</td></tr>
              </tbody>
            </table>
          )}
          {preview.data && preview.data.problems.length > 0 && (
            <div role="status" data-testid="ct-problems"><h3>Before it can be prepared</h3><ul>{preview.data.problems.map((x) => <li key={x}>{x}</li>)}</ul></div>
          )}
          {r && r.tradingLoss !== '0.00' && w.can('ct:prepare') && (
            <div className="row" style={{ alignItems: 'flex-end', gap: 12 }}>
              <div><label htmlFor="ct-claim">Loss to carry back to the previous period</label><input id="ct-claim" value={claim} onChange={(e) => setClaim(e.target.value)} placeholder="0.00" /></div>
              <button className="secondary" onClick={() => setShownClaim(claim.trim())}>Show with this claim</button>
            </div>
          )}
          {upToDate && <p className="muted" data-testid="ct-up-to-date">The current computation has these figures.</p>}
          {preview.data && !upToDate && w.can('ct:prepare') && (
            <div className="inline-actions">
              <button disabled={act.busy || preview.data.problems.length > 0} onClick={() => act.run(async () => {
                await api(p('/computation'), { body: { fingerprint: preview.data!.fingerprint, ...(shownClaim ? { carryBack: shownClaim } : {}) }, idempotencyKey: crypto.randomUUID() }); await reload();
              })}>Prepare the computation</button>
            </div>
          )}
          {act.error && <p className="error" role="alert">{act.error}</p>}
          {preview.data && <p className="muted">{preview.data.notice}</p>}
        </div>

        <div className="card">
          <h2>CT600</h2>
          {!ct600.data ? <p className="muted" data-testid="ct600-none">The CT600 is drawn from the approved computation.</p> : (
            <table data-testid="ct600">
              <thead><tr><th>Box</th><th>Description</th><th className="num">Amount</th></tr></thead>
              <tbody>{CT600_LABELS.filter(([f]) => value(f) !== undefined).map(([f, label]) => (
                <tr key={f} data-field={f}><td>{box(f) ?? '—'}</td><td>{label}</td><td className="num">{f.endsWith('financialYear') || f.endsWith('rate') || f === 'associatedCompanies' ? value(f) : amt(value(f)!)}</td></tr>
              ))}</tbody>
            </table>
          )}
          {ct600.data && !ret && <p className="muted">Box numbers appear once the return is started (Submissions), from the verified CT600 box map.</p>}
          {ct600.error && <p className="error" role="alert">{ct600.error}</p>}
        </div>
      </div>

      <div>
        <div className="card" data-testid="ct-rate">
          <h2>Rate and payment</h2>
          <dl className="kv">
            <dt>CT period</dt><dd>{period.startDate} to {period.endDate}</dd>
            <dt>Associated companies</dt><dd data-testid="ct-associated">{period.associatedReason === null ? 'Not set' : period.associatedCompanies === 0 ? 'None' : period.associatedCompanies}</dd>
            {r?.financialYears.map((y) => <Fragment key={y.financialYear}><dt>Financial year {y.financialYear}</dt><dd>{BASIS_NAMES[y.basis] ?? y.basis}, {y.days} days</dd></Fragment>)}
          </dl>
          {w.can('ct:prepare') && <Associated period={period} reload={async () => { await reloadPeriods(); await preview.reload(); }} />}
        </div>

        <div className="card" data-testid="ct-signoff">
          <h2>Sign-off</h2>
          {!current ? <p className="muted">Not prepared yet.</p> : (
            <dl className="kv">
              <dt>Prepared</dt><dd>{current.preparedAt.slice(0, 10)}</dd>
              <dt>Approval</dt><dd>{current.approval ? <><span className="badge status-DONE" data-testid="ct-approved">Approved</span> <span className="muted">{current.approval.at.slice(0, 10)}</span></> : <span className="badge MEDIUM" data-testid="ct-awaiting">Waiting</span>}</dd>
              {current.stale && <><dt>Note</dt><dd className="error" data-testid="ct-stale">A neighbouring period&apos;s approved figures have changed: prepare it again.</dd></>}
            </dl>
          )}
          {current?.status === 'PREPARED' && w.can('ct:approve') && (
            <Form submit="Approve the computation" success="Approved." onSubmit={async () => {
              await api(p(`/computations/${current.id}/approve`), { body: { notes }, idempotencyKey: crypto.randomUUID() }); setNotes(''); await reload();
            }}>
              <label htmlFor="ct-notes">What you reviewed</label>
              <input id="ct-notes" required value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Form>
          )}
        </div>

        <TaxProfile />

        <div className="card" data-testid="ct-attachments">
          <h2>Attachments</h2>
          {!ret ? <p className="muted">The accounts and the computation in iXBRL are attached when the return is started.</p> : (
            <ul>
              <li>Accounts in iXBRL <span className="muted">document {ret.package.accountsIxbrl.documentId.slice(0, 8)}, SHA-256 {ret.package.accountsIxbrl.sha256.slice(0, 12)}…</span></li>
              <li><a href={`/api/v1${w.path(`/ct-returns/${ret.id}/computation-ixbrl`)}`} target="_blank" rel="noreferrer">Tax computation in iXBRL</a> <span className="muted">{ret.package.computationIxbrl.factCount} facts tagged</span></li>
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

function Associated({ period, reload }: { period: CtPeriod; reload: () => Promise<void> }) {
  const w = useWorkspace();
  const [v, setV] = useState({ n: String(period.associatedCompanies), reason: '' });
  return (
    <details>
      <summary>Set the associated companies</summary>
      <Form submit="Save" success="Saved." onSubmit={async () => {
        await api(w.path(`/ct-periods/${period.id}/associated-companies`), { body: { associatedCompanies: Number(v.n), reason: v.reason }, idempotencyKey: crypto.randomUUID() }); setV({ ...v, reason: '' }); await reload();
      }}>
        <div className="row">
          <div><label htmlFor="as-n">Associated companies</label><input id="as-n" type="number" min={0} required value={v.n} onChange={(e) => setV({ ...v, n: e.target.value })} /></div>
          <div><label htmlFor="as-reason">Reason</label><input id="as-reason" required value={v.reason} onChange={(e) => setV({ ...v, reason: e.target.value })} /></div>
        </div>
      </Form>
    </details>
  );
}

function TaxProfile() {
  const w = useWorkspace();
  const profile = useApi<{ utr: string | null }>(w.path('/tax-profile'));
  const [v, setV] = useState({ utr: '', reason: '' });
  return (
    <div className="card" data-testid="ct-profile">
      <h2>Tax profile</h2>
      <dl className="kv"><dt>Unique Taxpayer Reference</dt><dd data-testid="ct-utr">{profile.data?.utr ?? 'Not set'}</dd></dl>
      {w.can('ct:prepare') && (
        <details>
          <summary>Set the UTR</summary>
          <Form submit="Save the UTR" success="Saved." onSubmit={async () => {
            await api(w.path('/tax-profile'), { method: 'PUT', body: { utr: v.utr.trim() || null, reason: v.reason } }); setV({ utr: '', reason: '' }); await profile.reload();
          }}>
            <div className="row">
              <div><label htmlFor="utr">UTR (10 digits)</label><input id="utr" value={v.utr} onChange={(e) => setV({ ...v, utr: e.target.value })} /></div>
              <div><label htmlFor="utr-reason">Reason</label><input id="utr-reason" required value={v.reason} onChange={(e) => setV({ ...v, reason: e.target.value })} /></div>
            </div>
          </Form>
        </details>
      )}
    </div>
  );
}
