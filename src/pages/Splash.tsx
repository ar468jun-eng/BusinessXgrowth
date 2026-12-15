import { useEffect } from 'react';
import { motion } from 'motion/react';

interface SplashProps {
  onComplete: () => void;
}

export default function Splash({ onComplete }: SplashProps) {
  useEffect(() => {
    const timer = setTimeout(() => {
      onComplete();
    }, 2000);
    return () => clearTimeout(timer);
  }, [onComplete]);

  return (
    <div className="relative min-h-screen bg-background text-on-background flex flex-col items-center justify-between p-margin-mobile md:p-margin-desktop overflow-hidden select-none">
      {/* Atmosphere/Background Decoration */}
      <div className="absolute inset-0 -z-10 overflow-hidden pointer-events-none">
        <div className="absolute -top-[20%] -left-[10%] w-[60%] h-[60%] bg-primary-fixed-dim/25 blur-[120px] rounded-full"></div>
        <div className="absolute -bottom-[20%] -right-[10%] w-[50%] h-[50%] bg-secondary-container/35 blur-[100px] rounded-full"></div>
      </div>

      {/* Main Content Canvas */}
      <main className="flex-1 flex flex-col items-center justify-center w-full max-w-lg">
        <div className="flex flex-col items-center text-center">
          {/* Logo Container */}
          <motion.div 
            className="mb-lg relative"
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
          >
            <motion.div 
              className="w-24 h-24 md:w-32 md:h-32 bg-primary rounded-[28%] flex items-center justify-center shadow-xl shadow-primary/20 cursor-pointer"
              animate={{ rotate: [12, 0, 12] }}
              transition={{ repeat: Infinity, duration: 6, ease: "easeInOut" }}
              whileHover={{ rotate: 0, scale: 1.05 }}
            >
              <span className="material-symbols-outlined text-on-primary text-[48px] md:text-[64px]" style={{ fontVariationSettings: "'FILL' 1" }}>
                payments
              </span>
            </motion.div>
            {/* Subtle decorative ring */}
            <div className="absolute -inset-4 border-2 border-primary/5 rounded-[32%] animate-pulse"></div>
          </motion.div>

          {/* App Name */}
          <motion.h1 
            className="font-headline-lg-mobile text-headline-lg-mobile md:text-headline-lg font-bold text-on-surface mb-xs tracking-tight"
            initial={{ y: 20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.2, duration: 0.6 }}
          >
            Business &amp; Wages
          </motion.h1>

          {/* Tagline */}
          <motion.p 
            className="font-body-lg text-body-lg text-on-surface-variant max-w-[240px] leading-relaxed"
            initial={{ y: 20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.4, duration: 0.6 }}
          >
            Track Work. Manage Payments.
          </motion.p>
        </div>
      </main>

      {/* Footer Area - Loading Indicator */}
      <footer className="w-full flex flex-col items-center pb-xl">
        <div className="flex flex-col items-center gap-sm">
          {/* Progress loader */}
          <div className="h-1 bg-primary/10 rounded-full overflow-hidden w-[140px]">
            <motion.div 
              className="h-full bg-primary"
              initial={{ width: "0%" }}
              animate={{ width: "100%" }}
              transition={{ duration: 1.8, ease: "easeInOut" }}
            />
          </div>
          <span className="font-label-sm text-label-sm text-outline tracking-widest uppercase opacity-70">
            Initializing
          </span>
        </div>
      </footer>
    </div>
  );
}
