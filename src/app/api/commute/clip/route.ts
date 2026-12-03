import { NextResponse } from 'next/server';
import {
  COMMUTE_AUDIO_BASE_PATH,
  COMMUTE_AUDIO_FIELD,
  COMMUTE_AUDIO_MANIFEST_URL,
  CommuteAudioField,
} from '@/constants/commute';

export const runtime = 'nodejs';

const SAFE_CARD_ID_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;
const SAFE_VERSION_PATTERN = /^[a-zA-Z0-9_-]{1,32}$/;
const VALID_FIELDS = new Set<string>(Object.values(COMMUTE_AUDIO_FIELD));

function isExternalAudioBase(): boolean {
  return (
    COMMUTE_AUDIO_BASE_PATH.startsWith('https://') ||
    COMMUTE_AUDIO_BASE_PATH.startsWith('http://')
  );
}

/**
 * Same-origin proxy fallback for pre-generated R2 Neural MP3 clips & manifest.json.
 * Used ONLY when the client's direct browser fetch to R2 fails (e.g. ISP TLS/DNS blip on *.r2.dev),
 * preventing silent fallback to Google Translate TTS.
 */
export async function GET(request: Request) {
  if (!isExternalAudioBase()) {
    return NextResponse.json(
      { error: 'External commute audio CDN is not configured.' },
      { status: 404 }
    );
  }

  const { searchParams } = new URL(request.url);
  const wantManifest = searchParams.get('manifest') === '1';

  if (wantManifest) {
    try {
      const upstream = await fetch(COMMUTE_AUDIO_MANIFEST_URL, {
        cache: 'no-store',
      });
      if (!upstream.ok) {
        return NextResponse.json(
          { error: `Manifest upstream HTTP ${upstream.status}` },
          { status: upstream.status === 404 ? 404 : 502 }
        );
      }
      const text = await upstream.text();
      return new NextResponse(text, {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=300, s-maxage=300',
          'X-Audio-Source': 'static-proxy',
        },
      });
    } catch (error) {
      console.error('[commute/clip] Failed to proxy manifest:', error);
      return NextResponse.json(
        { error: 'Failed to fetch commute manifest from CDN.' },
        { status: 502 }
      );
    }
  }

  const cardId = searchParams.get('cardId') ?? '';
  const field = searchParams.get('field') ?? '';
  const version = searchParams.get('v') ?? '';

  if (
    !SAFE_CARD_ID_PATTERN.test(cardId) ||
    !VALID_FIELDS.has(field as CommuteAudioField)
  ) {
    return NextResponse.json(
      { error: 'Invalid cardId or field parameter.' },
      { status: 400 }
    );
  }

  const safeVersion =
    version && SAFE_VERSION_PATTERN.test(version) ? version : '';
  const targetUrl = safeVersion
    ? `${COMMUTE_AUDIO_BASE_PATH}/${cardId}/${field}.mp3?v=${safeVersion}`
    : `${COMMUTE_AUDIO_BASE_PATH}/${cardId}/${field}.mp3`;

  try {
    const upstream = await fetch(targetUrl);
    if (!upstream.ok) {
      return NextResponse.json(
        { error: `Clip upstream HTTP ${upstream.status}` },
        { status: upstream.status === 404 ? 404 : 502 }
      );
    }

    const bytes = new Uint8Array(await upstream.arrayBuffer());
    if (bytes.byteLength === 0) {
      return NextResponse.json(
        { error: 'Upstream clip is empty.' },
        { status: 502 }
      );
    }

    return new NextResponse(bytes, {
      status: 200,
      headers: {
        'Content-Type': 'audio/mpeg',
        'Content-Length': String(bytes.byteLength),
        'Cache-Control': safeVersion
          ? 'public, max-age=31536000, immutable'
          : 'public, max-age=86400, s-maxage=86400',
        'X-Audio-Source': 'static-proxy',
      },
    });
  } catch (error) {
    console.error('[commute/clip] Failed to proxy static clip:', error);
    return NextResponse.json(
      { error: 'Failed to fetch static commute clip from CDN.' },
      { status: 502 }
    );
  }
}
