/**
 * Pure Diff Engine for Offline Commute Audio Download Manager
 * Compares remote manifest.json checksums against local IndexedDB clip records
 * to identify Up to Date, Need Update, Need Download, and Need Delete (orphan) clips.
 */
import { Flashcard, FlashcardCategory } from '@/types/flashcard';
import {
  COMMUTE_AUDIO_FIELD,
  COMMUTE_CARD_FILTER,
  CommuteAudioField,
  CommuteAudioManifest,
} from '@/types/commute';
import {
  AUDIO_CLIP_SYNC_STATUS,
  AudioDiffSummary,
  CardAudioDiffRow,
  CategoryAudioStats,
  ClipDiffItem,
  ClipManifestItem,
  OFFLINE_DOWNLOAD_CONFIG,
  OfflineClipRecord,
  SMART_PACK_ID,
  SmartPackSummary,
} from '@/types/audioDownloads';
import { filterCommuteCards } from '@/utils/commuteScriptBuilder';
import { buildClipKey } from '@/utils/commuteOfflineStore';

const ORDERED_AUDIO_FIELDS: readonly CommuteAudioField[] = [
  COMMUTE_AUDIO_FIELD.WORD,
  COMMUTE_AUDIO_FIELD.ANSWER,
  COMMUTE_AUDIO_FIELD.MEANING,
  COMMUTE_AUDIO_FIELD.EXAMPLE,
  COMMUTE_AUDIO_FIELD.COLLOCATIONS,
  COMMUTE_AUDIO_FIELD.TIPS,
];

const VALID_AUDIO_FIELD_SET = new Set<string>(ORDERED_AUDIO_FIELDS);
const UNCATEGORIZED_ID = '__uncategorized__';

/**
 * Flatten manifest.json cards dictionary into a deterministic list of clip entries.
 */
export function flattenManifestClips(
  manifest: CommuteAudioManifest | null
): ClipManifestItem[] {
  if (!manifest?.cards) return [];
  const items: ClipManifestItem[] = [];

  for (const [cardId, entry] of Object.entries(manifest.cards)) {
    if (!entry) continue;
    if (Array.isArray(entry)) {
      for (const field of entry) {
        if (!VALID_AUDIO_FIELD_SET.has(field)) continue;
        items.push({
          clipKey: buildClipKey(cardId, field),
          cardId,
          field,
          hash: '1',
        });
      }
    } else {
      for (const field of ORDERED_AUDIO_FIELDS) {
        const hash = entry[field];
        if (typeof hash === 'string' && hash.length > 0) {
          items.push({
            clipKey: buildClipKey(cardId, field),
            cardId,
            field,
            hash,
          });
        }
      }
    }
  }

  return items;
}

/**
 * Compute full 4-state sync diff between remote manifest.json and local offline records.
 */
