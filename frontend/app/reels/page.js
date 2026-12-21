import { Suspense } from 'react';
import CommonReelsClient from '@/components/media/CommonReelsClient';

export const metadata = {
  title: 'Venue & Event Reels | RentalMeet',
  description:
    'Watch short video reels of verified meeting halls, banquet venues, farm houses, catering, and event services across India on RentalMeet.'
};

export default function CommonReelsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-950 flex items-center justify-center text-white">
          <div className="w-10 h-10 border-4 border-amber-400 border-t-transparent rounded-full animate-spin" />
        </div>
      }
    >
      <CommonReelsClient />
    </Suspense>
  );
}
