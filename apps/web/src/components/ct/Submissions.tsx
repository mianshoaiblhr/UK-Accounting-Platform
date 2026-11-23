'use client';
import { useState } from 'react';
import { Form } from '@/components/Form';
import { api } from '@/lib/api';
import { useApi, useWorkspace } from '@/lib/workspace';
import { DocumentSelect, useAction, useDocuments, type CtComputation, type CtPeriod, type CtReturn } from './common';

/**
 * V4-M6 (DEC-104): the submissions tab: the CT return of the approved computation (V4-M5) along DRAFT -> VALIDATED -> AUTHORISED -> SUBMITTED ->
 * ACCEPTED or REJECTED, or recorded when filed elsewhere. The statuses, checks and refusals are the API's. The HMRC connection is a test
 * stand-in: nothing reaches HMRC.
 */
const PATH = ['DRAFT', 'VALIDATED', 'AUTHORISED', 'SUBMITTED', 'ACCEPTED'];
const STEP_NAMES: Record<string, string> = { DRAFT: 'Draft', VALIDATED: 'Validated', AUTHORISED: 'Declared', SUBMITTED: 'Submitted', ACCEPTED: 'Accepted', REJECTED: 'Rejected' };

function Steps({ status }: { status: string }) {
  const path = status === 'REJECTED' ? [...PATH.slice(0, 4), 'REJECTED'] : PATH;
  const at = path.indexOf(status);
  return <ol className="steps" data-testid="ct-return-steps">{path.map((s, i) => <li key={s} className={i < at ? 'done' : i === at ? 'current' : ''} aria-current={i === at ? 'step' : undefined}>{STEP_NAMES[s]}</li>)}</ol>;
}

