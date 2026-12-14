'use client';

import { useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import ServiceForm from '@/components/vendor/ServiceForm';

export default function EditService() {
  const { id } = useParams();
  const router = useRouter();

  useEffect(() => {
    if (id === 'add') {
      router.replace('/vendor/services/new');
    }
  }, [id, router]);

  if (id === 'add') return null;

  return <ServiceForm serviceId={id} />;
}
