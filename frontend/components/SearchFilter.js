'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
  Search, Users, Calendar, ChevronDown, MapPin, Loader2,
  Building2, Briefcase, Presentation, Landmark, PartyPopper,
  TreePine, BedDouble, Utensils, Laptop, Home, BookOpen,
  Flower2, Sparkles, X, LocateFixed
} from 'lucide-react';
import DatePicker from 'react-datepicker';
import CityAutocomplete from './CityAutocomplete';
import toast from 'react-hot-toast';
import 'react-datepicker/dist/react-datepicker.css';
import { DEFAULT_CATEGORY_ITEMS, formatVenueCategoryItems } from '@/lib/venueCategories';


const DEFAULT_POPULAR_CITIES = [
  { city: 'Bangalore', venueCount: 0, localities: [] },
  { city: 'Chennai', venueCount: 0, localities: [] },
  { city: 'Delhi', venueCount: 0, localities: [] },
  { city: 'Gurgaon', venueCount: 0, localities: [] },
  { city: 'Hyderabad', venueCount: 0, localities: [] },
  { city: 'Kolkata', venueCount: 0, localities: [] },
  { city: 'Mumbai', venueCount: 0, localities: [] },
  { city: 'Noida', venueCount: 0, localities: [] },
  { city: 'Pune', venueCount: 0, localities: [] },
];

