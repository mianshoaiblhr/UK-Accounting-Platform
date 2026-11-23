'use client';
import { Suspense } from 'react';
import { CorporationTaxScreen } from '@/components/ct/CorporationTax';
import { WorkspaceShell } from '@/lib/workspace';

/** V4-M6 (DEC-104): behind `corporation.tax`; the API enforces every route. */
export default function Page() { return <WorkspaceShell need="ledger:read" feature="corporation.tax"><Suspense fallback={<p>Loading…</p>}><CorporationTaxScreen /></Suspense></WorkspaceShell>; }
