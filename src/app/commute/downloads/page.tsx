'use client';
import React from 'react';
import { useRouter } from 'next/navigation';
import { FaArrowLeft, FaCloudArrowDown } from 'react-icons/fa6';
import ErrorBoundary from '@/components/atoms/ErrorBoundary';
import DataSourceToggle from '@/components/atoms/DataSourceToggle';
import AudioDownloadManager from '@/components/organisms/AudioDownloadManager';
import { APP_ROUTES } from '@/constants/routes';

export default function CommuteDownloadsPage() {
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
                onClick={() => router.push(APP_ROUTES.COMMUTE)}
                aria-label='Kembali ke Commute Audio Studio'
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
                  <FaCloudArrowDown className='h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0' />
                  <h1 className='!text-[15px] sm:!text-lg font-bold tracking-tight leading-tight truncate'>
                    <span className='sm:hidden'>Audio Offline</span>
                    <span className='hidden sm:inline'>Audio Download Manager</span>
                  </h1>
                </div>
                <p className='text-[11px] sm:text-xs text-muted-foreground truncate'>
                  <span className='sm:hidden'>Update &amp; Orphan Manager</span>
                  <span className='hidden sm:inline'>
                    Offline Neural Audio · Auto Diff Update &amp; Orphan Cleanup
                  </span>
                </p>
              </div>
            </div>

            <div className='shrink-0'>
              <DataSourceToggle compact />
            </div>
          </div>
        </header>

        <main className='mx-auto max-w-4xl px-4 py-5 sm:py-8'>
          <AudioDownloadManager />
        </main>
      </div>
    </ErrorBoundary>
  );
}
