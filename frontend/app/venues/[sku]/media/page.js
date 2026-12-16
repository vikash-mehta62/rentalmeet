'use client';

import { useParams } from 'next/navigation';
import PublicMediaProfilePage from '@/components/media/PublicMediaProfilePage';

export default function VenueMediaProfilePageWrapper() {
  const { sku } = useParams();
  return <PublicMediaProfilePage entityType="venue" identifier={sku} />;
}
