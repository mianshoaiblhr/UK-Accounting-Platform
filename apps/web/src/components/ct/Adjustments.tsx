'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Form } from '@/components/Form';
import { api } from '@/lib/api';
import { showAmount } from '@/lib/format';
import { qs, useApi, useWorkspace } from '@/lib/workspace';
import { CATEGORY_NAMES, DocumentSelect, Verified, useDocuments, type CtPeriod } from './common';

/**
 * V4-M6 (DEC-104): the adjustments tab: the adjusted profit as the API reads it from the ledger (V4-M2), each rule-made line linked to the
 * account's ledger lines and each manual line to its evidence; the account rules (entered with ct:prepare, verified by a second person) and the
 * manual adjustments (withdrawn, never removed).
 */
interface Adjustment { source: 'RULE' | 'MANUAL'; ruleId?: string; adjustmentId?: string; category: string; direction: string; amount: string; description: string; verificationStatus?: string;
  drilldown?: { accountId: string; from: string; to: string }; evidenceDocumentId?: string }
interface Statement { accountingProfit: string; adjustments: Adjustment[]; totalAdded: string; totalDeducted: string; adjustedProfit: string; problems: string[]; notice: string }
interface Rule { id: string; accountId: string; category: string; percentage: string; effectiveFrom: string; effectiveTo: string | null; reason: string; verificationStatus: string }
interface Manual { id: string; category: string; direction: string; amount: string; description: string; withdrawn: { reason: string } | null }
interface Account { id: string; code: string; name: string; type: string }

