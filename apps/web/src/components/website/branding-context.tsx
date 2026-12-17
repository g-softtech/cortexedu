'use client';

import React, { createContext, useContext } from 'react';
import { SchoolBrandPalette, WebsiteThemeMode } from './branding-helpers';

export interface WebsiteBrandingContextValue extends SchoolBrandPalette {
  themeMode?: WebsiteThemeMode;
}

const WebsiteBrandingContext = createContext<WebsiteBrandingContextValue>({});

export function WebsiteBrandingProvider({
  palette,
  children,
}: {
  palette: WebsiteBrandingContextValue;
  children: React.ReactNode;
}) {
  return (
    <WebsiteBrandingContext.Provider value={palette}>
      {children}
    </WebsiteBrandingContext.Provider>
  );
}

export function useWebsiteBranding(): SchoolBrandPalette {
  return useContext(WebsiteBrandingContext);
}
