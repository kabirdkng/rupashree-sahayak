'use client';

import { useParams } from 'next/navigation';
import { CaseScreen } from '@/components/case-screen';
import { Gate } from '@/components/gate';

export default function ApplicationPage() {
  const params = useParams<{ id: string }>();
  return <Gate>{(session) => <CaseScreen session={session} id={params.id} />}</Gate>;
}
