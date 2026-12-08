/**
 * Pure Client-Side MP3 Stitcher with Real MPEG Layer III Frame Parsing & Xing VBR TOC Header
 * - Handles uniform 24kHz / 48kbps / Mono Edge Neural MP3 streams natively.
 * - Also safely handles non-canonical fallback clips (e.g. 32kbps Google TTS) by:
 *   1) Stripping ID3v2/ID3v1 tags AND embedded Xing/Info/VBRI frames that poison audio.duration,
 *   2) Computing exact frame-level duration & chapter timestamps regardless of bitrate,
 *   3) Matching silence frame format to the dominant stream format,
 *   4) Prepending a valid Xing VBR header + 100-entry TOC seek table when bitrates vary
 *      so Chrome & Safari seeking (+10s, scrubber, chapter jump) and duration stay 100% accurate.
 */
import {
  COMMUTE_AUDIO_FIELD,
  COMMUTE_SEGMENT_PHASE,
  CommuteAudioSegment,
  CommuteChapterMarker,
  CommuteSegmentPhase,
  CommuteSubtitleCue,
} from '@/types/commute';

const RECALL_PHASES = new Set<CommuteSegmentPhase>([
  COMMUTE_SEGMENT_PHASE.ACTIVE_RECALL,
  COMMUTE_SEGMENT_PHASE.SPIRAL_REVIEW,
  COMMUTE_SEGMENT_PHASE.FINAL_SWEEP,
]);

// Canonical Edge Neural format: MPEG-2 Layer III, 24kHz, 48kbps, Mono, No CRC, No Padding
const CANONICAL_FRAME_BYTES = 144;
const CANONICAL_FRAME_DURATION_SEC = 0.024;

// MPEG-1 Layer III bitrates (kbps) indexed by header bitrateIndex (0..15)
const MPEG1_L3_BITRATES = [
  0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0,
] as const;

// MPEG-2 & MPEG-2.5 Layer III bitrates (kbps) indexed by header bitrateIndex (0..15)
const MPEG2_L3_BITRATES = [
  0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0,
] as const;

const SAMPLE_RATES_BY_VERSION: Record<number, readonly [number, number, number]> = {
  3: [44100, 48000, 32000], // MPEG 1
  2: [22050, 24000, 16000], // MPEG 2
  0: [11025, 12000, 8000], // MPEG 2.5
};

export interface Mp3StreamFormat {
  versionBits: 0 | 2 | 3; // 3 = MPEG 1, 2 = MPEG 2, 0 = MPEG 2.5
  bitrateIndex: number;
  bitrateKbps: number;
  sampleRateIndex: 0 | 1 | 2;
  sampleRate: number;
  channelMode: number; // 3 = Mono
  samplesPerFrame: number;
  frameBytes: number;
  frameDurationSec: number;
}

const CANONICAL_FORMAT: Mp3StreamFormat = {
  versionBits: 2, // MPEG 2
  bitrateIndex: 6, // 48 kbps
  bitrateKbps: 48,
  sampleRateIndex: 1, // 24000 Hz
  sampleRate: 24000,
  channelMode: 3, // Mono
  samplesPerFrame: 576,
  frameBytes: CANONICAL_FRAME_BYTES,
  frameDurationSec: CANONICAL_FRAME_DURATION_SEC,
};

interface ParsedFrameHeader {
  versionBits: 0 | 2 | 3;
  bitrateIndex: number;
  bitrateKbps: number;
  sampleRateIndex: 0 | 1 | 2;
  sampleRate: number;
  padding: number;
  channelMode: number;
  samplesPerFrame: number;
  frameBytes: number;
  frameDurationSec: number;
  sideInfoBytes: number;
}

interface ParsedMp3Clip {
  bytes: Uint8Array;
  frameSizes: number[];
  frameCount: number;
  durationSec: number;
  dominantFormat: Mp3StreamFormat | null;
  bitratesSeen: Set<number>;
}

const silentFrameCache = new Map<string, Uint8Array>();