export default function SearchFilter() {
  const router = useRouter();
  const [venueTypes, setVenueTypes] = useState([]);
  
  // Filter states
  const [searchQuery, setSearchQuery] = useState('');
  const [cityInput, setCityInput] = useState('');
  const [personsInput, setPersonsInput] = useState('');
  const [selectedDate, setSelectedDate] = useState(null);
  const [selectedVenueType, setSelectedVenueType] = useState('');
  const [selectedFoodType, setSelectedFoodType] = useState('');
  const [detectingLocation, setDetectingLocation] = useState(false);
  const [detectedCoords, setDetectedCoords] = useState(null);
  const [popularCities, setPopularCities] = useState(DEFAULT_POPULAR_CITIES);
  const [oyoDefaults, setOyoDefaults] = useState(DEFAULT_POPULAR_CITIES);
  const [cityMode, setCityMode] = useState('default');
  const [showOyoFallback, setShowOyoFallback] = useState(false);
  const [openCityMenu, setOpenCityMenu] = useState(null);

  const notifyHomeLocation = (payload) => {
    try {
      if (typeof window !== 'undefined') {
        sessionStorage.setItem('rm_user_location', JSON.stringify(payload));
        window.dispatchEvent(new CustomEvent('rm-location-change', { detail: payload }));
      }
    } catch {}
  };

  const fetchPopularCities = async (loc = null) => {
    try {
      const params = new URLSearchParams({ limit: '9' });
      if (loc?.lat && loc?.lng) {
        params.set('lat', String(loc.lat));
        params.set('lng', String(loc.lng));
      }
      if (loc?.city) params.set('city', String(loc.city));

      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/venues/popular-cities?${params.toString()}`);
      const data = await res.json();
      if (data.success && Array.isArray(data.cities) && data.cities.length > 0) {
        setPopularCities(data.cities);
        setCityMode(data.mode || 'default');
        if (Array.isArray(data.oyoDefaults) && data.oyoDefaults.length > 0) {
          setOyoDefaults(data.oyoDefaults);
        }
      }
    } catch {}
  };

  useEffect(() => {
    fetchVenueTypes();
    let initialLoc = null;
    try {
      const saved = sessionStorage.getItem('rm_user_location');
      if (saved) initialLoc = JSON.parse(saved);
    } catch {}

    fetchPopularCities(initialLoc);

    if (!initialLoc?.lat && typeof navigator !== 'undefined' && navigator.permissions?.query) {
      navigator.permissions.query({ name: 'geolocation' }).then((perm) => {
        if (perm.state === 'granted') {
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              const gpsLoc = { lat: pos.coords.latitude, lng: pos.coords.longitude, city: initialLoc?.city || '' };
              setDetectedCoords({ lat: gpsLoc.lat, lng: gpsLoc.lng });
              fetchPopularCities(gpsLoc);
            },
            () => {},
            { maximumAge: 300000, timeout: 4000 }
          );
        }
      }).catch(() => {});
    }

    const onLocChange = (e) => {
      const detail = e?.detail || null;
      fetchPopularCities(detail);
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('rm-location-change', onLocChange);
      return () => window.removeEventListener('rm-location-change', onLocChange);
    }
  }, []);

  const fetchVenueTypes = async () => {
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/venue-types`, { cache: 'no-store' });
      const data = await response.json();
      if (data.success) {
        setVenueTypes(data.venueTypes);
      }
    } catch (error) {
      console.error('Error fetching venue types:', error);
    }
  };

  // Get city name from coordinates using Google Maps (if configured) with free OSM Nominatim fallback
  const getCityFromCoordinates = async (latitude, longitude) => {
    try {
      if (process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY) {
        const response = await fetch(
          `https://maps.googleapis.com/maps/api/geocode/json?latlng=${latitude},${longitude}&key=${process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY}`
        );
        const data = await response.json();
        if (data.status === 'OK' && data.results.length > 0) {
          for (const result of data.results) {
            for (const component of result.address_components) {
              if (component.types.includes('locality')) {
                return component.long_name;
              }
            }
          }
          return data.results[0].formatted_address.split(',')[0];
        }
      }
      const nomRes = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=10`
      );
      const nomData = await nomRes.json();
      const addr = nomData?.address || {};
      return addr.city || addr.town || addr.state_district || addr.county || null;
    } catch (error) {
      console.error('Error in reverse geocoding:', error);
      return null;
    }
  };

  // Get location from IP address (fallback)
  const getLocationFromIP = async () => {
    try {
      // Using ipapi.co for IP-based location (free, no API key needed)
      const response = await fetch('https://ipapi.co/json/');
      const data = await response.json();
      
      if (data.city) {
        return data.city;
      }
      return null;
    } catch (error) {
      console.error('Error getting location from IP:', error);
      return null;
    }
  };

  // Detect current location
  const detectCurrentLocation = async () => {
    setDetectingLocation(true);
    
    try {
      // Check if Geolocation API is available
      if ('geolocation' in navigator) {
        // Try GPS first
        navigator.geolocation.getCurrentPosition(
          async (position) => {
            const { latitude, longitude } = position.coords;
            setDetectedCoords({ lat: latitude, lng: longitude });
            const city = await getCityFromCoordinates(latitude, longitude);
            
            if (city) {
              setCityInput(city);
              notifyHomeLocation({ city, lat: latitude, lng: longitude });
              toast.success(`Location detected: ${city}`);
            } else {
              // Fallback to IP-based location
              const ipCity = await getLocationFromIP();
              if (ipCity) {
                setCityInput(ipCity);
          notifyHomeLocation({ city: ipCity, lat: null, lng: null });
              notifyHomeLocation({ city: ipCity, lat: null, lng: null });
                notifyHomeLocation({ city: ipCity, lat: null, lng: null });
                toast.success(`Location detected: ${ipCity}`);
              } else {
                toast.error('Could not detect location');
              }
            }
            setDetectingLocation(false);
          },
          async (error) => {
            console.error('GPS error:', error);
            
            // GPS failed, try IP-based location
            const ipCity = await getLocationFromIP();
            if (ipCity) {
              setCityInput(ipCity);
          notifyHomeLocation({ city: ipCity, lat: null, lng: null });
              notifyHomeLocation({ city: ipCity, lat: null, lng: null });
              toast.success(`Location detected: ${ipCity}`);
            } else {
              toast.error('Could not detect location. Please enter manually.');
            }
            setDetectingLocation(false);
          },
          {
            enableHighAccuracy: true,
            timeout: 10000,
            maximumAge: 0
          }
        );
      } else {
        // Geolocation not available, use IP-based location
        const ipCity = await getLocationFromIP();
        if (ipCity) {
          setCityInput(ipCity);
          notifyHomeLocation({ city: ipCity, lat: null, lng: null });
          toast.success(`Location detected: ${ipCity}`);
        } else {
          toast.error('Location detection not available');
        }
        setDetectingLocation(false);
      }
    } catch (error) {
      console.error('Error detecting location:', error);
      toast.error('Failed to detect location');
      setDetectingLocation(false);
    }
  };

  const handleSearch = () => {
    const params = new URLSearchParams();
    if (searchQuery.trim()) params.append('search', searchQuery.trim());
    if (cityInput.trim()) {
      const cleanCity = cityInput.trim().split(',')[0].trim();
      params.append('location', cleanCity);
      params.append('city', cleanCity);
    }
    if (detectedCoords?.lat && detectedCoords?.lng) {
      params.append('lat', String(detectedCoords.lat));
      params.append('lng', String(detectedCoords.lng));
      params.append('sort', 'nearest');
    }
    if (selectedVenueType) params.append('type', selectedVenueType);
    if (selectedFoodType) params.append('foodType', selectedFoodType);
    if (personsInput) params.append('capacity', personsInput);
    if (selectedDate) params.append('date', selectedDate.toISOString().split('T')[0]);

    router.push(`/venues?${params.toString()}`);
  };

  const handleCityClick = (city, area = '') => {
    setCityInput(city);
    setOpenCityMenu(null);
    notifyHomeLocation({ city, lat: null, lng: null });
    const params = new URLSearchParams();
    params.append('city', city);
    params.append('location', area || city);
    if (searchQuery.trim()) params.append('search', searchQuery.trim());
    if (detectedCoords?.lat && detectedCoords?.lng && !area) {
      params.append('lat', String(detectedCoords.lat));
      params.append('lng', String(detectedCoords.lng));
      params.append('sort', 'nearest');
    }
    if (selectedVenueType) params.append('type', selectedVenueType);
    if (selectedFoodType) params.append('foodType', selectedFoodType);
    if (personsInput) params.append('capacity', personsInput);
    if (selectedDate) params.append('date', selectedDate.toISOString().split('T')[0]);
    router.push(`/venues?${params.toString()}`);
  };

  const categoryItems = venueTypes && venueTypes.length > 0
    ? formatVenueCategoryItems(venueTypes)
    : [];

  return (
    <div className="w-full bg-white dark:bg-slate-900 rounded-2xl md:rounded-3xl shadow-xl p-4 sm:p-5 md:p-6 border border-slate-100 dark:border-slate-800 transition-all">
      
      {/* ── 1. TOP 13 CATEGORY BUTTONS ─────────────────────────────────── */}
      <div className="mb-4 sm:mb-5 overflow-x-auto pb-1 scrollbar-none">
        <div
          className="grid gap-2"
          style={{
            gridTemplateColumns: `repeat(${categoryItems.length + 1}, minmax(74px, 1fr))`,
            minWidth: `${(categoryItems.length + 1) * 80}px`
          }}
        >
          {/* All Venues Button */}
          <button
            type="button"
            onClick={() => setSelectedVenueType('')}
            className={`flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-xl border-2 transition-all cursor-pointer ${
              selectedVenueType === ''
                ? 'border-[#F59F0A] bg-[#F59F0A] text-white shadow-md scale-102 ring-2 ring-[#F59F0A]/20'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:border-[#F59F0A]/60'
            }`}
          >
            <Building2 className="h-5 w-5" />
            <span className="text-[11px] font-bold leading-tight text-center">
              All Venues
            </span>
          </button>

          {categoryItems.map((cat) => {
            const IconComponent = cat.icon || Building2;
            const isSelected = selectedVenueType === cat.id;

            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedVenueType(isSelected ? '' : cat.id)}
                className={`flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-xl border-2 transition-all cursor-pointer ${
                  isSelected ? 'scale-102 shadow-md' : 'hover:brightness-95'
                }`}
                style={{
                  backgroundColor: isSelected ? cat.iconColor : cat.bg,
                  borderColor: isSelected ? cat.iconColor : cat.border,
                  color: isSelected ? '#ffffff' : cat.iconColor
                }}
              >
                <IconComponent className="h-5 w-5" />
                <span className="text-[11px] font-bold leading-tight text-center">
                  {cat.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ── 2. UNIFIED SEARCH INPUT BAR ─────────────────────────────────── */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/40 p-2 sm:p-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-12 gap-2 items-center">
          
          {/* 1. Venue Name Search */}
          <div className="lg:col-span-2 flex items-center h-10 px-3 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <Search className="mr-2 h-4 w-4 flex-shrink-0 text-[#F59F0A]" />
            <input
              type="text"
              placeholder="Search venue name..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
              className="w-full bg-transparent text-xs text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none"
            />
            {searchQuery && (
              <button onClick={() => setSearchQuery('')} className="text-slate-400 hover:text-slate-600">
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* 2. Location (City / Area) */}
          <div className="lg:col-span-2 flex items-center h-10 px-3 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 relative">
            <MapPin className="mr-1.5 h-4 w-4 flex-shrink-0 text-[#F59F0A]" />
            <input
              type="text"
              placeholder="Location (Bhopal, Indore...)"
              value={cityInput}
              onChange={(e) => {
                const val = e.target.value;
                setCityInput(val);
                notifyHomeLocation({ city: val.trim().split(',')[0].trim(), lat: detectedCoords?.lat || null, lng: detectedCoords?.lng || null });
              }}
              onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
              className="w-full min-w-0 bg-transparent text-xs text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none"
            />
            <button
              type="button"
              onClick={detectCurrentLocation}
              disabled={detectingLocation}
              title="Detect Current Location"
              className="ml-1 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/50 text-[#D97706] dark:text-amber-300 text-[10px] font-bold flex-shrink-0 transition-colors disabled:opacity-50 cursor-pointer"
            >
              {detectingLocation ? <Loader2 className="h-3 w-3 animate-spin" /> : <LocateFixed className="h-3 w-3" />}
              <span>Nearby</span>
            </button>
          </div>

          {/* 3. Venue Type Select */}
          <div className="lg:col-span-2 flex items-center h-10 px-3 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <Building2 className="mr-2 h-4 w-4 flex-shrink-0 text-[#F59F0A]" />
            <select
              value={selectedVenueType}
              onChange={(e) => setSelectedVenueType(e.target.value)}
              className="w-full bg-transparent text-xs text-slate-800 dark:text-slate-100 focus:outline-none cursor-pointer"
            >
              <option value="" className="dark:bg-slate-900">All Venue Types</option>
              {categoryItems.map((cat) => (
                <option key={cat.id} value={cat.id} className="dark:bg-slate-900">
                  {cat.label}
                </option>
              ))}
            </select>
          </div>

          {/* 4. Food Type Select */}
          <div className="lg:col-span-2 flex items-center h-10 px-3 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <Utensils className="mr-2 h-4 w-4 flex-shrink-0 text-[#F59F0A]" />
            <select
              value={selectedFoodType}
              onChange={(e) => setSelectedFoodType(e.target.value)}
              className="w-full bg-transparent text-xs text-slate-800 dark:text-slate-100 focus:outline-none cursor-pointer"
            >
              <option value="" className="dark:bg-slate-900">All Food Types</option>
              <option value="Veg" className="dark:bg-slate-900">Veg</option>
              <option value="Non-Veg" className="dark:bg-slate-900">Non-Veg</option>
              <option value="Both" className="dark:bg-slate-900">Both</option>
            </select>
          </div>

          {/* 5. Persons Input */}
          <div className="lg:col-span-1 flex items-center h-10 px-3 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <Users className="mr-1.5 h-4 w-4 flex-shrink-0 text-[#F59F0A]" />
            <input
              type="number"
              min="1"
              placeholder="Persons"
              value={personsInput}
              onChange={(e) => setPersonsInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
              className="w-full bg-transparent text-xs text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none"
            />
          </div>

          {/* 6. Date Picker */}
          <div className="lg:col-span-2 flex items-center h-10 px-3 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <Calendar className="mr-2 h-4 w-4 flex-shrink-0 text-[#F59F0A] pointer-events-none" />
            <DatePicker
              selected={selectedDate}
              onChange={(d) => setSelectedDate(d)}
              minDate={new Date()}
              placeholderText="Select Date"
              dateFormat="dd/MM/yyyy"
              className="w-full bg-transparent text-xs text-slate-800 dark:text-slate-100 focus:outline-none cursor-pointer"
            />
          </div>

          {/* 7. Search Button */}
          <div className="lg:col-span-1 flex items-center">
            <button
              type="button"
              onClick={handleSearch}
              className="w-full h-10 bg-[#F59F0A] hover:bg-[#D97706] text-white font-bold rounded-lg transition-all duration-300 text-xs shadow-md flex items-center justify-center cursor-pointer"
            >
              Search
            </button>
          </div>

        </div>
      </div>

      {/* ── 3. DYNAMIC POPULAR CITIES (OYO STYLE + LOCALITIES + LOCATION-AWARE) ── */}
      <div className="mt-4 flex flex-col items-center justify-center gap-2">
        <div className="flex flex-wrap items-center justify-center gap-2">
          <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 flex items-center gap-1">
            {cityMode === 'nearby' && !showOyoFallback ? (
              <>
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                POPULAR CITIES NEAR YOU
              </>
            ) : cityMode === 'state' && !showOyoFallback ? (
              'TOP CITIES IN YOUR REGION'
            ) : (
              'POPULAR CITIES'
            )}
          </span>
          {cityMode !== 'default' && (
            <button
              type="button"
              onClick={() => {
                setShowOyoFallback((prev) => !prev);
                setOpenCityMenu(null);
              }}
              className="text-[10px] sm:text-[11px] font-semibold text-primary-600 hover:underline cursor-pointer"
            >
              {showOyoFallback ? '← Show Near Me' : 'Show Top Metro Cities'}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
          {(showOyoFallback ? oyoDefaults : popularCities).map((item) => {
            const cityName = typeof item === 'string' ? item : item.city;
            const localities = Array.isArray(item?.localities) ? item.localities : [];
            const isOpen = openCityMenu === cityName;
            const isCurrent = Boolean(item?.isCurrent) && !showOyoFallback;

            return (
              <div
                key={cityName}
                className="relative"
                onMouseEnter={() => localities.length > 0 && setOpenCityMenu(cityName)}
                onMouseLeave={() => isOpen && setOpenCityMenu(null)}
              >
                <div
                  className={`inline-flex items-center rounded-full border transition-all shadow-2xs ${
                    isCurrent
                      ? 'border-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:border-[#F59F0A]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleCityClick(cityName)}
                    className="inline-flex items-center gap-1.5 pl-3 pr-2 py-1 text-xs font-medium hover:text-[#F59F0A] transition-colors cursor-pointer"
                  >
                    <MapPin className={`h-3 w-3 ${isCurrent ? 'text-emerald-600' : 'text-slate-400'}`} />
                    <span>{cityName}</span>
                  </button>
                  {localities.length > 0 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenCityMenu(isOpen ? null : cityName);
                      }}
                      className="pr-2.5 pl-1 py-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                      aria-label={`View localities in ${cityName}`}
                    >
                      <ChevronDown className={`h-3 w-3 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                    </button>
                  )}
                </div>

                {/* OYO-Style Locality Popover Dropdown */}
                {isOpen && localities.length > 0 && (
                  <div className="absolute left-0 sm:left-1/2 sm:-translate-x-1/2 top-full pt-1 z-50 w-56">
                    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden py-1 text-left">
                      <button
                        type="button"
                        onClick={() => handleCityClick(cityName)}
                        className="w-full px-3.5 py-2 text-xs font-bold text-slate-900 dark:text-white hover:bg-amber-50 dark:hover:bg-slate-800 flex items-center justify-between border-b border-slate-100 dark:border-slate-800 cursor-pointer"
                      >
                        <span>All of {cityName}</span>
                        {item.venueCount > 0 && (
                          <span className="text-[10px] font-semibold text-slate-400">{item.venueCount} venues</span>
                        )}
                      </button>
                      <div className="max-h-52 overflow-y-auto">
                        {localities.map((area) => (
                          <button
                            key={area}
                            type="button"
                            onClick={() => handleCityClick(cityName, area)}
                            className="w-full px-3.5 py-2 text-xs text-slate-600 dark:text-slate-300 hover:bg-amber-50 dark:hover:bg-slate-800 hover:text-primary-600 text-left truncate cursor-pointer transition-colors"
                          >
                            {area}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <style jsx global>{`
        .react-datepicker {
          font-family: inherit;
          border: 1px solid #e5e7eb;
          border-radius: 12px;
          box-shadow: 0 10px 25px rgba(0, 0, 0, 0.1);
        }
        
        .react-datepicker__header {
          background-color: #F59F0A;
          border-bottom: none;
          border-radius: 12px 12px 0 0;
          padding: 16px 0;
        }
        
        .react-datepicker__current-month {
          color: white;
          font-weight: 600;
          font-size: 16px;
        }
        
        .react-datepicker__day-name {
          color: white;
          font-weight: 500;
          width: 40px;
          line-height: 40px;
        }
        
        .react-datepicker__day {
          width: 40px;
          line-height: 40px;
          margin: 4px;
          border-radius: 8px;
          color: #374151;
          font-weight: 500;
        }
        
        .react-datepicker__day:hover {
          background-color: #FEF3C7;
          color: #92400E;
        }
        
        .react-datepicker__day--selected {
          background-color: #F59F0A;
          color: white;
          font-weight: 600;
        }
        
        .react-datepicker__day--keyboard-selected {
          background-color: #FCD34D;
          color: #92400E;
        }
        
        .react-datepicker__day--today {
          font-weight: 700;
          color: #F59F0A;
        }
        
        .react-datepicker__day--disabled {
          color: #d1d5db;
          cursor: not-allowed;
        }
        
        .react-datepicker__day--disabled:hover {
          background-color: transparent;
        }
        
        .react-datepicker__navigation {
          top: 18px;
        }
        
        .react-datepicker__navigation-icon::before {
          border-color: white;
          border-width: 2px 2px 0 0;
        }
        
        .react-datepicker__month {
          margin: 16px;
        }
        
        .react-datepicker__triangle {
          display: none;
        }
      `}</style>
    </div>
  );
}
