'use client';

import { Gate } from '@/components/gate';
import { MetricsView } from '@/components/metrics-view';

export default function MetricsPage() {
  return <Gate>{(session) => <MetricsView session={session} />}</Gate>;
}