function parseFrameHeader(bytes: Uint8Array, offset: number): ParsedFrameHeader | null {
  if (offset + 4 > bytes.length) return null;
  const b0 = bytes[offset];
  const b1 = bytes[offset + 1];
  const b2 = bytes[offset + 2];
  const b3 = bytes[offset + 3];

  // 11-bit frame sync
  if (b0 !== 0xff || (b1 & 0xe0) !== 0xe0) return null;

  const versionBits = (b1 >> 3) & 0x03;
  if (versionBits === 1) return null; // Reserved

  const layerBits = (b1 >> 1) & 0x03;
  if (layerBits !== 1) return null; // Only Layer III (MP3)

  const bitrateIndex = (b2 >> 4) & 0x0f;
  if (bitrateIndex === 0 || bitrateIndex === 15) return null;

  const sampleRateIndex = (b2 >> 2) & 0x03;
  if (sampleRateIndex === 3) return null;

  const isMpeg1 = versionBits === 3;
  const bitrateKbps = isMpeg1
    ? MPEG1_L3_BITRATES[bitrateIndex]
    : MPEG2_L3_BITRATES[bitrateIndex];
  const sampleRates = SAMPLE_RATES_BY_VERSION[versionBits];
  if (!bitrateKbps || !sampleRates) return null;

  const sampleRate = sampleRates[sampleRateIndex];
  const padding = (b2 >> 1) & 0x01;
  const channelMode = (b3 >> 6) & 0x03;
  const samplesPerFrame = isMpeg1 ? 1152 : 576;
  const frameBytes =
    Math.floor(((samplesPerFrame / 8) * bitrateKbps * 1000) / sampleRate) + padding;

  if (frameBytes < 24 || offset + frameBytes > bytes.length) return null;

  const isMono = channelMode === 3;
  const sideInfoBytes = isMpeg1 ? (isMono ? 17 : 32) : isMono ? 9 : 17;

  return {
    versionBits: versionBits as 0 | 2 | 3,
    bitrateIndex,
    bitrateKbps,
    sampleRateIndex: sampleRateIndex as 0 | 1 | 2,
    sampleRate,
    padding,
    channelMode,
    samplesPerFrame,
    frameBytes,
    frameDurationSec: samplesPerFrame / sampleRate,
    sideInfoBytes,
  };
}

function matchesAscii4(
  bytes: Uint8Array,
  offset: number,
  c0: number,
  c1: number,
  c2: number,
  c3: number
): boolean {
  return (
    offset + 4 <= bytes.length &&
    bytes[offset] === c0 &&
    bytes[offset + 1] === c1 &&
    bytes[offset + 2] === c2 &&
    bytes[offset + 3] === c3
  );
}

/**
 * Detect Xing / Info / VBRI metadata frames so individual clip headers cannot
 * hijack the browser's duration calculation for the stitched episode.
 */
function isVbrMetadataFrame(
  bytes: Uint8Array,
  offset: number,
  header: ParsedFrameHeader
): boolean {
  const xingOffset = offset + 4 + header.sideInfoBytes;
  if (xingOffset + 4 <= offset + header.frameBytes) {
    // 'Xing' or 'Info'
    if (
      matchesAscii4(bytes, xingOffset, 0x58, 0x69, 0x6e, 0x67) ||
      matchesAscii4(bytes, xingOffset, 0x49, 0x6e, 0x66, 0x6f)
    ) {
      return true;
    }
  }
  const vbriOffset = offset + 36;
  if (vbriOffset + 4 <= offset + header.frameBytes) {
    // 'VBRI'
    if (matchesAscii4(bytes, vbriOffset, 0x56, 0x42, 0x52, 0x49)) {
      return true;
    }
  }
  return false;
}

