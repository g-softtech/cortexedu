'use client';

import React, { useState, useEffect } from 'react';
import '@/styles/globals.css';
import { AuthProvider } from '@/context/auth-context';
import { Moon, Sun } from 'lucide-react';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    document.documentElement.setAttribute('data-theme', next);
  };

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', 'dark');
  }, []);

  return (
    <html lang="en" data-theme={theme}>
      <body>
        <AuthProvider>
          <header style={{
            position: 'absolute',
            top: '1rem',
            right: '1.5rem',
            zIndex: 50,
            display: 'flex',
            alignItems: 'center',
            gap: '1rem'
          }}>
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
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}