export function computeAudioDiff(
  manifest: CommuteAudioManifest | null,
  localRecords: OfflineClipRecord[]
): AudioDiffSummary {
  const remoteClips = flattenManifestClips(manifest);
  const localMap = new Map<string, OfflineClipRecord>();
  let localTotalBytes = 0;

  for (const rec of localRecords) {
    localMap.set(rec.clipKey, rec);
    localTotalBytes += rec.sizeBytes;
  }

  const upToDate: ClipDiffItem[] = [];
  const needUpdate: ClipDiffItem[] = [];
  const needDownload: ClipDiffItem[] = [];
  const needDelete: ClipDiffItem[] = [];
  const byClipKey = new Map<string, ClipDiffItem>();
  const seenRemoteKeys = new Set<string>();

  for (const remote of remoteClips) {
    seenRemoteKeys.add(remote.clipKey);
    const local = localMap.get(remote.clipKey);

    if (!local) {
      const item: ClipDiffItem = {
        clipKey: remote.clipKey,
        cardId: remote.cardId,
        field: remote.field,
        status: AUDIO_CLIP_SYNC_STATUS.NEED_DOWNLOAD,
        remoteHash: remote.hash,
        localHash: null,
        localSizeBytes: 0,
      };
      needDownload.push(item);
      byClipKey.set(item.clipKey, item);
    } else if (local.hash !== remote.hash) {
      const item: ClipDiffItem = {
        clipKey: remote.clipKey,
        cardId: remote.cardId,
        field: remote.field,
        status: AUDIO_CLIP_SYNC_STATUS.NEED_UPDATE,
        remoteHash: remote.hash,
        localHash: local.hash,
        localSizeBytes: local.sizeBytes,
      };
      needUpdate.push(item);
      byClipKey.set(item.clipKey, item);
    } else {
      const item: ClipDiffItem = {
        clipKey: remote.clipKey,
        cardId: remote.cardId,
        field: remote.field,
        status: AUDIO_CLIP_SYNC_STATUS.UP_TO_DATE,
        remoteHash: remote.hash,
        localHash: local.hash,
        localSizeBytes: local.sizeBytes,
      };
      upToDate.push(item);
      byClipKey.set(item.clipKey, item);
    }
  }

  let reclaimableBytes = 0;
  for (const local of localRecords) {
    if (!seenRemoteKeys.has(local.clipKey)) {
      const item: ClipDiffItem = {
        clipKey: local.clipKey,
        cardId: local.cardId,
        field: local.field,
        status: AUDIO_CLIP_SYNC_STATUS.NEED_DELETE,
        remoteHash: null,
        localHash: local.hash,
        localSizeBytes: local.sizeBytes,
      };
      needDelete.push(item);
      byClipKey.set(item.clipKey, item);
      reclaimableBytes += local.sizeBytes;
    }
  }

  const avgClipBytes =
    localRecords.length >= 25
      ? Math.round(localTotalBytes / localRecords.length)
      : OFFLINE_DOWNLOAD_CONFIG.ESTIMATED_AVG_CLIP_BYTES;

  return {
    totalRemoteClips: remoteClips.length,
    totalLocalClips: localRecords.length,
    upToDateCount: upToDate.length,
    needUpdateCount: needUpdate.length,
    needDownloadCount: needDownload.length,
    needDeleteCount: needDelete.length,
    localTotalBytes,
    estimatedRemainingBytes:
      (needDownload.length + needUpdate.length) * avgClipBytes,
    estimatedUpdateBytes: needUpdate.length * avgClipBytes,
    reclaimableBytes,
    upToDate,
    needUpdate,
    needDownload,
    needDelete,
    byClipKey,
  };
}

function groupDiffItemsByCardId(
  diff: AudioDiffSummary
): Map<string, ClipDiffItem[]> {
  const map = new Map<string, ClipDiffItem[]>();
  for (const item of diff.byClipKey.values()) {
    const existing = map.get(item.cardId);
    if (existing) {
      existing.push(item);
    } else {
      map.set(item.cardId, [item]);
    }
  }
  return map;
}

function estimateBytesForClips(
  clips: ClipDiffItem[],
  diff: AudioDiffSummary
): number {
  const avgClipBytes =
    diff.totalLocalClips >= 25
      ? Math.round(diff.localTotalBytes / diff.totalLocalClips)
      : OFFLINE_DOWNLOAD_CONFIG.ESTIMATED_AVG_CLIP_BYTES;
  return clips.length * avgClipBytes;
}

/**
 * Compute per-category download/update/storage statistics for selective offline management.
 */