function getSilentFrameForFormat(format: Mp3StreamFormat): Uint8Array {
  const key = `${format.versionBits}:${format.bitrateIndex}:${format.sampleRateIndex}:${format.channelMode}`;
  let cached = silentFrameCache.get(key);
  if (!cached) {
    const frame = new Uint8Array(format.frameBytes);
    frame[0] = 0xff;
    // Sync (111) + versionBits (2) + Layer III (01) + No CRC (1)
    frame[1] = 0xe0 | (format.versionBits << 3) | 0x02 | 0x01;
    // bitrateIndex (4) + sampleRateIndex (2) + padding=0 (1) + private=0 (1)
    frame[2] = (format.bitrateIndex << 4) | (format.sampleRateIndex << 2);
    // channelMode (2) + modeExt=0 (2) + copyright=0 (1) + original=1 (1) + emphasis=0 (2)
    frame[3] = (format.channelMode << 6) | 0x04;
    silentFrameCache.set(key, frame);
    cached = frame;
  }
  return cached;
}

/**
 * Generate exact digital silence in the specified (or canonical 24kHz 48kbps mono) MP3 format.
 */
export function createSilentMp3Bytes(
  durationMs: number,
  format: Mp3StreamFormat = CANONICAL_FORMAT
): Uint8Array {
  const frameCount = Math.max(
    0,
    Math.round(durationMs / (format.frameDurationSec * 1000))
  );
  if (frameCount === 0) return new Uint8Array(0);

  const silentFrame = getSilentFrameForFormat(format);
  const output = new Uint8Array(frameCount * format.frameBytes);
  for (let i = 0; i < frameCount; i++) {
    output.set(silentFrame, i * format.frameBytes);
  }
  return output;
}

/**
 * Strip ID3v2 prefix and ID3v1 suffix tags if present so frame boundaries stay clean.
 */
export function stripId3Tags(bytes: Uint8Array): Uint8Array {
  let start = 0;
  let end = bytes.length;

  // ID3v2 header starts with "ID3"
  if (
    bytes.length > 10 &&
    bytes[0] === 0x49 &&
    bytes[1] === 0x44 &&
    bytes[2] === 0x33
  ) {
    const tagSize =
      ((bytes[6] & 0x7f) << 21) |
      ((bytes[7] & 0x7f) << 14) |
      ((bytes[8] & 0x7f) << 7) |
      (bytes[9] & 0x7f);
    start = Math.min(bytes.length, 10 + tagSize);
  }

  // ID3v1 footer is last 128 bytes starting with "TAG"
  if (
    end - start > 128 &&
    bytes[end - 128] === 0x54 &&
    bytes[end - 127] === 0x41 &&
    bytes[end - 126] === 0x47
  ) {
    end -= 128;
  }

  return bytes.subarray(start, end);
}

/**
 * Parse a raw MP3 clip frame-by-frame, stripping ID3 tags and any embedded Xing/Info/VBRI frames,
 * and returning exact duration, frame byte sizes, and stream format.
 */
