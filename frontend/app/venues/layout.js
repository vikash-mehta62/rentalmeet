export const metadata = {
  title: 'Venues | RentalMeet - Venue Booking App',
  description: 'Discover and book verified conference halls, meeting rooms, training venues, hotels, boardrooms, and event spaces across India. Compare venues and book instantly with RentalMeet.',
  keywords: 'Event Venue Booking, Conference Hall Booking, Meeting Room Rental, Corporate Event Venues, Training Room Booking, Boardroom Rental, Hotel Meeting Rooms, Venue Booking Platform',
  openGraph: {
    title: 'Venues | RentalMeet - Venue Booking App',
    description: 'Discover and book verified conference halls, meeting rooms, training venues, hotels, boardrooms, and event spaces across India. Compare venues and book instantly with RentalMeet.',
    url: 'https://rentalmeet.com/venues',
    siteName: 'RentalMeet',
    images: [{ url: 'https://rentalmeet.com/android-chrome-512x512.png', width: 512, height: 512, alt: 'RentalMeet Venues' }],
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Venues | RentalMeet - Venue Booking App',
    description: 'Discover and book verified conference halls, meeting rooms, training venues, hotels, boardrooms, and event spaces across India.',
    images: ['https://rentalmeet.com/android-chrome-512x512.png'],
  },
};

export default function VenuesLayout({ children }) {
  return children;
}
