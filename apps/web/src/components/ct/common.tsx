'use client';
import { useState } from 'react';
import { ApiError, errorText } from '@/lib/api';
import { qs, useApi, useWorkspace } from '@/lib/workspace';

/**
 * V4-M6 (DEC-104): what the Corporation Tax screens share. Every figure, status, problem and refusal is the API's (V4-M1 to V4-M5); nothing is
 * worked out here (DEC-048, DEC-071).
 */
export interface CtPeriod { id: string; frameworkId: string; startDate: string; endDate: string; associatedCompanies: number; associatedReason: string | null; version: number }
export interface FyPart { financialYear: number; from: string; to: string; days: number; profit: string; lowerLimit: string; upperLimit: string; basis: string; rate: string; taxAtRate: string; marginalRelief: string; tax: string }
export interface CtResult {
  adjustedProfit: string; allowances: string; balancingCharges: string; tradingProfit: string; tradingLoss: string; lossesBroughtForward: string; lossesBroughtForwardUsed: string;
  profitsBeforeCarryBack: string; lossCarriedBackFromFollowing: string; taxableTotalProfits: string; carryBack: string; lossesCarriedForward: string; associatedCompanies: number;
  financialYears: FyPart[]; corporationTax: string;
}
export interface CtPreview { periodId: string; startDate: string; endDate: string; turnover: string; result: CtResult; problems: string[]; fingerprint: string; notice: string }
export interface CtComputation {
  id: string; status: 'PREPARED' | 'APPROVED'; fingerprint: string; carryBack: string; preparedByUserId: string; preparedAt: string;
  approval: { byUserId: string; at: string; notes: string } | null; supersededById: string | null; stale: boolean;
}
export interface CtReturn {
  id: string; periodId: string; computationId: string; accountsIxbrlDocumentId: string; status: string; mode: string; payloadSha256: string; computationIxbrlSha256: string;
  package: { form: { formVersion: string; boxes: { field: string; box: number | null; value: string }[] }; accountsIxbrl: { documentId: string; sha256: string }; computationIxbrl: { sha256: string; factCount: number } };
  createdAt: string; authority: { directorContactId: string | null; declaredOn: string } | null; submissionId: string | null; hmrcReference: string | null; acceptedOn: string | null;
  rejectionReasons: string[]; events: { id: string; toStatus: string; at: string; note: string | null }[]; notice: string;
}

export const TABS: [string, string][] = [
  ['computation', 'Computation and return'], ['adjustments', 'Adjustments'], ['allowances', 'Capital allowances'], ['losses', 'Losses'], ['submissions', 'Submissions'], ['rules', 'Rules'],
];
export const BASIS_NAMES: Record<string, string> = { SMALL_PROFITS_RATE: 'Small profits rate', MAIN_RATE: 'Main rate', MARGINAL_RELIEF: 'Main rate less marginal relief' };
export const CATEGORY_NAMES: Record<string, string> = {
  DISALLOWABLE: 'Disallowable expense', DEPRECIATION: 'Depreciation', ENTERTAINING: 'Entertaining', PROVISION: 'Provision', LEGAL_PROFESSIONAL: 'Legal and professional',
  NON_TAXABLE_INCOME: 'Income not taxable', OTHER: 'Other',
};
/** The canonical CT600 fields (DEC-101, DEC-102), as the form calls them. */
export const CT600_LABELS: [string, string][] = [
  ['turnover', 'Total turnover from trade'], ['tradingProfits', 'Trading profits'], ['tradingLossesBroughtForwardUsed', 'Trading losses brought forward set against trading profits'],
  ['netTradingProfits', 'Net trading profits'], ['nonTradingLoanRelationships', 'Profits from non-trading loan relationships'], ['propertyIncome', 'Property business income'],
  ['chargeableGains', 'Chargeable gains'], ['lossCarriedBackFromLaterPeriod', 'Trading losses carried back from a later period'], ['taxableTotalProfits', 'Profits chargeable to Corporation Tax'],
  ['associatedCompanies', 'Number of associated companies'],
  ['fy1.financialYear', 'First financial year'], ['fy1.profit', 'Profit in the first financial year'], ['fy1.rate', 'Rate of tax, first financial year'], ['fy1.taxAtRate', 'Tax, first financial year'],
  ['fy2.financialYear', 'Second financial year'], ['fy2.profit', 'Profit in the second financial year'], ['fy2.rate', 'Rate of tax, second financial year'], ['fy2.taxAtRate', 'Tax, second financial year'],
  ['corporationTaxAtRates', 'Corporation Tax'], ['marginalReliefTotal', 'Marginal relief'], ['corporationTaxChargeable', 'Corporation Tax chargeable'], ['taxPayable', 'Self-assessment of tax payable'],
  ['losses.tradingLossOfPeriod', 'Trading loss of the period'], ['losses.carriedBack', 'Losses carried back'], ['losses.carriedForward', 'Losses carried forward'],
];

/** A button's action, with the API's refusal in its own words. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(fn: () => Promise<unknown>) {
    setBusy(true); setError('');
    try { await fn(); } catch (e) { setError(e instanceof ApiError ? e.message : errorText(e)); } finally { setBusy(false); }
  }
  return { busy, error, run };
}

/** The company's documents, to choose evidence from (the API checks the person may read the one chosen). */
export function useDocuments(enabled: boolean) {
  const w = useWorkspace();
  return useApi<{ items: { id: string; name: string }[] }>(enabled ? `/organisations/${w.orgId}/documents${qs({ companyId: w.company.id, limit: '100' })}` : null).data?.items ?? [];
}
export function DocumentSelect({ id, label, value, onChange, docs }: { id: string; label: string; value: string; onChange: (v: string) => void; docs: { id: string; name: string }[] }) {
  return (
    <div><label htmlFor={id}>{label}</label>
      <select id={id} required value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Choose a document</option>
        {docs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
      </select></div>
  );
}
/** A verification state, as a pill. */
export const Verified = ({ status }: { status: string }) => <span className={`badge ${status === 'VERIFIED' ? 'status-DONE' : 'MEDIUM'}`}>{status === 'VERIFIED' ? 'Verified' : 'Not verified'}</span>;
/** Negative amounts shown in brackets, as an accountant writes them; the figure is the API's. */
export const bracket = (v: string) => (v.startsWith('-') ? `(${v.slice(1)})` : v);
