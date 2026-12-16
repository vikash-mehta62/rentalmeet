'use client';

import { useParams } from 'next/navigation';
import PublicMediaProfilePage from '@/components/media/PublicMediaProfilePage';

export default function ServiceMediaProfilePageWrapper() {
  const { slug } = useParams();
  return <PublicMediaProfilePage entityType="service" identifier={slug} />;
}
