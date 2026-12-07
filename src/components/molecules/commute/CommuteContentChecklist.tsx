'use client';
import React from 'react';
import { CommuteConfig, CommuteFieldAvailability } from '@/types/commute';

interface CommuteContentChecklistProps {
  config: CommuteConfig;
  availability: CommuteFieldAvailability;
  selectedBatchSize: number;
  onChangeConfig: (patch: Partial<CommuteConfig>) => void;
}

interface AudioChecklistItem {
  key:
    | 'includeDirectMeaning'
    | 'includeDescription'
    | 'includeExample'
    | 'includeCollocations'
    | 'includeTips';
  label: string;
  available: number;
}

export const CommuteContentChecklist: React.FC<
  CommuteContentChecklistProps
> = ({ config, availability, selectedBatchSize, onChangeConfig }) => {
  const items: readonly AudioChecklistItem[] = [
    {
      key: 'includeDirectMeaning',
      label: 'Arti Langsung',
      available: availability.directMeaning,
    },
    {
      key: 'includeDescription',
      label: 'Deskripsi / Definisi',
      available: availability.description,
    },
    {
      key: 'includeExample',
      label: 'Contoh Kalimat',
      available: availability.example,
    },
    {
      key: 'includeCollocations',
      label: 'Collocations',
      available: availability.collocations,
    },
    {
      key: 'includeTips',
      label: 'Tips Mengingat',
      available: availability.tips,
    },
  ];

  return (
    <div className='space-y-2.5 pt-1'>
      <div className='flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5 sm:gap-2'>
        <label className='text-xs font-bold uppercase tracking-wider text-muted-foreground'>
          4. Konten yang Dibacakan
        </label>
        <span className='text-[11px] text-muted-foreground'>
          Kata Inggris selalu dibacakan
        </span>
      </div>

      <div className='grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-1'>
        {items.map((item) => {
          const isUnavailable = item.available === 0;
          return (
            <label
              key={item.key}
              className={`inline-flex items-center gap-2 text-sm select-none min-h-[44px] ${
                isUnavailable
                  ? 'opacity-45 cursor-not-allowed text-muted-foreground'
                  : 'cursor-pointer text-foreground'
              }`}
            >
              <input
                type='checkbox'
                disabled={isUnavailable}
                checked={!isUnavailable && config[item.key]}
                onChange={(e) =>
                  onChangeConfig({ [item.key]: e.target.checked })
                }
                className='rounded'
              />
              <span>
                {item.label}{' '}
                <span className='text-xs text-muted-foreground'>
                  ({item.available}/{selectedBatchSize})
                </span>
              </span>
            </label>
          );
        })}
      </div>

      <div className='pt-2 border-t' style={{ borderColor: 'var(--border)' }}>
        <label className='inline-flex items-center gap-2 text-sm select-none min-h-[44px] cursor-pointer text-foreground'>
          <input
            type='checkbox'
            checked={config.syncToAnki}
            onChange={(e) => onChangeConfig({ syncToAnki: e.target.checked })}
            className='rounded'
          />
          <span>Catat Soft Progress ke Anki</span>
        </label>
      </div>
    </div>
  );
};

export default CommuteContentChecklist;
