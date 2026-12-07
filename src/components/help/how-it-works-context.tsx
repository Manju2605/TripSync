'use client';

import React, { createContext, useCallback, useContext, useState } from 'react';
import { HowItWorksModal } from '@/components/help/how-it-works-modal';

interface HowItWorksContextValue {
  openHowItWorks: () => void;
  closeHowItWorks: () => void;
}

const HowItWorksContext = createContext<HowItWorksContextValue>({
  openHowItWorks: () => {},
  closeHowItWorks: () => {},
});

export function useHowItWorks() {
  return useContext(HowItWorksContext);
}

/**
 * Provides global open/close triggers for the "How TripSync Works" video modal
 * across the Dashboard CTA, Sidebar Help entry, and Header Help control.
 */
export function HowItWorksProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);

  const openHowItWorks = useCallback(() => setOpen(true), []);
  const closeHowItWorks = useCallback(() => setOpen(false), []);

  return (
    <HowItWorksContext.Provider value={{ openHowItWorks, closeHowItWorks }}>
      {children}
      <HowItWorksModal open={open} onClose={closeHowItWorks} />
    </HowItWorksContext.Provider>
  );
}
