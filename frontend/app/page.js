import HomeClient from '@/components/HomeClient';

export const metadata = {
  alternates: {
    canonical: 'https://rentalmeet.com',
  },
};

const organizationSchema = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  '@id': 'https://rentalmeet.com/#organization',
  name: 'RentalMeet',
  alternateName: ['RentalMeet.com', 'Rental Meet'],
  url: 'https://rentalmeet.com',
  logo: 'https://rentalmeet.com/logo.png',
  email: 'booking@rentalmeet.com',
  description:
    'Find and book conference halls, meeting rooms, training rooms, hotels, and event venues across India with RentalMeet.',
};

const websiteSchema = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  '@id': 'https://rentalmeet.com/#website',
  name: 'RentalMeet',
  alternateName: ['RentalMeet.com', 'Rental Meet'],
  url: 'https://rentalmeet.com/',
  description:
    'Venue booking platform across India for conference halls, meeting rooms, banquet halls, wedding venues, and event spaces.',
  publisher: {
    '@id': 'https://rentalmeet.com/#organization',
  },
  inLanguage: 'en-IN',
};

export default function Home() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteSchema) }}
      />
      <HomeClient />
    </>
  );
}
