'use client';
import React from 'react';
import { useRouter } from 'next/navigation';
import { FaArrowLeft, FaHeadphones, FaCloudArrowDown } from 'react-icons/fa6';
import ErrorBoundary from '@/components/atoms/ErrorBoundary';
import DataSourceToggle from '@/components/atoms/DataSourceToggle';
import CommuteAudioStudio from '@/components/organisms/CommuteAudioStudio';
import { APP_ROUTES } from '@/constants/routes';

export default function CommutePage() {
  const router = useRouter();

  return (
    <ErrorBoundary>
      <div
        className='min-h-screen pb-16'
        style={{
          background: 'var(--background)',
          color: 'var(--foreground)',
        }}
      >
        <header
          className='sticky top-0 z-40 border-b backdrop-blur-md'
          style={{
            background: 'var(--background)',
            borderColor: 'var(--border)',
          }}
        >
          <div className='mx-auto max-w-4xl px-4 py-3 flex items-center justify-between gap-3'>
            <div className='flex items-center gap-3 min-w-0'>
              <button
                type='button'
                onClick={() => router.push(APP_ROUTES.HOME)}
                aria-label='Kembali ke Beranda'
                className='min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border text-foreground hover:opacity-80 transition-opacity shrink-0'
                style={{
                  background: 'var(--secondary)',
                  borderColor: 'var(--border)',
                }}
              >
                <FaArrowLeft className='h-4 w-4' />
              </button>
              <div className='min-w-0'>
                <div className='flex items-center gap-1.5 sm:gap-2'>
                  <FaHeadphones className='h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0' />
                  <h1 className='!text-[15px] sm:!text-lg font-bold tracking-tight leading-tight truncate'>
                    <span className='sm:hidden'>Commute</span>
                    <span className='hidden sm:inline'>Commute Audio Studio</span>
                  </h1>
                </div>
                <p className='text-[11px] sm:text-xs text-muted-foreground truncate'>
                  <span className='sm:hidden'>iOS BG Ready</span>
                  <span className='hidden sm:inline'>
                    Hands-free Pimsleur Vocab · iOS Safari Background + Maps Ready
                  </span>
                </p>
              </div>
            </div>

            <div className='flex items-center gap-2 shrink-0'>
              <button
                type='button'
                onClick={() => router.push(APP_ROUTES.COMMUTE_DOWNLOADS)}
                aria-label='Buka Audio Download Manager'
                className='min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold text-foreground hover:opacity-80 transition-opacity'
                style={{
                  background: 'var(--secondary)',
                  borderColor: 'var(--border)',
                }}
              >
                <FaCloudArrowDown className='h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400' />
                <span className='hidden sm:inline'>Offline</span>
              </button>
              <DataSourceToggle compact />
            </div>
          </div>
        </header>

        <main className='mx-auto max-w-4xl px-4 py-5 sm:py-8'>
          <CommuteAudioStudio />
        </main>
      </div>
    </ErrorBoundary>
  );
}