export function AdjustmentsTab({ period }: { period: CtPeriod }) {
  const w = useWorkspace();
  const statement = useApi<Statement>(w.path(`/ct-periods/${period.id}/adjusted-profit`));
  const rules = useApi<{ items: Rule[] }>(w.path('/ct-adjustment-rules'));
  const manual = useApi<{ items: Manual[] }>(w.path(`/ct-periods/${period.id}/adjustments`));
  const accounts = useApi<{ items: Account[] }>(w.path('/accounts')).data?.items ?? [];
  const docs = useDocuments(w.can('ct:prepare'));
  const reload = async () => { await statement.reload(); await rules.reload(); await manual.reload(); };
  const acc = (id: string) => accounts.find((a) => a.id === id);
  const s = statement.data;
  const [rule, setRule] = useState({ accountId: '', category: 'DISALLOWABLE', percentage: '100', effectiveFrom: period.startDate, provision: '', reason: '' });
  const [verify, setVerify] = useState({ id: '', notes: '' });
  const [adj, setAdj] = useState({ category: 'OTHER', direction: 'ADD', amount: '', description: '', evidenceDocumentId: '' });
  const [withdraw, setWithdraw] = useState({ id: '', reason: '' });

  return (
    <>
      <div className="card">
        <h2>Profit adjusted for tax</h2>
        {statement.error && <p className="error" role="alert">{statement.error}</p>}
        {s && (
          <table data-testid="ct-adjusted">
            <thead><tr><th>Line</th><th>Kind</th><th className="num">Amount</th></tr></thead>
            <tbody>
              <tr><td>Profit before taxation, per the accounts</td><td /><td className="num">{showAmount(s.accountingProfit)}</td></tr>
              {s.adjustments.map((a, i) => (
                <tr key={i} data-source={a.source}>
                  <td className="indent">{a.drilldown ? <Link href={`${w.base}/ledger${qs({ accountId: a.drilldown.accountId, from: a.drilldown.from, to: a.drilldown.to, excludeClosing: 'true' })}`}>{a.description}</Link> : a.description}
                    {a.source === 'MANUAL' && <span className="muted"> (manual, with evidence)</span>}</td>
                  <td>{CATEGORY_NAMES[a.category] ?? a.category}{a.verificationStatus && a.verificationStatus !== 'VERIFIED' ? <> <Verified status={a.verificationStatus} /></> : null}</td>
                  <td className="num">{a.direction === 'DEDUCT' ? `(${showAmount(a.amount)})` : showAmount(a.amount)}</td>
                </tr>
              ))}
              <tr className="total"><td>Profit adjusted for tax</td><td /><td className="num" data-testid="ct-adjusted-profit">{showAmount(s.adjustedProfit)}</td></tr>
            </tbody>
          </table>
        )}
        {s && s.problems.length > 0 && <div role="status"><h3>Needs attention</h3><ul>{s.problems.map((x) => <li key={x}>{x}</li>)}</ul></div>}
        {s && <p className="muted">{s.notice}</p>}
      </div>

      <div className="card">
        <h2>Account rules</h2>
        <p className="muted">The share of an account&apos;s movement added back or deducted. A rule is used once someone other than the person who entered it has verified it.</p>
        <table data-testid="ct-rules-table">
          <thead><tr><th>Account</th><th>Category</th><th className="num">Share</th><th>From</th><th>Reason</th><th>State</th></tr></thead>
          <tbody>{(rules.data?.items ?? []).map((r) => (
            <tr key={r.id}><td>{acc(r.accountId) ? `${acc(r.accountId)!.code} ${acc(r.accountId)!.name}` : r.accountId}</td><td>{CATEGORY_NAMES[r.category] ?? r.category}</td><td className="num">{r.percentage}%</td>
              <td>{r.effectiveFrom}{r.effectiveTo ? ` to ${r.effectiveTo}` : ''}</td><td>{r.reason}</td><td><Verified status={r.verificationStatus} /></td></tr>
          ))}</tbody>
        </table>
        {w.can('tax:rule-verify') && (rules.data?.items ?? []).some((r) => r.verificationStatus !== 'VERIFIED') && (
          <Form submit="Verify the rule" success="Verified." onSubmit={async () => {
            await api(w.path(`/ct-adjustment-rules/${verify.id}/verify`), { body: { notes: verify.notes }, idempotencyKey: crypto.randomUUID() }); setVerify({ id: '', notes: '' }); await reload();
          }}>
            <div className="row">
              <div><label htmlFor="vr-rule">Rule to verify</label>
                <select id="vr-rule" required value={verify.id} onChange={(e) => setVerify({ ...verify, id: e.target.value })}>
                  <option value="">Choose a rule</option>
                  {(rules.data?.items ?? []).filter((r) => r.verificationStatus !== 'VERIFIED').map((r) => <option key={r.id} value={r.id}>{acc(r.accountId)?.code} {CATEGORY_NAMES[r.category]} {r.percentage}%</option>)}
                </select></div>
              <div><label htmlFor="vr-notes">What you checked</label><input id="vr-notes" required value={verify.notes} onChange={(e) => setVerify({ ...verify, notes: e.target.value })} /></div>
            </div>
          </Form>
        )}
        {w.can('ct:prepare') && (
          <details>
            <summary>Add a rule</summary>
            <Form submit="Add the rule" success="Added. It is used once a second person verifies it." onSubmit={async () => {
              await api(w.path('/ct-adjustment-rules'), { body: { ...rule, provision: rule.provision.trim() || undefined }, idempotencyKey: crypto.randomUUID() }); setRule({ ...rule, accountId: '', reason: '' }); await reload();
            }}>
              <div className="row">
                <div><label htmlFor="ar-account">Account</label>
                  <select id="ar-account" required value={rule.accountId} onChange={(e) => setRule({ ...rule, accountId: e.target.value })}>
                    <option value="">Choose an account</option>
                    {accounts.filter((a) => a.type === 'INCOME' || a.type === 'EXPENSE').map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}
                  </select></div>
                <div><label htmlFor="ar-category">Category</label>
                  <select id="ar-category" value={rule.category} onChange={(e) => setRule({ ...rule, category: e.target.value })}>
                    {Object.entries(CATEGORY_NAMES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select></div>
                <div><label htmlFor="ar-pct">Share (%)</label><input id="ar-pct" required value={rule.percentage} onChange={(e) => setRule({ ...rule, percentage: e.target.value })} /></div>
                <div><label htmlFor="ar-from">From</label><input id="ar-from" type="date" required value={rule.effectiveFrom} onChange={(e) => setRule({ ...rule, effectiveFrom: e.target.value })} /></div>
              </div>
              <div className="row">
                <div><label htmlFor="ar-provision">Provision relied on (optional)</label><input id="ar-provision" value={rule.provision} onChange={(e) => setRule({ ...rule, provision: e.target.value })} /></div>
                <div><label htmlFor="ar-reason">Reason</label><input id="ar-reason" required value={rule.reason} onChange={(e) => setRule({ ...rule, reason: e.target.value })} /></div>
              </div>
            </Form>
          </details>
        )}
      </div>

      <div className="card">
        <h2>Manual adjustments</h2>
        <table data-testid="ct-manual">
          <thead><tr><th>Description</th><th>Category</th><th className="num">Amount</th><th>State</th></tr></thead>
          <tbody>{(manual.data?.items ?? []).map((m) => (
            <tr key={m.id}><td>{m.description}</td><td>{CATEGORY_NAMES[m.category] ?? m.category}</td><td className="num">{m.direction === 'DEDUCT' ? `(${showAmount(m.amount)})` : showAmount(m.amount)}</td>
              <td>{m.withdrawn ? <span className="muted">Withdrawn: {m.withdrawn.reason}</span> : 'Counted'}</td></tr>
          ))}</tbody>
        </table>
        {w.can('ct:prepare') && (
          <>
            <details>
              <summary>Add a manual adjustment</summary>
              <Form submit="Add the adjustment" success="Added." onSubmit={async () => {
                await api(w.path(`/ct-periods/${period.id}/adjustments`), { body: adj, idempotencyKey: crypto.randomUUID() }); setAdj({ ...adj, amount: '', description: '', evidenceDocumentId: '' }); await reload();
              }}>
                <div className="row">
                  <div><label htmlFor="ma-desc">Description</label><input id="ma-desc" required value={adj.description} onChange={(e) => setAdj({ ...adj, description: e.target.value })} /></div>
                  <div><label htmlFor="ma-dir">Add or deduct</label>
                    <select id="ma-dir" value={adj.direction} onChange={(e) => setAdj({ ...adj, direction: e.target.value })}><option value="ADD">Add back</option><option value="DEDUCT">Deduct</option></select></div>
                  <div><label htmlFor="ma-amount">Amount</label><input id="ma-amount" required value={adj.amount} onChange={(e) => setAdj({ ...adj, amount: e.target.value })} /></div>
                </div>
                <div className="row">
                  <div><label htmlFor="ma-cat">Category</label>
                    <select id="ma-cat" value={adj.category} onChange={(e) => setAdj({ ...adj, category: e.target.value })}>
                      {Object.entries(CATEGORY_NAMES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </select></div>
                  <DocumentSelect id="ma-evidence" label="Evidence" value={adj.evidenceDocumentId} onChange={(v) => setAdj({ ...adj, evidenceDocumentId: v })} docs={docs} />
                </div>
              </Form>
            </details>
            {(manual.data?.items ?? []).some((m) => !m.withdrawn) && (
              <details>
                <summary>Withdraw an adjustment</summary>
                <Form submit="Withdraw" success="Withdrawn. It stays on record." onSubmit={async () => {
                  await api(w.path(`/ct-periods/${period.id}/adjustments/${withdraw.id}/withdraw`), { body: { reason: withdraw.reason }, idempotencyKey: crypto.randomUUID() }); setWithdraw({ id: '', reason: '' }); await reload();
                }}>
                  <div className="row">
                    <div><label htmlFor="wd-id">Adjustment</label>
                      <select id="wd-id" required value={withdraw.id} onChange={(e) => setWithdraw({ ...withdraw, id: e.target.value })}>
                        <option value="">Choose an adjustment</option>
                        {(manual.data?.items ?? []).filter((m) => !m.withdrawn).map((m) => <option key={m.id} value={m.id}>{m.description}</option>)}
                      </select></div>
                    <div><label htmlFor="wd-reason">Reason</label><input id="wd-reason" required value={withdraw.reason} onChange={(e) => setWithdraw({ ...withdraw, reason: e.target.value })} /></div>
                  </div>
                </Form>
              </details>
            )}
          </>
        )}
      </div>
    </>
  );
}
