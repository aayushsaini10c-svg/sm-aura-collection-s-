import { useState } from 'react';
import { Phone, Send, X } from 'lucide-react';
import { ASSETS, PRODUCTS } from '../data/catalog';
import type { Product } from '../types';

interface FloatingWidgetsProps {
  onSelectProduct: (product: Product) => void;
  onFilterMaxPrice: (max: number) => void;
  onCopyCode: (code: string) => void;
}

interface ChatMessage {
  role: 'specialist' | 'user';
  text: string;
  products?: Product[];
}

export function FloatingWidgets({
  onSelectProduct,
  onFilterMaxPrice,
  onCopyCode,
}: FloatingWidgetsProps) {
  const [whatsappOpen, setWhatsappOpen] = useState(false);
  const [specialistOpen, setSpecialistOpen] = useState(false);
  const [waName, setWaName] = useState('');
  const [waMsg, setWaMsg] = useState('');
  const [waSent, setWaSent] = useState(false);

  const [chatInput, setChatInput] = useState('');
  const [bubbleDismissed, setBubbleDismissed] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'specialist',
      text: 'Hi! I’m Ananya, your SM Aura Collection’s product specialist. Looking for a gift under a budget or matching rose gold / silver sets?',
    },
  ]);

  const replyForPrompt = (text: string): ChatMessage => {
    const q = text.toLowerCase();
    if (q.includes('999') || q.includes('budget') || q.includes('under')) {
      const picks = PRODUCTS.filter((p) => p.inStock && p.price <= 999).slice(0, 3);
      return {
        role: 'specialist',
        text: 'Here are our top in-stock gifting sets under ₹999 (all come gift-box ready):',
        products: picks,
      };
    }
    if (q.includes('best') || q.includes('popular') || q.includes('rating')) {
      const picks = PRODUCTS.filter((p) => p.inStock && (p.rating ?? 0) >= 4.5).slice(0, 3);
      return {
        role: 'specialist',
        text: 'Our highest-rated bestsellers loved by customers:',
        products: picks,
      };
    }
    if (q.includes('code') || q.includes('offer') || q.includes('discount')) {
      return {
        role: 'specialist',
        text: 'We offer FREE shipping on all orders above ₹499, Cash on Delivery across India, and a complimentary personalized gift card inside every signature gift box!',
      };
    }
    if (q.includes('silver')) {
      const picks = PRODUCTS.filter((p) => p.inStock && p.color === 'Silver').slice(0, 3);
      return {
        role: 'specialist',
        text: 'Silver-plated jewellery feels timeless and versatile. Here are our favorites:',
        products: picks,
      };
    }
    if (q.includes('rose')) {
      const picks = PRODUCTS.filter((p) => p.inStock && p.color === 'Rose gold').slice(0, 3);
      return {
        role: 'specialist',
        text: 'Rose gold carries warmth and romanticism—perfect for gifting her! Top picks:',
        products: picks,
      };
    }
    if (q.includes('care') || q.includes('tarnish') || q.includes('allergy')) {
      return {
        role: 'specialist',
        text: 'Every SM Aura Collection’s piece is nickel-free and hypoallergenic with protective anti-tarnish plating. Keep it sparkling by wiping with a soft dry cloth and storing it inside the pink box away from perfumes.',
      };
    }
    const fallback = PRODUCTS.filter((p) => p.inStock).slice(0, 2);
    return {
      role: 'specialist',
      text: 'I’d love to help you pick the perfect piece! Here are two trending New Arrivals, or try asking for "Gifts under ₹999", "Best Sellers", or "Rose gold".',
      products: fallback,
    };
  };

  const sendChat = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setMessages((prev) => [
      ...prev,
      { role: 'user', text: trimmed },
      replyForPrompt(trimmed),
    ]);
    setChatInput('');
  };

  return (
    <>
      {/* Bottom-Left: "Chat with Us" pill (exact match to PDF) */}
      <div className="fixed bottom-4 left-4 sm:bottom-5 sm:left-5 z-30">
        {whatsappOpen && (
          <div className="mb-3 w-[300px] sm:w-[320px] bg-white rounded-2xl border border-[#EFEAE4] shadow-2xl overflow-hidden animate-fade-up">
            <div className="flex items-center justify-between px-4 py-3 bg-[#FFF5F8] border-b border-[#F4DCE6]">
              <div>
                <p className="text-sm font-semibold text-[#7A1E46]">Chat with Us</p>
                <p className="text-[11px] text-[#7A1E46]/75">SM Aura Collection’s Support · New Delhi</p>
              </div>
              <button
                type="button"
                aria-label="Close support chat"
                onClick={() => {
                  setWhatsappOpen(false);
                  setWaSent(false);
                }}
                className="p-1 text-[#7A1E46]/70 hover:text-[#7A1E46] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4">
              {waSent ? (
                <div className="text-center py-4">
                  <p className="text-sm font-medium text-[#222]">Message sent!</p>
                  <p className="text-xs text-[#666] mt-1">
                    Our team will reply to {waName || 'you'} shortly via{' '}
                    <a
                      href="mailto:satinder0277@gmail.com"
                      className="text-[#9C1B57] font-medium hover:underline"
                    >
                      satinder0277@gmail.com
                    </a>
                    .
                  </p>
                </div>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (waMsg.trim()) setWaSent(true);
                  }}
                  className="space-y-2.5"
                >
                  <p className="text-xs text-[#555]">
                    Have a question about sizing, COD, or bulk wedding gifting? Drop a note!
                  </p>
                  <input
                    type="text"
                    required
                    value={waName}
                    onChange={(e) => setWaName(e.target.value)}
                    placeholder="Your name or phone"
                    className="w-full px-3 py-2 text-xs border border-[#E0DAD3] rounded-lg focus:outline-none focus:border-[#E91E73]"
                  />
                  <textarea
                    rows={3}
                    required
                    value={waMsg}
                    onChange={(e) => setWaMsg(e.target.value)}
                    placeholder="How can we help?"
                    className="w-full px-3 py-2 text-xs border border-[#E0DAD3] rounded-lg focus:outline-none focus:border-[#E91E73] resize-none"
                  />
                  <button
                    type="submit"
                    className="w-full py-2 rounded-full bg-[#E91E73] hover:bg-[#C2185B] text-white text-xs font-semibold cursor-pointer"
                  >
                    Send Message
                  </button>
                </form>
              )}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            setWhatsappOpen((prev) => !prev);
            setSpecialistOpen(false);
          }}
          className="flex items-center gap-2.5 px-4 sm:px-5 py-2.5 sm:py-3 rounded-full bg-white border border-[#ECE7E2] shadow-[0_6px_22px_rgba(0,0,0,0.12)] hover:shadow-[0_8px_28px_rgba(233,30,115,0.18)] transition-all cursor-pointer"
        >
          <span className="w-6 h-6 rounded-full bg-[#E91E73] text-white flex items-center justify-center shrink-0">
            <Phone className="w-3.5 h-3.5 fill-white" />
          </span>
          <span className="text-[13px] sm:text-[14px] font-medium text-[#5A5A5A] whitespace-nowrap">
            Chat with Us
          </span>
        </button>
      </div>

      {/* Bottom-Right: "Chat with product specialist!" Avatar Widget (exact match to PDF) */}
      <div className="fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-30 flex flex-col items-end">
        {specialistOpen ? (
          <div className="mb-3 w-[320px] sm:w-[350px] h-[420px] bg-white rounded-2xl border border-[#EFEAE4] shadow-2xl flex flex-col overflow-hidden animate-fade-up">
            <div className="flex items-center justify-between px-4 py-3 bg-[#FFF5F8] border-b border-[#F4DCE6]">
              <div className="flex items-center gap-2.5">
                <img
                  src={ASSETS.specialistAvatar}
                  alt="Product Specialist"
                  className="w-9 h-9 rounded-full object-cover border border-white shadow-sm"
                  referrerPolicy="no-referrer"
                />
                <div>
                  <p className="text-sm font-semibold text-[#222]">Product Specialist</p>
                  <p className="text-[11px] text-[#7A1E46]">Gifting & styling guide</p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close specialist chat"
                onClick={() => setSpecialistOpen(false)}
                className="p-1 text-[#666] hover:text-[#111] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-[#FCFAFA]">
              {messages.map((m, idx) => (
                <div
                  key={idx}
                  className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[85%] px-3 py-2 rounded-2xl text-[12.5px] leading-relaxed ${
                      m.role === 'user'
                        ? 'bg-[#9C1B57] text-white rounded-br-sm'
                        : 'bg-white border border-[#EFEAE4] text-[#333] rounded-bl-sm'
                    }`}
                  >
                    {m.text}
                  </div>
                  {m.products && m.products.length > 0 && (
                    <div className="mt-2 space-y-1.5 w-[90%]">
                      {m.products.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            onSelectProduct(p);
                            setSpecialistOpen(false);
                          }}
                          className="w-full flex items-center gap-2.5 p-1.5 bg-white border border-[#E4D3B3] rounded-xl hover:border-[#E91E73] text-left transition-colors cursor-pointer"
                        >
                          <img
                            src={p.image}
                            alt={p.title}
                            className="w-11 h-11 rounded-lg object-cover shrink-0"
                            referrerPolicy="no-referrer"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-[11.5px] font-medium text-[#222] truncate">
                              {p.title}
                            </p>
                            <p className="text-[11px] font-semibold text-[#9C1B57] tabular-nums">
                              ₹ {p.price.toLocaleString('en-IN')}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Quick Prompt Chips */}
            <div className="px-3 py-2 border-t border-[#F0EAE4] flex gap-1.5 overflow-x-auto bg-white">
              {[
                { label: 'Gifts under ₹999', action: () => { sendChat('Gifts under ₹999'); onFilterMaxPrice(999); } },
                { label: 'Best Sellers', action: () => sendChat('Best Sellers') },
                { label: 'Rose Gold', action: () => sendChat('Rose gold') },
                { label: 'Shipping & COD', action: () => sendChat('offer') },
              ].map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={chip.action}
                  className="px-2.5 py-1 rounded-full border border-[#F2BFD2] bg-[#FFF5F8] text-[11px] font-medium text-[#9C1B57] whitespace-nowrap shrink-0 hover:bg-[#FCE4EC] cursor-pointer"
                >
                  {chip.label}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendChat(chatInput);
              }}
              className="p-2.5 border-t border-[#EFEAE4] bg-white flex items-center gap-2"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Ask about gifts, color, care..."
                className="flex-1 px-3 py-2 text-xs border border-[#E0DAD3] rounded-full focus:outline-none focus:border-[#E91E73]"
              />
              <button
                type="submit"
                aria-label="Send message"
                className="w-8 h-8 rounded-full bg-[#E91E73] hover:bg-[#C2185B] text-white flex items-center justify-center shrink-0 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        ) : (
          !bubbleDismissed && (
            <div className="relative mb-2.5 hidden sm:block">
              <button
                type="button"
                onClick={() => {
                  setSpecialistOpen(true);
                  setWhatsappOpen(false);
                }}
                className="text-left bg-white border border-[#EFEAE4] rounded-2xl shadow-[0_8px_24px_rgba(0,0,0,0.08)] px-4 py-2.5 max-w-[205px] hover:border-[#F2BFD2] transition-colors cursor-pointer"
              >
                <p className="text-[13px] font-medium text-[#222] leading-snug">
                  👋 Chat with product specialist!
                </p>
              </button>
              <button
                type="button"
                aria-label="Hide greeting"
                onClick={() => setBubbleDismissed(true)}
                className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-white border border-[#E0DAD3] text-[#777] flex items-center justify-center hover:text-[#222] cursor-pointer"
              >
                <X className="w-2.5 h-2.5" />
              </button>
            </div>
          )
        )}

        <button
          type="button"
          aria-label="Chat with product specialist"
          onClick={() => {
            setSpecialistOpen((prev) => !prev);
            setWhatsappOpen(false);
          }}
          className="relative w-14 h-14 sm:w-[62px] sm:h-[62px] rounded-full cursor-pointer group focus-visible:outline-none"
        >
          <span className="absolute inset-0 rounded-full bg-[#F8BBD0] animate-soft-ring pointer-events-none" />
          <img
            src={ASSETS.specialistAvatar}
            alt="Chat with product specialist"
            className="relative w-full h-full rounded-full object-cover border-[3px] border-white shadow-[0_6px_22px_rgba(233,30,115,0.28)] group-hover:scale-105 transition-transform"
            referrerPolicy="no-referrer"
          />
        </button>
      </div>
    </>
  );
}