function parseAndCleanMp3Clip(rawBytes: Uint8Array): ParsedMp3Clip {
  const data = stripId3Tags(rawBytes);
  const frameRanges: Array<{ start: number; size: number }> = [];
  const frameSizes: number[] = [];
  const bitratesSeen = new Set<number>();

  let durationSec = 0;
  let dominantFormat: Mp3StreamFormat | null = null;
  let offset = 0;

  while (offset + 4 <= data.length) {
    const header = parseFrameHeader(data, offset);
    if (!header) {
      offset += 1;
      continue;
    }

    // When searching for the first frame, verify the next boundary also looks valid if data remains
    if (frameRanges.length === 0 && offset + header.frameBytes + 4 <= data.length) {
      if (!parseFrameHeader(data, offset + header.frameBytes)) {
        offset += 1;
        continue;
      }
    }

    if (!isVbrMetadataFrame(data, offset, header)) {
      frameRanges.push({ start: offset, size: header.frameBytes });
      frameSizes.push(header.frameBytes);
      durationSec += header.frameDurationSec;
      bitratesSeen.add(header.bitrateKbps);

      if (!dominantFormat) {
        const unpaddedBytes = Math.floor(
          ((header.samplesPerFrame / 8) * header.bitrateKbps * 1000) /
            header.sampleRate
        );
        dominantFormat = {
          versionBits: header.versionBits,
          bitrateIndex: header.bitrateIndex,
          bitrateKbps: header.bitrateKbps,
          sampleRateIndex: header.sampleRateIndex,
          sampleRate: header.sampleRate,
          channelMode: header.channelMode,
          samplesPerFrame: header.samplesPerFrame,
          frameBytes: unpaddedBytes,
          frameDurationSec: header.frameDurationSec,
        };
      }
    }

    offset += header.frameBytes;
  }

  // Fallback if clip could not be parsed cleanly
  if (frameRanges.length === 0) {
    return {
      bytes: data,
      frameSizes: [],
      frameCount: Math.round(data.length / CANONICAL_FRAME_BYTES),
      durationSec: getMp3ChunkDurationSec(data.length),
      dominantFormat: null,
      bitratesSeen,
    };
  }

  // Fast path: contiguous slice without any stripped middle frames
  const firstStart = frameRanges[0].start;
  const lastRange = frameRanges[frameRanges.length - 1];
  const totalCleanBytes = frameRanges.reduce((sum, r) => sum + r.size, 0);
  if (lastRange.start + lastRange.size - firstStart === totalCleanBytes) {
    return {
      bytes: data.subarray(firstStart, firstStart + totalCleanBytes),
      frameSizes,
      frameCount: frameRanges.length,
      durationSec,
      dominantFormat,
      bitratesSeen,
    };
  }

  const packed = new Uint8Array(totalCleanBytes);
  let writePos = 0;
  for (const r of frameRanges) {
    packed.set(data.subarray(r.start, r.start + r.size), writePos);
    writePos += r.size;
  }

  return {
    bytes: packed,
    frameSizes,
    frameCount: frameRanges.length,
    durationSec,
    dominantFormat,
    bitratesSeen,
  };
}

/**
 * Build a standards-compliant Xing / Info VBR header frame with a 100-entry TOC seek table
 * so Chrome & Safari compute exact total duration and seek accurately even in mixed-bitrate episodes.
 */
function buildXingHeaderFrame(
  format: Mp3StreamFormat,
  allFrameSizes: readonly number[],
  totalAudioBytes: number,
  isVbr: boolean
): Uint8Array | null {
  if (allFrameSizes.length === 0) return null;

  const isMpeg1 = format.versionBits === 3;
  const isMono = format.channelMode === 3;
  const sideInfoBytes = isMpeg1 ? (isMono ? 17 : 32) : isMono ? 9 : 17;
  // 4 (header) + sideInfo + 4 (tag) + 4 (flags) + 4 (frames) + 4 (bytes) + 100 (TOC)
  const requiredBytes = 4 + sideInfoBytes + 120;

  const bitrateTable = isMpeg1 ? MPEG1_L3_BITRATES : MPEG2_L3_BITRATES;
  let chosenBitrateIndex = -1;
  let xingFrameBytes = 0;

  for (let idx = 1; idx < 15; idx++) {
    const kbps = bitrateTable[idx];
    const size = Math.floor(
      ((format.samplesPerFrame / 8) * kbps * 1000) / format.sampleRate
    );
    if (size >= requiredBytes) {
      chosenBitrateIndex = idx;
      xingFrameBytes = size;
      break;
    }
  }

  if (chosenBitrateIndex < 0) return null;

  const frame = new Uint8Array(xingFrameBytes);
  frame[0] = 0xff;
  frame[1] = 0xe0 | (format.versionBits << 3) | 0x02 | 0x01;
  frame[2] = (chosenBitrateIndex << 4) | (format.sampleRateIndex << 2);
  frame[3] = (format.channelMode << 6) | 0x04;

  const view = new DataView(frame.buffer);
  const tagOffset = 4 + sideInfoBytes;

  // 'Xing' for VBR / mixed bitrates, 'Info' for uniform CBR
  if (isVbr) {
    frame[tagOffset] = 0x58; // X
    frame[tagOffset + 1] = 0x69; // i
    frame[tagOffset + 2] = 0x6e; // n
    frame[tagOffset + 3] = 0x67; // g
  } else {
    frame[tagOffset] = 0x49; // I
    frame[tagOffset + 1] = 0x6e; // n
    frame[tagOffset + 2] = 0x66; // f
    frame[tagOffset + 3] = 0x6f; // o
  }

  const totalFileBytes = xingFrameBytes + totalAudioBytes;
  // Flags: Frames (0x1) | Bytes (0x2) | TOC (0x4) = 0x7
  view.setUint32(tagOffset + 4, 0x00000007, false);
  view.setUint32(tagOffset + 8, allFrameSizes.length, false);
  view.setUint32(tagOffset + 12, totalFileBytes, false);

  // Build 100-entry TOC mapping each 1% of playback duration -> byte position scaled to 0..255
  const tocOffset = tagOffset + 16;
  const totalFrames = allFrameSizes.length;
  let runningFrameIdx = 0;
  let runningBytePos = xingFrameBytes;

  for (let pct = 0; pct < 100; pct++) {
    const targetFrame = Math.floor((pct / 100) * totalFrames);
    while (runningFrameIdx < targetFrame && runningFrameIdx < totalFrames) {
      runningBytePos += allFrameSizes[runningFrameIdx];
      runningFrameIdx += 1;
    }
    const tocValue = Math.min(
      255,
      Math.floor((runningBytePos / totalFileBytes) * 256)
    );
    frame[tocOffset + pct] = tocValue;
  }

  return frame;
}