export function computeCategoryAudioStats(
  flashcards: Flashcard[],
  categories: FlashcardCategory[],
  diff: AudioDiffSummary
): CategoryAudioStats[] {
  const clipsByCard = groupDiffItemsByCardId(diff);
  const categoryNameMap = new Map<string, string>();
  for (const cat of categories) {
    if (cat._id) categoryNameMap.set(cat._id, cat.name);
  }

  const groupedCards = new Map<string, Flashcard[]>();
  for (const card of flashcards) {
    const catIds =
      card.categories && card.categories.length > 0
        ? card.categories
        : [UNCATEGORIZED_ID];
    for (const catId of catIds) {
      const list = groupedCards.get(catId);
      if (list) {
        list.push(card);
      } else {
        groupedCards.set(catId, [card]);
      }
    }
  }

  const stats: CategoryAudioStats[] = [];
  for (const [categoryId, cards] of groupedCards.entries()) {
    let totalClips = 0;
    let upToDateCount = 0;
    let needUpdateCount = 0;
    let needDownloadCount = 0;
    let localBytes = 0;
    const actionableClips: ClipDiffItem[] = [];
    const localClipKeys: string[] = [];

    for (const card of cards) {
      const cardId = card._id ?? '';
      if (!cardId) continue;
      const cardClips = clipsByCard.get(cardId);
      if (!cardClips) continue;

      for (const clip of cardClips) {
        if (clip.status === AUDIO_CLIP_SYNC_STATUS.NEED_DELETE) continue;
        totalClips += 1;
        if (clip.status === AUDIO_CLIP_SYNC_STATUS.UP_TO_DATE) {
          upToDateCount += 1;
          localBytes += clip.localSizeBytes;
          localClipKeys.push(clip.clipKey);
        } else if (clip.status === AUDIO_CLIP_SYNC_STATUS.NEED_UPDATE) {
          needUpdateCount += 1;
          localBytes += clip.localSizeBytes;
          localClipKeys.push(clip.clipKey);
          actionableClips.push(clip);
        } else if (clip.status === AUDIO_CLIP_SYNC_STATUS.NEED_DOWNLOAD) {
          needDownloadCount += 1;
          actionableClips.push(clip);
        }
      }
    }

    if (totalClips === 0) continue;

    stats.push({
      categoryId,
      categoryName:
        categoryId === UNCATEGORIZED_ID
          ? 'Tanpa Kategori'
          : categoryNameMap.get(categoryId) ?? 'Kategori Lainnya',
      cardCount: cards.length,
      totalClips,
      upToDateCount,
      needUpdateCount,
      needDownloadCount,
      localBytes,
      estimatedMissingBytes: estimateBytesForClips(actionableClips, diff),
      actionableClips,
      localClipKeys,
    });
  }

  return stats.sort((a, b) => {
    if (b.needUpdateCount !== a.needUpdateCount) {
      return b.needUpdateCount - a.needUpdateCount;
    }
    return a.categoryName.localeCompare(b.categoryName);
  });
}

function buildPackFromCards(
  id: SmartPackSummary['id'],
  title: string,
  subtitle: string,
  cards: Flashcard[],
  clipsByCard: Map<string, ClipDiffItem[]>,
  diff: AudioDiffSummary
): SmartPackSummary {
  let totalClips = 0;
  let upToDateCount = 0;
  const actionableClips: ClipDiffItem[] = [];
  const seenCardIds = new Set<string>();

  for (const card of cards) {
    const cardId = card._id ?? '';
    if (!cardId || seenCardIds.has(cardId)) continue;
    seenCardIds.add(cardId);
    const clips = clipsByCard.get(cardId);
    if (!clips) continue;

    for (const clip of clips) {
      if (clip.status === AUDIO_CLIP_SYNC_STATUS.NEED_DELETE) continue;
      totalClips += 1;
      if (clip.status === AUDIO_CLIP_SYNC_STATUS.UP_TO_DATE) {
        upToDateCount += 1;
      } else {
        actionableClips.push(clip);
      }
    }
  }

  return {
    id,
    title,
    subtitle,
    cardCount: seenCardIds.size,
    totalClips,
    upToDateCount,
    actionableClips,
    estimatedDownloadBytes: estimateBytesForClips(actionableClips, diff),
  };
}

/**
 * Build smart ready-to-commute offline download packs using Anki SSOT filters.
 */
