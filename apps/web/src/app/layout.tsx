'use client';

import React from 'react';
import '@/styles/globals.css';
import { AuthProvider } from '@/context/auth-context';
import { ThemeProvider, useTheme } from '@/context/theme-context';
import { usePathname } from 'next/navigation';
import { Moon, Sun } from 'lucide-react';

function GlobalThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const pathname = usePathname();

  // Hide the floating global button on the public landing page, dashboard, portal, and public school website pages
  if (
    pathname === '/' ||
    pathname?.startsWith('/dashboard') ||
    pathname?.startsWith('/portal') ||
    pathname?.startsWith('/schools')
  ) {
    return null;
  }

  return (
    <header className="theme-header">
      <button
        onClick={toggleTheme}
        className="theme-toggle-btn"
        title="Toggle Light/Dark Theme"
        id="theme-toggle"
      >
        {theme === 'dark' ? <Sun size={15} color="#F59E0B" /> : <Moon size={15} color="#0D9488" />}
        <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
      </button>
    </header>
  );
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark">
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </head>
      <body>
        <ThemeProvider>
          <AuthProvider>
            <GlobalThemeToggle />
            {children}
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
