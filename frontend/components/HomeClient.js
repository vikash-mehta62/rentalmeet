'use client';

import Navbar from '@/components/Navbar';
import HeroSection from '@/components/HeroSection';
import SearchFilter from '@/components/SearchFilter';
import FeaturedVenues from '@/components/FeaturedVenues';
import PremiumServicesSection from '@/components/PremiumServicesSection';
import FacilitiesSection from '@/components/FacilitiesSection';
import WhyChooseRentalMeet from '@/components/WhyChooseRentalMeet';
import TestimonialsSection from '@/components/TestimonialsSection';
import CTASection from '@/components/CTASection';
import LatestBlogsSection from '@/components/LatestBlogsSection';
import Footer from '@/components/Footer';
import HomePopupModal from '@/components/HomePopupModal';

export default function HomeClient() {
  return (
    <div className="min-h-screen bg-[#FDFDFD] dark:bg-slate-950">
      {/* Home Announcement / Promotional Popup Modal */}
      <HomePopupModal />

      {/* Navbar yahan transparent handle hoga */}
      <Navbar />

      <main>
        {/* Hero Section: No padding-top so image goes behind navbar */}
        <section className="relative">
          <HeroSection />
        </section>

        {/* Search Filter - floating over bottom of Hero Section so full bar fits above the fold at 100% zoom */}
        <section className="relative z-30 -mt-16 sm:-mt-20 md:-mt-28 px-4 sm:px-6">
          <div className="max-w-7xl mx-auto">
            <SearchFilter />
          </div>
        </section>

        {/* Featured Venues Section */}
        <FeaturedVenues />

        {/* Premium Services Section */}
        <PremiumServicesSection />

        {/* Facilities Section */}
        <FacilitiesSection />

        {/* Why Choose RentalMeet Section */}
        <WhyChooseRentalMeet />

        {/* Testimonials Section */}
        <TestimonialsSection />

        {/* Latest Blog Posts */}
        <LatestBlogsSection />

        {/* CTA Section */}
        <CTASection />
      </main>

      {/* Footer */}
      <Footer />
    </div>
  );
}
