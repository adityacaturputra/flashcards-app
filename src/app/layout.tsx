// app/layout.tsx
import React from 'react';
import type { Metadata, Viewport } from 'next';
import { AppProvider } from '../context/appContext';
import { ThemeProvider } from '@/context/themeContext';
import { SearchTemplateProvider } from '@/context/searchTemplateContext';
import { AccentProvider } from '@/context/accentContext';
import './globals.css';

const APP_URL =
  process.env.NEXT_PUBLIC_APP_URL ?? 'https://flashcards-app-rouge.vercel.app';
const APP_TITLE = 'English Flashcards';
const APP_SHORT_NAME = 'Flashcards';
const APP_DESCRIPTION =
  'Master English vocabulary, IELTS, grammar mapping, and commute audio with smart spaced-repetition flashcards.';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fafafa' },
    { media: '(prefers-color-scheme: dark)', color: '#0f172a' },
  ],
};

export const metadata: Metadata = {
  applicationName: APP_SHORT_NAME,
  title: {
    default: APP_TITLE,
    template: `%s · ${APP_SHORT_NAME}`,
  },
  description: APP_DESCRIPTION,
  keywords: [
    'flashcards',
    'english',
    'ielts',
    'vocabulary',
    'spaced repetition',
    'commute audio',
    'study',
  ],
  authors: [{ name: APP_TITLE }],
  creator: APP_TITLE,
  publisher: APP_TITLE,
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  metadataBase: new URL(APP_URL),
  alternates: {
    canonical: '/',
  },
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    title: APP_SHORT_NAME,
    statusBarStyle: 'default',
  },
  icons: {
    icon: [
      { url: '/favicon.ico?v=2', sizes: 'any' },
      { url: '/icon.svg?v=2', type: 'image/svg+xml' },
      { url: '/icon-192.png?v=2', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png?v=2', sizes: '512x512', type: 'image/png' },
    ],
    apple: [
      { url: '/apple-touch-icon.png?v=2', sizes: '180x180', type: 'image/png' },
    ],
    shortcut: '/favicon.ico?v=2',
  },
  openGraph: {
    title: APP_TITLE,
    description: APP_DESCRIPTION,
    url: APP_URL,
    siteName: APP_SHORT_NAME,
    images: [
      {
        url: '/og-image.png?v=2',
        width: 1200,
        height: 630,
        alt: APP_TITLE,
      },
    ],
    locale: 'en_US',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: APP_TITLE,
    description: APP_DESCRIPTION,
    images: ['/og-image.png?v=2'],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang='en' className='scroll-smooth'>
      <head>
        <meta name='color-scheme' content='light dark' />
        <link rel='preconnect' href='https://fonts.googleapis.com' />
        <link
          rel='preconnect'
          href='https://fonts.gstatic.com'
          crossOrigin='anonymous'
        />
        <link rel='dns-prefetch' href='https://api.openrouter.ai' />
        <link rel='dns-prefetch' href='https://fonts.googleapis.com' />
        <link rel='dns-prefetch' href='https://fonts.gstatic.com' />
        <link rel='stylesheet' href='/styles/critical.css' />
        <noscript>
          <link rel='stylesheet' href='/styles/critical.css' />
        </noscript>
        <script
          type='application/ld+json'
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'WebApplication',
              name: APP_TITLE,
              description: APP_DESCRIPTION,
              url: APP_URL,
              applicationCategory: 'EducationalApplication',
              operatingSystem: 'Web Browser',
              offers: {
                '@type': 'Offer',
                price: '0',
                priceCurrency: 'USD',
              },
              author: {
                '@type': 'Organization',
                name: APP_TITLE,
              },
            }),
          }}
        />
      </head>
      <body className='antialiased'>
        <ThemeProvider>
          <AccentProvider>
            <AppProvider>
              <SearchTemplateProvider>{children}</SearchTemplateProvider>
            </AppProvider>
          </AccentProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
