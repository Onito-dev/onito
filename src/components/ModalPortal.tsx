import React from 'react';
import { createPortal } from 'react-dom';

/** Keep viewport overlays outside page layout and stacking contexts. */
export function ModalPortal({ children }: { children: React.ReactNode }) {
  if (typeof document === 'undefined') return null;
  return createPortal(children, document.body);
}
