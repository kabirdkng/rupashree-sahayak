'use client';

import { useParams } from 'next/navigation';
import { Gate } from '@/components/gate';
import { History } from '@/components/history';

export default function HistoryPage() {
  const params = useParams<{ id: string }>();
  return <Gate>{(session) => <History session={session} id={params.id} />}</Gate>;
}
