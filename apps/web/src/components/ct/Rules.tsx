'use client';
import { useState } from 'react';
import { Form } from '@/components/Form';
import { api } from '@/lib/api';
import { useApi, useWorkspace } from '@/lib/workspace';
import { Verified } from './common';

/**
 * V4-M6 (DEC-104): the rules tab: the Corporation Tax rules (rates and limits, the longest CT period, capital allowances, the CT600 box map) with
 * their sources, as the firm entered them (DEC-097). A holder of tax:rule-verify verifies one; the API refuses the person who entered it.
 * Entering rules stays with the import tool and the API.
 */
interface Rule { id: string; kind: string; effectiveFrom: string; effectiveTo: string | null; parameters: Record<string, unknown>; source: { url: string; provision: string; retrievedOn: string }; verificationStatus: string }
const KIND_NAMES: Record<string, string> = {
  CT_RATES: 'Rates and limits', PERIOD_MAX_MONTHS: 'Longest CT period', AIA_LIMIT: 'Annual investment allowance', WDA_RATES: 'Writing-down allowance rates',
  SMALL_POOL_LIMIT: 'Small pools limit', CT600_FORM: 'CT600 box map',
};
const show = (p: Record<string, unknown>) => Object.entries(p).map(([k, v]) => (k === 'boxes' ? `${Object.keys(v as object).length} boxes` : typeof v === 'object' ? `${k} ${JSON.stringify(v)}` : `${k} ${String(v)}`)).join('; ');

export function RulesTab() {
  const w = useWorkspace();
  const rules = useApi<{ items: Rule[] }>(w.path('/ct-rules'));
  const [v, setV] = useState({ id: '', notes: '' });
  const items = rules.data?.items ?? [];
  return (
    <div className="card">
      <h2>Corporation Tax rules</h2>
      <p className="muted">Organisation data: every rate, limit and box comes from a rule with its source, used only once someone other than the person who entered it has verified it.</p>
      {rules.error && <p className="error" role="alert">{rules.error}</p>}
      <table data-testid="ct-rule-list">
        <thead><tr><th>Rule</th><th>From</th><th>Values</th><th>Source</th><th>State</th></tr></thead>
        <tbody>{items.map((r) => (
          <tr key={r.id}><td>{KIND_NAMES[r.kind] ?? r.kind}</td><td>{r.effectiveFrom}{r.effectiveTo ? ` to ${r.effectiveTo}` : ''}</td><td>{show(r.parameters)}</td>
            <td><a href={r.source.url} target="_blank" rel="noreferrer">{r.source.provision}</a></td><td><Verified status={r.verificationStatus} /></td></tr>
        ))}</tbody>
      </table>
      {w.can('tax:rule-verify') && items.some((r) => r.verificationStatus !== 'VERIFIED') && (
        <Form submit="Verify the rule" success="Verified." onSubmit={async () => {
          await api(w.path(`/ct-rules/${v.id}/verify`), { body: { notes: v.notes }, idempotencyKey: crypto.randomUUID() }); setV({ id: '', notes: '' }); await rules.reload();
        }}>
          <div className="row">
            <div><label htmlFor="cr-rule">Rule to verify</label>
              <select id="cr-rule" required value={v.id} onChange={(e) => setV({ ...v, id: e.target.value })}>
                <option value="">Choose a rule</option>
                {items.filter((r) => r.verificationStatus !== 'VERIFIED').map((r) => <option key={r.id} value={r.id}>{KIND_NAMES[r.kind] ?? r.kind} from {r.effectiveFrom}</option>)}
              </select></div>
            <div><label htmlFor="cr-notes">What you checked against the source</label><input id="cr-notes" required value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} /></div>
          </div>
        </Form>
      )}
    </div>
  );
}
