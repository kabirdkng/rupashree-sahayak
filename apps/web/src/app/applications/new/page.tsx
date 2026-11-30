'use client';

import { Gate } from '@/components/gate';
import { NewApplication } from '@/components/new-application';

export default function NewApplicationPage() {
  return <Gate>{(session) => <NewApplication session={session} />}</Gate>;
}
