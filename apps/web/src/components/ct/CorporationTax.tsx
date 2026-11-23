'use client';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Form } from '@/components/Form';
import { api } from '@/lib/api';
import { qs, useApi, useWorkspace } from '@/lib/workspace';
import { AdjustmentsTab } from './Adjustments';
import { AllowancesTab } from './Allowances';
import { ComputationTab } from './Computation';
import { LossesTab } from './Losses';
import { RulesTab } from './Rules';
import { SubmissionsTab } from './Submissions';
import { TABS, type CtPeriod } from './common';

/**
 * V4-M6 (DEC-104): the Corporation Tax page of the approved design: one CT period at a time (DEC-097), with the computation and return, the
 * adjustments, the capital allowances, the losses, the submissions and the rules as tabs. The API decides every figure and refusal.
 */
export function CorporationTaxScreen() {
  const w = useWorkspace();
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const periods = useApi<{ items: CtPeriod[] }>(w.path('/ct-periods'));
  const years = useApi<{ items: { yearStart: string; yearEnd: string }[] }>(w.can('ct:prepare') ? w.path('/reporting-frameworks') : null);
  const items = periods.data?.items ?? [];
  const period = items.find((p) => p.id === sp.get('period')) ?? items[items.length - 1];
  const tab = TABS.some(([k]) => k === sp.get('tab')) ? sp.get('tab')! : 'computation';
  const go = (o: { period?: string; tab?: string }) => router.replace(`${pathname}${qs({ period: o.period ?? period?.id, tab: o.tab ?? tab })}`);
  const [yearStart, setYearStart] = useState('');

  return (
    <>
      <div className="page-head">
        <div>
          <h1 data-testid="ct-title">{period ? `Company Tax Return for ${period.startDate} to ${period.endDate}` : 'Corporation Tax'}</h1>
          <p className="muted">{w.company.name}{period ? ', CT600 to HMRC' : ''}</p>
        </div>
        {items.length > 1 && (
          <div><label htmlFor="ct-period" style={{ margin: 0 }}>CT period</label>
            <select id="ct-period" value={period?.id} style={{ width: 'auto' }} onChange={(e) => go({ period: e.target.value })}>
              {items.map((p) => <option key={p.id} value={p.id}>{p.startDate} to {p.endDate}</option>)}
            </select></div>
        )}
      </div>
      {periods.error && <p className="error" role="alert">{periods.error}</p>}
      {periods.data && items.length === 0 && <p className="muted" role="status">No CT accounting period yet. Set them up from an accounts year below.</p>}
      {w.can('ct:prepare') && (
        <details open={items.length === 0}>
          <summary>Set up the CT periods of an accounts year</summary>
          <Form submit="Set up the periods" success="Set up." onSubmit={async () => {
            const r = await api<{ items: CtPeriod[] }>(w.path('/ct-periods/derive'), { body: { yearStart }, idempotencyKey: crypto.randomUUID() });
            await periods.reload(); if (r.items[0]) go({ period: r.items[0].id });
          }}>
            <label htmlFor="ct-year">Accounts year</label>
            <select id="ct-year" required value={yearStart} onChange={(e) => setYearStart(e.target.value)}>
              <option value="">Choose an accounts year</option>
              {(years.data?.items ?? []).map((y) => <option key={y.yearStart} value={y.yearStart}>{y.yearStart} to {y.yearEnd}</option>)}
            </select>
          </Form>
        </details>
      )}
      {period && (
        <>
          <nav className="subnav" aria-label="Corporation Tax" data-testid="ct-tabs">
            {TABS.map(([k, l]) => <Link key={k} href={`${pathname}${qs({ period: period.id, tab: k })}`} aria-current={k === tab ? 'page' : undefined} replace>{l}</Link>)}
          </nav>
          {tab === 'computation' && <ComputationTab key={period.id} period={period} reloadPeriods={periods.reload} />}
          {tab === 'adjustments' && <AdjustmentsTab key={period.id} period={period} />}
          {tab === 'allowances' && <AllowancesTab key={period.id} period={period} />}
          {tab === 'losses' && <LossesTab key={period.id} period={period} />}
          {tab === 'submissions' && <SubmissionsTab key={period.id} period={period} />}
          {tab === 'rules' && <RulesTab />}
        </>
      )}
    </>
  );
}
