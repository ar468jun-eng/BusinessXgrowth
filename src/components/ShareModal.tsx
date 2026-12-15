import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { QRCodeSVG } from 'qrcode.react';

interface ShareModalProps {
  isOpen?: boolean;
  onClose?: () => void;
  showFloatingFab?: boolean;
}

export default function ShareModal({ isOpen: externalIsOpen, onClose: externalOnClose, showFloatingFab = true }: ShareModalProps) {
  const [internalIsOpen, setInternalIsOpen] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [thankYouMessage, setThankYouMessage] = useState<string | null>(null);

  const isOpen = externalIsOpen !== undefined ? externalIsOpen : internalIsOpen;
  const handleClose = () => {
    if (externalOnClose) {
      externalOnClose();
    } else {
      setInternalIsOpen(false);
    }
    setShowQr(false);
  };

  const WEBSITE_URL = 'https://business-wages.ai.studio/';
  const SHARE_TEXT = "Still managing employee attendance in a notebook?\n\nBusiness & Wages makes it easy to manage employees, attendance, payroll, leave requests, and wages—all from your phone or browser.\n\nTry it free:\nhttps://business-wages.ai.studio/";

  const triggerThankYou = (msg = '✓ Thank you for sharing Business & Wages!') => {
    setThankYouMessage(msg);
    setTimeout(() => {
      setThankYouMessage(null);
    }, 4000);
  };

  const handleCopyLink = async () => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(WEBSITE_URL);
      } else {
        const textArea = document.createElement('textarea');
        textArea.value = WEBSITE_URL;
        textArea.style.position = 'fixed';
        textArea.style.left = '-999999px';
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        document.execCommand('copy');
        document.body.removeChild(textArea);
      }
      triggerThankYou('✓ Link copied! Thank you for sharing Business & Wages!');
    } catch (err) {
      console.error('Failed to copy', err);
      triggerThankYou('✓ Thank you for sharing Business & Wages!');
    }
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Business & Wages',
          text: SHARE_TEXT,
          url: WEBSITE_URL,
        });
        triggerThankYou('✓ Thank you for sharing Business & Wages!');
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          handleCopyLink();
        }
      }
    } else {
      handleCopyLink();
    }
  };

  const sharePlatforms = [
    {
      name: 'WhatsApp',
      icon: (
        <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z"/>
        </svg>
      ),
      color: 'bg-[#25D366] text-white hover:bg-[#1fba59]',
      action: () => {
        window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(SHARE_TEXT)}`, '_blank');
        triggerThankYou();
      }
    },
    {
      name: 'Facebook',
      icon: (
        <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
        </svg>
      ),
      color: 'bg-[#1877F2] text-white hover:bg-[#1464cc]',
      action: () => {
        window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(WEBSITE_URL)}&quote=${encodeURIComponent(SHARE_TEXT)}`, '_blank');
        triggerThankYou();
      }
    },
    {
      name: 'LinkedIn',
      icon: (
        <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="M19 0h-14c-2.761 0-5 2.239-5 5v14c0 2.761 2.239 5 5 5h14c2.762 0 5-2.239 5-5v-14c0-2.239-2.238-5-5-5zm-11 19h-3v-11h3v11zm-1.5-12.268c-.966 0-1.75-.79-1.75-1.764s.784-1.764 1.75-1.764 1.75.79 1.75 1.764-.783 1.764-1.75 1.764zm13.5 12.268h-3v-5.604c0-3.368-4-3.113-4 0v5.604h-3v-11h3v1.765c1.396-2.586 7-2.777 7 2.476v6.759z"/>
        </svg>
      ),
      color: 'bg-[#0A66C2] text-white hover:bg-[#08529c]',
      action: () => {
        window.open(`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(WEBSITE_URL)}`, '_blank');
        triggerThankYou();
      }
    },
    {
      name: 'X (Twitter)',
      icon: (
        <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
        </svg>
      ),
      color: 'bg-black text-white hover:bg-slate-800',
      action: () => {
        window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(SHARE_TEXT)}`, '_blank');
        triggerThankYou();
      }
    },
    {
      name: 'Telegram',
      icon: (
        <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="M12 0C5.37 0 0 5.37 0 12s5.37 12 12 12 12-5.37 12-12S18.63 0 12 0zm5.56 8.16l-1.97 9.28c-.15.67-.55.83-1.12.51l-3.01-2.22-1.45 1.4c-.16.16-.3.3-.61.3l.21-3.05 5.56-5.02c.24-.22-.05-.34-.37-.13l-6.87 4.33-2.96-.92c-.64-.2-.65-.64.13-.95l11.57-4.46c.53-.19 1 .13.89.93z"/>
        </svg>
      ),
      color: 'bg-[#229ED9] text-white hover:bg-[#1c83b5]',
      action: () => {
        window.open(`https://t.me/share/url?url=${encodeURIComponent(WEBSITE_URL)}&text=${encodeURIComponent(SHARE_TEXT)}`, '_blank');
        triggerThankYou();
      }
    },
    {
      name: 'Email',
      icon: (
        <span className="material-symbols-outlined text-xl">mail</span>
      ),
      color: 'bg-[#EA4335] text-white hover:bg-[#d33426]',
      action: () => {
        window.open(`mailto:?subject=${encodeURIComponent('Simplify Attendance & Payroll - Business & Wages')}&body=${encodeURIComponent(SHARE_TEXT)}`, '_self');
        triggerThankYou();
      }
    },
    {
      name: 'Copy Link',
      icon: (
        <span className="material-symbols-outlined text-xl">content_copy</span>
      ),
      color: 'bg-blue-600 text-white hover:bg-blue-700',
      action: () => handleCopyLink()
    },
    {
      name: 'QR Code',
      icon: (
        <span className="material-symbols-outlined text-xl">qr_code_2</span>
      ),
      color: 'bg-purple-600 text-white hover:bg-purple-700',
      action: () => setShowQr(!showQr)
    }
  ];

  return (
    <>
      {/* Floating Action Button (FAB) */}
      {showFloatingFab && !isOpen && (
        <motion.button
          initial={{ scale: 0, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          whileHover={{ scale: 1.08 }}
          whileTap={{ scale: 0.92 }}
          onClick={() => setInternalIsOpen(true)}
          className="fixed bottom-20 sm:bottom-6 right-6 z-40 w-14 h-14 rounded-full bg-gradient-to-tr from-blue-600 via-blue-600 to-indigo-600 text-white shadow-xl shadow-blue-500/35 flex items-center justify-center border border-white/20 transition-all cursor-pointer group hover:shadow-2xl hover:shadow-blue-500/50"
          aria-label="Share Business & Wages"
          title="Share Business & Wages"
          id="floating_share_fab"
        >
          <span className="material-symbols-outlined text-2xl group-hover:rotate-12 transition-transform">share</span>
        </motion.button>
      )}

      {/* Share Bottom Sheet (Mobile) / Dialog (Desktop) */}
      <AnimatePresence>
        {isOpen && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/60 backdrop-blur-xs">
            {/* Backdrop click listener */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={handleClose}
              className="absolute inset-0"
            />

            {/* Bottom Sheet / Modal Dialog Container */}
            <motion.div
              initial={{ y: '100%', opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: '100%', opacity: 0 }}
              transition={{ type: 'spring', damping: 25, stiffness: 250 }}
              className="relative w-full max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden border border-slate-100 flex flex-col max-h-[90vh] z-10"
              id="share_bottom_sheet"
            >
              {/* Drag Handle Indicator for Mobile */}
              <div className="sm:hidden w-full flex items-center justify-center pt-3 pb-1">
                <div className="w-12 h-1.5 bg-slate-200 rounded-full" />
              </div>

              {/* Modal Header */}
              <div className="p-6 pb-4 border-b border-slate-100 flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center font-bold">
                      <span className="material-symbols-outlined text-lg">share</span>
                    </div>
                    <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">
                      Share Business &amp; Wages
                    </h2>
                  </div>
                  <p className="text-xs text-slate-500 font-medium leading-relaxed pl-10">
                    Help another small business owner simplify attendance, payroll and employee management.
                  </p>
                </div>

                <button
                  onClick={handleClose}
                  className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                  id="close_share_modal_btn"
                >
                  <span className="material-symbols-outlined text-xl">close</span>
                </button>
              </div>

              {/* Modal Body / Options */}
              <div className="p-6 space-y-6 overflow-y-auto custom-scrollbar">

                {/* Thank You / Confirmation Alert */}
                <AnimatePresence>
                  {thankYouMessage && (
                    <motion.div
                      initial={{ opacity: 0, y: -10, scale: 0.95 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.95 }}
                      className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-2xl flex items-center gap-3 shadow-xs"
                      id="share_thank_you_banner"
                    >
                      <span className="material-symbols-outlined text-emerald-600 text-2xl shrink-0">check_circle</span>
                      <p className="text-xs font-bold leading-tight">{thankYouMessage}</p>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* QR Code Inline View Toggle */}
                <AnimatePresence>
                  {showQr && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      className="overflow-hidden"
                    >
                      <div className="p-6 bg-slate-50 border border-slate-200 rounded-2xl text-center space-y-3">
                        <p className="text-xs font-bold text-slate-700 uppercase tracking-wider">Scan to Open Website</p>
                        <div className="bg-white p-4 rounded-xl shadow-sm inline-block mx-auto border border-slate-100">
                          <QRCodeSVG value={WEBSITE_URL} size={160} level="H" role="img" title="QR code to open Business & Wages web app" />
                        </div>
                        <p className="text-[11px] font-mono text-blue-600 font-bold select-all">{WEBSITE_URL}</p>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Grid of Official Share Platforms */}
                <div className="grid grid-cols-4 gap-3">
                  {sharePlatforms.map((platform) => (
                    <button
                      key={platform.name}
                      onClick={platform.action}
                      className="flex flex-col items-center gap-2 p-3 rounded-2xl hover:bg-slate-50 transition-all cursor-pointer group"
                      id={`share_btn_${platform.name.toLowerCase().replace(/[^a-z0-9]/g, '_')}`}
                    >
                      <div className={`w-12 h-12 rounded-2xl ${platform.color} flex items-center justify-center shadow-sm group-hover:scale-110 transition-transform`}>
                        {platform.icon}
                      </div>
                      <span className="text-[11px] font-bold text-slate-700 text-center truncate max-w-full">
                        {platform.name}
                      </span>
                    </button>
                  ))}
                </div>

                {/* Native Device Share API Button */}
                {'share' in navigator && (
                  <button
                    onClick={handleNativeShare}
                    className="w-full py-3.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-2xl font-bold text-xs flex items-center justify-center gap-2 shadow-md shadow-blue-500/20 transition-all cursor-pointer"
                    id="btn_native_web_share"
                  >
                    <span className="material-symbols-outlined text-lg">ios_share</span>
                    <span>More Share Options (Native Share)</span>
                  </button>
                )}

                {/* Direct Link Input Box */}
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl flex items-center justify-between gap-3">
                  <div className="overflow-hidden pl-1">
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Website URL</p>
                    <p className="text-xs font-mono font-bold text-slate-800 truncate">{WEBSITE_URL}</p>
                  </div>
                  <button
                    onClick={handleCopyLink}
                    className="px-4 py-2 bg-white border border-slate-200 hover:bg-slate-100 text-slate-800 font-bold text-xs rounded-xl shadow-2xs transition-colors shrink-0 cursor-pointer flex items-center gap-1.5"
                    id="btn_copy_link_box"
                  >
                    <span className="material-symbols-outlined text-sm">content_copy</span>
                    <span>Copy</span>
                  </button>
                </div>

              </div>

              {/* Modal Footer */}
              <div className="p-4 bg-slate-50 border-t border-slate-100 text-center">
                <p className="text-[11px] text-slate-500 font-medium">
                  ✓ Free, secure, and compliant workforce app for small businesses.
                </p>
              </div>

            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