export function SubmissionsTab({ period }: { period: CtPeriod }) {
  const w = useWorkspace();
  const may = w.can('ct:file');
  const comps = useApi<{ items: CtComputation[] }>(w.path(`/ct-periods/${period.id}/computations`));
  const returns = useApi<{ items: CtReturn[] }>(w.path('/ct-returns'));
  const mine = (returns.data?.items ?? []).filter((r) => r.periodId === period.id);
  const live = mine.find((r) => r.status !== 'REJECTED');
  const detail = useApi<CtReturn>(live ? w.path(`/ct-returns/${live.id}`) : null);
  const { data: officers } = useApi<{ items: { role: string; contact: { id: string; name: string } }[] }>(may ? w.path('/officers') : null);
  const docs = useDocuments(may);
  const act = useAction();
  const [decl, setDecl] = useState({ directorContactId: '', declaredOn: '', evidenceDocumentId: '' });
  const [rec, setRec] = useState({ reference: '', acceptedOn: '', evidenceDocumentId: '' });
  const approved = comps.data?.items.find((c) => !c.supersededById && c.status === 'APPROVED');
  const reload = async () => { await returns.reload(); await detail.reload(); };
  const step = (s: string) => act.run(async () => { await api(w.path(`/ct-returns/${live!.id}/${s}`), { body: {}, idempotencyKey: crypto.randomUUID() }); await reload(); });
  const r = detail.data;
  const directors = (officers?.items ?? []).filter((o) => o.role === 'DIRECTOR');

  return (
    <div className="card" data-testid="ct-return" data-status={r?.status ?? 'NONE'}>
      <h2>Company Tax Return</h2>
      {!live && (
        <>
          <p className="muted">{approved ? 'The computation is approved. Starting the return attaches the CT600 with its boxes, the computation in iXBRL and the accounts in iXBRL.' : 'A return is started once the period\'s computation is approved.'}</p>
          {mine.filter((x) => x.status === 'REJECTED').map((x) => <p key={x.id} className="error">An earlier return was rejected: {x.rejectionReasons.join('; ')}</p>)}
          {may && approved && <button disabled={act.busy} onClick={() => act.run(async () => { await api(w.path('/ct-returns'), { body: { computationId: approved.id }, idempotencyKey: crypto.randomUUID() }); await reload(); })}>Start the return</button>}
        </>
      )}
      {r && (
        <>
          <Steps status={r.status} />
          {r.hmrcReference && <p>HMRC reference <strong data-testid="ct-hmrc-reference">{r.hmrcReference}</strong>, accepted {r.acceptedOn}{r.mode === 'RECORDED' ? ' (filed outside the platform)' : ''}.</p>}
          {r.rejectionReasons.length > 0 && <ul className="error">{r.rejectionReasons.map((x) => <li key={x}>{x}</li>)}</ul>}
          <p className="muted">{r.notice}</p>
          {may && (
            <div className="inline-actions">
              {r.status === 'DRAFT' && <button disabled={act.busy} onClick={() => step('validate')}>Validate</button>}
              {r.status === 'AUTHORISED' && <button disabled={act.busy} onClick={() => step('submit')}>Submit to HMRC</button>}
              {r.status === 'SUBMITTED' && <button disabled={act.busy} onClick={() => step('status')}>Read the status</button>}
            </div>
          )}
          {may && r.status === 'VALIDATED' && (
            <>
              <h3>The director&apos;s declaration</h3>
              <Form submit="Record the declaration" onSubmit={async () => { await api(w.path(`/ct-returns/${r.id}/authorise`), { body: decl, idempotencyKey: crypto.randomUUID() }); await reload(); }}>
                <div className="row">
                  <div><label htmlFor="dc-director">Declared by</label>
                    <select id="dc-director" required value={decl.directorContactId} onChange={(e) => setDecl({ ...decl, directorContactId: e.target.value })}>
                      <option value="">Choose a director</option>{directors.map((o) => <option key={o.contact.id} value={o.contact.id}>{o.contact.name}</option>)}
                    </select></div>
                  <div><label htmlFor="dc-date">Declared on</label><input id="dc-date" type="date" required value={decl.declaredOn} onChange={(e) => setDecl({ ...decl, declaredOn: e.target.value })} /></div>
                  <DocumentSelect id="dc-evidence" label="Evidence of the declaration" value={decl.evidenceDocumentId} onChange={(v) => setDecl({ ...decl, evidenceDocumentId: v })} docs={docs} />
                </div>
              </Form>
            </>
          )}
          {may && (r.status === 'VALIDATED' || r.status === 'AUTHORISED') && (
            <details>
              <summary>Filed outside the platform?</summary>
              <Form submit="Record the return filed elsewhere" onSubmit={async () => { await api(w.path(`/ct-returns/${r.id}/record`), { body: rec, idempotencyKey: crypto.randomUUID() }); await reload(); }}>
                <div className="row">
                  <div><label htmlFor="cr-ref">HMRC reference</label><input id="cr-ref" required value={rec.reference} onChange={(e) => setRec({ ...rec, reference: e.target.value })} /></div>
                  <div><label htmlFor="cr-date">Accepted on</label><input id="cr-date" type="date" required value={rec.acceptedOn} onChange={(e) => setRec({ ...rec, acceptedOn: e.target.value })} /></div>
                  <DocumentSelect id="cr-evidence" label="Evidence of acceptance" value={rec.evidenceDocumentId} onChange={(v) => setRec({ ...rec, evidenceDocumentId: v })} docs={docs} />
                </div>
              </Form>
            </details>
          )}
          <table data-testid="ct-return-events">
            <thead><tr><th>Step</th><th>When</th><th>Note</th></tr></thead>
            <tbody>{r.events.map((e) => <tr key={e.id}><td>{STEP_NAMES[e.toStatus] ?? e.toStatus}</td><td className="date">{e.at.slice(0, 16).replace('T', ' ')}</td><td>{e.note ?? ''}</td></tr>)}</tbody>
          </table>
        </>
      )}
      {act.error && <p className="error" role="alert">{act.error}</p>}
    </div>
  );
}