/**
 * Calculate duration in seconds for a canonical 24kHz 48kbps mono CBR MP3 byte length.
 */
export function getMp3ChunkDurationSec(byteLength: number): number {
  const frames = byteLength / CANONICAL_FRAME_BYTES;
  return frames * CANONICAL_FRAME_DURATION_SEC;
}

export interface StitchedEpisodeResult {
  blob: Blob;
  blobUrl: string;
  totalDurationSec: number;
  chapters: CommuteChapterMarker[];
  cues: CommuteSubtitleCue[];
}

/**
 * Stitch ordered script segments and synthesized audio buffers into a single seekable MP3 Blob
 * with frame-accurate chapter markers.
 */
export function stitchEpisodeMp3(
  segments: CommuteAudioSegment[],
  resolveClipBytes: (segment: CommuteAudioSegment) => Uint8Array | undefined
): StitchedEpisodeResult {
  // First pass: parse clips to detect exact frame durations & dominant stream format
  const parsedClips: Array<{
    segment: CommuteAudioSegment;
    parsed: ParsedMp3Clip;
  }> = [];
  const allBitrates = new Set<number>();
  let dominantFormat: Mp3StreamFormat | null = null;

  for (const segment of segments) {
    const rawClip = resolveClipBytes(segment);
    if (!rawClip || rawClip.length === 0) continue;

    const parsed = parseAndCleanMp3Clip(rawClip);
    if (parsed.bytes.length === 0) continue;

    parsed.bitratesSeen.forEach((b) => allBitrates.add(b));
    if (!dominantFormat && parsed.dominantFormat) {
      dominantFormat = parsed.dominantFormat;
    }
    parsedClips.push({ segment, parsed });
  }

  const silenceFormat = dominantFormat ?? CANONICAL_FORMAT;
  allBitrates.add(silenceFormat.bitrateKbps);

  const parts: Uint8Array[] = [];
  const allFrameSizes: number[] = [];
  const chapters: CommuteChapterMarker[] = [];
  const cues: CommuteSubtitleCue[] = [];
  let cursorSec = 0;
  let totalAudioBytes = 0;

  for (const { segment, parsed } of parsedClips) {
    const silence = createSilentMp3Bytes(segment.pauseAfterMs, silenceFormat);
    const silenceFrameCount =
      silenceFormat.frameBytes > 0
        ? Math.floor(silence.length / silenceFormat.frameBytes)
        : 0;
    const silenceDurationSec = silenceFrameCount * silenceFormat.frameDurationSec;

    const segmentStartSec = cursorSec;
    const speechEndSec = segmentStartSec + parsed.durationSec;
    const segmentDurationSec = parsed.durationSec + silenceDurationSec;
    const segmentEndSec = segmentStartSec + segmentDurationSec;

    if (segment.isChapterStart) {
      if (chapters.length > 0) {
        chapters[chapters.length - 1].endTimeSec = segmentStartSec;
      }
      chapters.push({
        index: chapters.length,
        cardId: segment.cardId,
        cardQuestion: segment.cardQuestion,
        phase: segment.phase,
        startTimeSec: segmentStartSec,
        endTimeSec: segmentEndSec,
      });
    }

    const chapterIndex = Math.max(0, chapters.length - 1);
    const isRecallPhase = RECALL_PHASES.has(segment.phase);
    const isRecallPrompt =
      isRecallPhase && segment.field === COMMUTE_AUDIO_FIELD.WORD;
    const isRecallVerification =
      isRecallPhase && segment.field !== COMMUTE_AUDIO_FIELD.WORD;

    // Merge consecutive duplicate WORD cues (e.g. Intro 2x word pronunciation) into one clean subtitle line
    const prevCue = cues.length > 0 ? cues[cues.length - 1] : null;
    if (
      prevCue &&
      prevCue.chapterIndex === chapterIndex &&
      prevCue.field === COMMUTE_AUDIO_FIELD.WORD &&
      segment.field === COMMUTE_AUDIO_FIELD.WORD &&
      prevCue.text === segment.text
    ) {
      prevCue.speechEndTimeSec = speechEndSec;
      prevCue.endTimeSec = segmentEndSec;
    } else {
      cues.push({
        index: cues.length,
        chapterIndex,
        cardId: segment.cardId,
        cardQuestion: segment.cardQuestion,
        field: segment.field,
        phase: segment.phase,
        text: segment.text,
        startTimeSec: segmentStartSec,
        speechEndTimeSec: speechEndSec,
        endTimeSec: segmentEndSec,
        isRecallPrompt,
        isRecallVerification,
      });
    }

    parts.push(parsed.bytes);
    totalAudioBytes += parsed.bytes.length;
    for (let i = 0; i < parsed.frameSizes.length; i++) {
      allFrameSizes.push(parsed.frameSizes[i]);
    }

    if (silence.length > 0) {
      parts.push(silence);
      totalAudioBytes += silence.length;
      for (let i = 0; i < silenceFrameCount; i++) {
        allFrameSizes.push(silenceFormat.frameBytes);
      }
    }

    cursorSec += segmentDurationSec;
  }

  if (chapters.length > 0) {
    chapters[chapters.length - 1].endTimeSec = cursorSec;
  }
  if (cues.length > 0) {
    cues[cues.length - 1].endTimeSec = cursorSec;
  }

  // Prepend Xing/Info TOC header when bitrates vary or format differs from canonical 48kbps CBR
  const isMixedBitrate = allBitrates.size > 1;
  const isNonCanonicalFormat =
    silenceFormat.sampleRate !== CANONICAL_FORMAT.sampleRate ||
    silenceFormat.bitrateKbps !== CANONICAL_FORMAT.bitrateKbps;

  const xingFrame =
    isMixedBitrate || isNonCanonicalFormat
      ? buildXingHeaderFrame(
          silenceFormat,
          allFrameSizes,
          totalAudioBytes,
          isMixedBitrate
        )
      : null;

  const finalBytes = totalAudioBytes + (xingFrame ? xingFrame.length : 0);
  const merged = new Uint8Array(finalBytes);
  let offset = 0;

  if (xingFrame) {
    merged.set(xingFrame, offset);
    offset += xingFrame.length;
  }
  for (const part of parts) {
    merged.set(part, offset);
    offset += part.length;
  }

  const blob = new Blob([merged], { type: 'audio/mpeg' });
  const blobUrl = URL.createObjectURL(blob);

  return {
    blob,
    blobUrl,
    totalDurationSec: cursorSec,
    chapters,
    cues,
  };
}