export function computeSmartPacks(
  flashcards: Flashcard[],
  diff: AudioDiffSummary
): SmartPackSummary[] {
  const clipsByCard = groupDiffItemsByCardId(diff);

  const dueCards = filterCommuteCards(
    flashcards,
    COMMUTE_CARD_FILTER.DUE_TODAY,
    'all'
  );
  const hardCards = filterCommuteCards(
    flashcards,
    COMMUTE_CARD_FILTER.HARD_AND_RETRY,
    'all'
  );
  const newCards = filterCommuteCards(
    flashcards,
    COMMUTE_CARD_FILTER.NEW_ONLY,
    'all'
  ).slice(0, OFFLINE_DOWNLOAD_CONFIG.NEW_CARDS_PACK_LIMIT);

  const allActionable = [...diff.needUpdate, ...diff.needDownload];

  return [
    buildPackFromCards(
      SMART_PACK_ID.DUE_TODAY,
      'Siap Berangkat: Due Today',
      'Semua kartu jatuh tempo Anki hari ini — cepat & ringan',
      dueCards,
      clipsByCard,
      diff
    ),
    buildPackFromCards(
      SMART_PACK_ID.HARD_AND_RETRY,
      'Hard & Retry Cards',
      'Kartu sulit yang perlu pengulangan ekstra di jalan',
      hardCards,
      clipsByCard,
      diff
    ),
    buildPackFromCards(
      SMART_PACK_ID.NEW_CARDS_50,
      `${OFFLINE_DOWNLOAD_CONFIG.NEW_CARDS_PACK_LIMIT} Kartu Baru`,
      'Batch 50 kosakata baru berikutnya untuk commute',
      newCards,
      clipsByCard,
      diff
    ),
    {
      id: SMART_PACK_ID.ALL_AUDIO,
      title: 'Full Library (Semua Audio)',
      subtitle: 'Seluruh koleksi audio Neural untuk 100% offline',
      cardCount: new Set(
        Array.from(diff.byClipKey.values())
          .filter((c) => c.status !== AUDIO_CLIP_SYNC_STATUS.NEED_DELETE)
          .map((c) => c.cardId)
      ).size,
      totalClips: diff.totalRemoteClips,
      upToDateCount: diff.upToDateCount,
      actionableClips: allActionable,
      estimatedDownloadBytes: diff.estimatedRemainingBytes,
    },
  ];
}

/**
 * Build per-card diff rows (including orphan card IDs not found in current flashcards)
 * for the filterable/searchable Audio Inspector list.
 */
export function buildCardAudioDiffRows(
  flashcards: Flashcard[],
  diff: AudioDiffSummary
): CardAudioDiffRow[] {
  const clipsByCard = groupDiffItemsByCardId(diff);
  const flashcardMap = new Map<string, Flashcard>();
  for (const card of flashcards) {
    if (card._id) flashcardMap.set(card._id, card);
  }

  const rows: CardAudioDiffRow[] = [];

  for (const [cardId, clips] of clipsByCard.entries()) {
    const card = flashcardMap.get(cardId);
    let upToDateCount = 0;
    let needUpdateCount = 0;
    let needDownloadCount = 0;
    let needDeleteCount = 0;
    let localBytes = 0;

    for (const clip of clips) {
      localBytes += clip.localSizeBytes;
      if (clip.status === AUDIO_CLIP_SYNC_STATUS.UP_TO_DATE) upToDateCount += 1;
      else if (clip.status === AUDIO_CLIP_SYNC_STATUS.NEED_UPDATE)
        needUpdateCount += 1;
      else if (clip.status === AUDIO_CLIP_SYNC_STATUS.NEED_DOWNLOAD)
        needDownloadCount += 1;
      else if (clip.status === AUDIO_CLIP_SYNC_STATUS.NEED_DELETE)
        needDeleteCount += 1;
    }

    rows.push({
      cardId,
      title: card?.question ?? `Orphan Card (${cardId.slice(0, 8)}…)`,
      subtitle: card?.answer ?? 'Kartu sudah dihapus / tidak ada di deck aktif',
      isOrphanCard: !card,
      clips: [...clips].sort(
        (a, b) =>
          ORDERED_AUDIO_FIELDS.indexOf(a.field) -
          ORDERED_AUDIO_FIELDS.indexOf(b.field)
      ),
      upToDateCount,
      needUpdateCount,
      needDownloadCount,
      needDeleteCount,
      localBytes,
    });
  }

  // Prioritize Need Update -> Need Delete -> Need Download -> Up to Date
  return rows.sort((a, b) => {
    if (b.needUpdateCount !== a.needUpdateCount) {
      return b.needUpdateCount - a.needUpdateCount;
    }
    if (b.needDeleteCount !== a.needDeleteCount) {
      return b.needDeleteCount - a.needDeleteCount;
    }
    if (b.needDownloadCount !== a.needDownloadCount) {
      return b.needDownloadCount - a.needDownloadCount;
    }
    return a.title.localeCompare(b.title);
  });
}
