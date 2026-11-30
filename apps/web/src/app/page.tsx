'use client';

import { Overview } from '@/components/overview';
import { Gate } from '@/components/gate';

export default function HomePage() {
  return <Gate>{(session) => <Overview session={session} />}</Gate>;
}
