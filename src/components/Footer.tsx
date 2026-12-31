import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import AOS from 'aos';
import { ChevronDown, Check } from 'lucide-react';
import {
  FAQ_ITEMS,
  FOOTER_PRODUCT_TYPES,
  MOST_SEARCHES,
  SHOP_BY_OCCASIONS,
} from '../data/catalog';

interface FooterProps {
  onFilterColor: (color: string) => void;
  onSearchTag: (tag: string) => void;
  onOpenInfo: (key: string) => void;
  onOpenAdmin?: () => void;
}

export function Footer({ onFilterColor, onSearchTag, onOpenInfo, onOpenAdmin }: FooterProps) {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [email, setEmail] = useState('');
  const [subscribed, setSubscribed] = useState(false);
  const faqAnswerRefs = useRef<Record<number, HTMLDivElement | null>>({});

  useEffect(() => {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (openFaq === null) return;
    const el = faqAnswerRefs.current[openFaq];
    if (!el) return;

    if (!prefersReduced) {
      gsap.fromTo(
        el,
        { opacity: 0, height: 0, y: -4 },
        {
          opacity: 1,
          height: 'auto',
          y: 0,
          duration: 0.34,
          ease: 'power2.out',
          clearProps: 'height,opacity,transform',
        },
      );
    }

    const t = window.setTimeout(() => AOS.refresh(), 360);
    return () => window.clearTimeout(t);
  }, [openFaq]);

  const handleSubscribe = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSubscribed(true);
    setEmail('');
  };

  return (
    <div className="bg-white mt-14 sm:mt-20">
      {/* Editorial Story Section (Exact verbatim copy from PDF Page 21) */}
      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-12 border-t border-[#EFEAE4]">
        <div
          data-aos="fade-up"
          data-aos-duration="750"
          className="space-y-5 text-[14.5px] sm:text-[15px] leading-[1.75] text-[#2F2F2F] max-w-[1120px]"
        >
          <p>
            When the matter is about styling and selecting jewellery for your near and dear ones on some special occasion or for going to office, college or just casual wandering SM Aura Collection&apos;s is the ultimate destination where jewellery speaks making you more confident, modern and elegant. With the rapid-changing fashion sense SM Aura Collection&apos;s predominates the industry with its Silver and{' '}
            <button
              type="button"
              onClick={() => onFilterColor('Rose gold')}
              className="underline decoration-[#222] underline-offset-4 hover:text-[#9C1B57] hover:decoration-[#9C1B57] cursor-pointer"
            >
              Rose Gold
            </button>{' '}
            &amp; Gold plated, Anti Tarnish jewellery adorned with shimmering AD stones which add glam to your day to day look. It becomes more special when the matter is about gifting to your special ones like your girlfriend, wife, sister or beloved as gifts speak when words fall short; becoming a quiet messenger of love, respect, and admiration.
          </p>

          <p>
            <button
              type="button"
              onClick={() => onFilterColor('Rose gold')}
              className="underline decoration-[#222] underline-offset-4 hover:text-[#9C1B57] hover:decoration-[#9C1B57] cursor-pointer"
            >
              Rose gold
            </button>{' '}
            carries warmth and romanticism. It mirrors the glow of affection you feel for someone very special.{' '}
            <button
              type="button"
              onClick={() => onFilterColor('Silver')}
              className="underline decoration-[#222] underline-offset-4 hover:text-[#9C1B57] hover:decoration-[#9C1B57] cursor-pointer"
            >
              Silver-plated jewellery
            </button>
            , elegant and versatile, reflects purity and strength, making it a perfect expression of appreciation and care for your beloved ones.
          </p>

          <p>
            AD stones add a subtle sparkle—not loud, but unforgettable, be it on Valentine&apos;s Day, Women&apos;s Day, a birthday, or an anniversary.
          </p>

          <p>
            Unlike flowers that fade or chocolates that disappear, jewellery stays and here comes SM Aura Collection&apos;s with its versatility, hypoallergenic, premium quality, trendy, long lasting, simple yet elegant in design. A delicately crafted ring, necklace, bracelet, or pair of earrings become more than an accessory; it becomes a memory, a reminder of love and appreciation. Moreover, the gifts come in attractive boxes with the gift card where you can attach personal tone to your dear ones.
          </p>
        </div>

        {/* Frequently Asked Questions (Exact heading from Page 21) */}
        <div data-aos="fade-up" data-aos-delay="80" className="mt-12 sm:mt-16 max-w-4xl">
          <h2 className="font-serif text-[32px] sm:text-[38px] font-medium text-[#222] mb-6">
            Frequently asked questions
          </h2>
          <div className="divide-y divide-[#EFEAE4] border-y border-[#EFEAE4]">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full py-4 flex items-center justify-between gap-4 text-left text-[14.5px] sm:text-[15px] font-medium text-[#222] hover:text-[#9C1B57] transition-colors cursor-pointer"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-[#777] shrink-0 transition-transform duration-300 ${
                        isOpen ? 'rotate-180 text-[#9C1B57]' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div
                      ref={(el) => {
                        faqAnswerRefs.current[idx] = el;
                      }}
                      className="overflow-hidden"
                    >
                      <p className="pb-4 pr-6 text-[13.5px] sm:text-[14px] leading-relaxed text-[#555]">
                        {item.a}
                      </p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Main Footer (Exact structure from Pages 22–23) */}
      <footer className="border-t border-[#EFEAE4] bg-[#FCFBFA]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-14">
          {/* Newsletter Row */}
          <div
            data-aos="fade-up"
            className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center pb-12 border-b border-[#ECE6DF]"
          >
            <div>
              <h3 className="font-serif text-[26px] text-[#333]">Join our email list</h3>
              <p className="text-[13.5px] text-[#666] mt-1">
                Get exclusive deals and early access to new products.
              </p>
            </div>
            <div>
              {subscribed ? (
                <p className="text-sm font-medium text-[#9C1B57] flex items-center gap-2">
                  <Check className="w-4 h-4" /> You’re on the list! Thanks for subscribing to SM Aura Collection’s.
                </p>
              ) : (
                <form onSubmit={handleSubscribe} className="flex flex-col sm:flex-row gap-3 sm:items-end max-w-md md:ml-auto">
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email address"
                    aria-label="Email address"
                    className="flex-1 px-0 py-2 bg-transparent border-b border-[#B8B2AB] text-sm text-[#222] placeholder:text-[#8C8C8C] focus:outline-none focus:border-[#9C1B57]"
                  />
                  <button
                    type="submit"
                    className="px-6 py-2 rounded-full border border-[#D8C5BC] bg-white hover:bg-[#FFF5F8] hover:border-[#E91E73] text-xs font-semibold text-[#333] transition-colors cursor-pointer shrink-0"
                  >
                    Subscribe
                  </button>
                </form>
              )}
            </div>
          </div>

          {/* 3-Column Footer Links */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-10 py-10">
            <div data-aos="fade-up" data-aos-delay="0">
              <h4 className="font-serif text-[22px] text-[#444] mb-4">Quick links</h4>
              <ul className="space-y-2 text-[13.5px] text-[#666]">
                {[
                  'About Us',
                  'Blogs',
                  'Privacy Policy',
                  'Shipping Policy',
                  'Return Policy',
                  'Terms and Conditions',
                ].map((link) => (
                  <li key={link}>
                    <button
                      type="button"
                      onClick={() => onOpenInfo(link)}
                      className="hover:text-[#9C1B57] transition-colors cursor-pointer"
                    >
                      {link}
                    </button>
                  </li>
                ))}
                {onOpenAdmin && (
                  <li>
                    <button
                      type="button"
                      onClick={onOpenAdmin}
                      className="text-[#888] hover:text-[#9C1B57] transition-colors cursor-pointer"
                    >
                      Admin
                    </button>
                  </li>
                )}
              </ul>
            </div>

            <div data-aos="fade-up" data-aos-delay="100">
              <h4 className="font-serif text-[22px] text-[#444] mb-4">Contact Us</h4>
              <div className="space-y-3 text-[13.5px] text-[#666] leading-relaxed">
                <p>SM Aura Collection&apos;s</p>
                <p>
                  191 Subhash Khand, Giri Nagar,
                  <br />
                  Kalkaji, New Delhi
                </p>
                <p>
                  <a
                    href="mailto:satinder0277@gmail.com"
                    className="hover:text-[#9C1B57] transition-colors"
                  >
                    satinder0277@gmail.com
                  </a>
                </p>
                <button
                  type="button"
                  onClick={() => onOpenInfo('Influencer Collab')}
                  className="hover:text-[#9C1B57] transition-colors cursor-pointer"
                >
                  Influencer Collab
                </button>
              </div>
            </div>

            <div data-aos="fade-up" data-aos-delay="200">
              <p className="text-[13.5px] leading-[1.7] text-[#666] max-w-sm">
                smauracollections.com is an online platform that provides exclusive fashion jewelry and accessories from India&apos;s leading designers to worldwide customers.
              </p>
            </div>
          </div>

          {/* Copyright + Social Icons (properly sized!) */}
          <div
            data-aos="zoom-in"
            data-aos-duration="550"
            className="flex flex-col items-center justify-center py-6 border-y border-[#ECE6DF] gap-3"
          >
            <p className="text-xs text-[#777]">© 2026 SM Aura Collection&apos;s</p>
            <div className="flex items-center gap-5">
              <a
                href="#facebook"
                onClick={(e) => {
                  e.preventDefault();
                  onOpenInfo('About Us');
                }}
                aria-label="Facebook"
                className="w-9 h-9 rounded-full bg-[#181818] hover:bg-[#9C1B57] text-white flex items-center justify-center transition-colors"
              >
                <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                  <path d="M13.5 21v-7.5h2.5l.4-3h-2.9V8.6c0-.9.2-1.5 1.5-1.5h1.6V4.4c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.4-4 4.1v2.1H7.5v3h2.7V21h3.3z" />
                </svg>
              </a>
              <a
                href="#instagram"
                onClick={(e) => {
                  e.preventDefault();
                  onOpenInfo('About Us');
                }}
                aria-label="Instagram"
                className="w-9 h-9 rounded-full bg-[#181818] hover:bg-[#9C1B57] text-white flex items-center justify-center transition-colors"
              >
                <svg className="w-4 h-4 fill-none stroke-current" strokeWidth="2" viewBox="0 0 24 24">
                  <rect x="3" y="3" width="18" height="18" rx="5" />
                  <circle cx="12" cy="12" r="4" />
                  <circle cx="17.5" cy="6.5" r="0.8" fill="currentColor" stroke="none" />
                </svg>
              </a>
              <a
                href="#youtube"
                onClick={(e) => {
                  e.preventDefault();
                  onOpenInfo('About Us');
                }}
                aria-label="YouTube"
                className="w-9 h-9 rounded-full bg-[#181818] hover:bg-[#9C1B57] text-white flex items-center justify-center transition-colors"
              >
                <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                  <path d="M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4a2.5 2.5 0 0 0-1.8 1.8C2 8.8 2 12 2 12s0 3.2.4 4.8a2.5 2.5 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8c.4-1.6.4-4.8.4-4.8s0-3.2-.4-4.8zM10 15.2V8.8l5.2 3.2-5.2 3.2z" />
                </svg>
              </a>
            </div>
          </div>

          {/* SEO Tag Lists (Exact text from Page 23, every term clickable!) */}
          <div data-aos="fade-up" className="pt-8 space-y-6 pb-16 sm:pb-8">
            <div>
              <h4 className="font-serif text-[20px] text-[#333] mb-2">Most Searches</h4>
              <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[12.5px] text-[#444]">
                {MOST_SEARCHES.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => onSearchTag(term)}
                    className="hover:text-[#9C1B57] hover:underline transition-colors cursor-pointer"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <h4 className="font-serif text-[20px] text-[#333] mb-2">Shop by Occasions</h4>
              <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[12.5px] text-[#444]">
                {SHOP_BY_OCCASIONS.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => onSearchTag(term)}
                    className="hover:text-[#9C1B57] hover:underline transition-colors cursor-pointer"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <h4 className="font-serif text-[20px] text-[#333] mb-2">Product Types</h4>
              <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[12.5px] text-[#444]">
                {FOOTER_PRODUCT_TYPES.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => onSearchTag(term)}
                    className="hover:text-[#9C1B57] hover:underline transition-colors cursor-pointer"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
