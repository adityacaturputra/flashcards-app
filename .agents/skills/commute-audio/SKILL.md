---
name: commute-audio
description: >-
  Pre-generate, broadcast-master, and maintain Natural Human-Like Tri-Voice Duet
  Microsoft Neural MP3 audio clips for /commute AND Flashcards/Anki/Quiz playback
  under public/audio/commute/{cardId}/. Use when generating commute audio, tuning
  pacing/voices/FFmpeg mastering, or debugging Neural MP3 playback across the app.
---

# Commute & App-Wide Natural Audio Skill

Follow the full operational guide in [COMMUTE_AUDIO_WORKFLOW.md](references/COMMUTE_AUDIO_WORKFLOW.md) and `other-english-materials/AUDIOBOOK_RULES.md`.

## 1. Natural Tri-Voice Duet & Pacing Contract (`natural-v3`)
- **EN Vocab (`word.mp3`)**: `en-US-BrianNeural` (`rate: -14%`, `pitch: +0Hz`)
- **EN+ID Bilingual Collocations (`collocations.mp3`, `collocations-v4-bilingual`)**: Setiap frasa `english phrase (arti singkat Indonesia)` dipisah otomatis → EN (`en-US-BrianNeural`, `rate: -16%`) → jeda `450ms` → ID (`id-ID-ArdiNeural`, `rate: -12%`) → jeda `950ms` antar-frasa. Jika frasa tanpa `(arti)`, jatuh ke EN-only (`collocations-v3`).
- **ID Direct Meaning, Description & Tips (`answer.mp3`, `meaning.mp3`, `tips.mp3`)**: `id-ID-ArdiNeural` (`rate: -12%`, `pitch: +0Hz`), **clause chunking** + **jeda napas `550ms`**.
  - **`answer.mp3` (Arti Langsung)** mengekstrak terjemahan singkat langsung dari `card.answer` (atau `card.question` untuk kartu V1/V2/V3 terbalik) — diputar pertama di Intro/Podcast & dipakai untuk verifikasi cepat di fase Active Recall / Spiral Review.
  - **`meaning.mp3` (Deskripsi / Definisi)** menyimpan `dynamicFields["Arti Utama / Definisi"]` (non-breaking terhadap klip R2 yang sudah ada).
- **EN Example (`example.mp3`)**: `en-US-AvaMultilingualNeural` (`rate: -14%`, `pitch: +0Hz`), **clause chunking** + **jeda napas `550ms`**.
- **Silences**: `550ms` inter-clause breathing pause, `900ms` inter-speaker turn, `950ms` inter-collocation phrase pause, `1200ms` shadowing pause, `3500–4000ms` Active Recall pause.
- **Broadcast Mastering (FFmpeg Auto-Detect)**:
  - Otomatis aktif jika `ffmpeg` tersedia (`--master` untuk wajib, `--no-master` untuk lewati): `highpass=80` → Warmth EQ (`+3dB @ 160Hz`, `-1.5dB @ 400Hz`, `+1.5dB @ 3.5kHz`) → De-Esser (`-2.5dB @ 7kHz`) → Compressor → subtle studio room `aecho=0.8:0.88:18:0.08` → `loudnorm=-16 LUFS`.
  - **Wajib Format Seragam**: `-ar 24000 -b:a 48k -ac 1 -c:a libmp3lame -write_xing 0 -id3v2_version 0` agar tetap `24kHz / 48kbps / Mono` CBR MPEG-2 Layer III (`144 bytes / 24ms` per frame, `bytes % 144 === 0`) dan 100% kompatibel dengan `src/utils/mp3Stitcher.ts`.

## 2. Authoring & Clause/Collocations Rules (Compound Engineering)
- **Collocations (`Common Collocations` / `Kolokasi Emas IELTS`)**:
  - ✅ Pisahkan antar-kolokasi dengan koma `,`, titik koma `;`, newline `\n`, atau bullet `•` (`pursue higher education, pursue a career`).
  - ❌ Jangan menaruh koma di tengah satu frasa kolokasi tunggal karena akan terpecah menjadi 2 klip terpisah.
- **Natural Clause Chunking (`meaning`, `example`, `tips`)**:
  - `scripts/generate-commute-audio.mjs` memecah teks panjang pada batas kalimat (`. ! ?`), `;`, atau koma/dash pada kalimat > 8 kata (min. 4 kata per sisi) lalu menyisipkan silent MP3 frames `550ms` sebelum Broadcast Mastering.
  - **Pronunciation-Safe Indonesian**: Sanitasi otomatis `nggak`/`gak` → `tidak`, `mendadak` → `tiba-tiba`, dan cegah `...` tepat setelah 1 kata pendek (`Tenang...` → `Tenang,`).
- **App-Wide Neural MP3-First Playback (Flashcards / Anki / Quiz / Mapping)**:
  - `src/utils/neuralAudioCache.ts` memuat `/audio/commute/manifest.json` 1x per sesi.
  - `useSpeechPlayback({ cardId })` otomatis memakai urutan: **1) Static mastered MP3** (`/audio/commute/{cardId}/{field}.mp3` untuk aksen US) → **2) Dynamic `/api/commute/tts`** (di-cache di memori) → **3) Web Speech API** (fallback offline).
  - Saat menambah komponen kartu baru yang memakai `useSpeechPlayback`, selalu teruskan `cardId` (atau `overrideCardId` di `getAudioButtonProps`) agar langsung mendapat suara Neural statis.

## 3. Checksum-Aware Mac Generation Commands
```bash
# Preview up-to-date vs stale/missing clips (no TTS calls)
npm run commute:generate -- --all --dry-run

# Staged test on 5 sample cards first (always verify audio & size before --all)
npm run commute:generate -- --ids=<id1>,<id2>,<id3>,<id4>,<id5> --force

# Generate/update ALL flashcards (SHA-256 checksum natural-v3|mastered|..., checkpoints every 50 clips)
npm run commute:generate -- --all

# Specific newly-added card IDs (auto-mastered if ffmpeg exists)
npm run commute:generate -- --ids=<cardId1>,<cardId2>

# Next 40 New cards / Hard & Retry cards
npm run commute:generate -- --limit=40 --filter=new
npm run commute:generate -- --limit=50 --filter=hard

# Opt out of FFmpeg mastering (raw Edge TTS only)
npm run commute:generate -- --ids=<cardId1> --no-master
```

## 4. Verification & Hygiene
- **TLS & Network Resilience**: `package.json` runs `node --use-system-ca scripts/generate-commute-audio.mjs` (prevents `UNABLE_TO_VERIFY_LEAF_SIGNATURE` on macOS/Node 24+), with 5x exponential retry backoff on transient `ENOTFOUND`/WebSocket drops, graceful `SIGINT`/`SIGTERM` manifest checkpointing, and up to 2 automatic recovery passes for failed clips.
- **Bilingual Collocations Throughput (`collocations-v4-bilingual`)**: `synthesizeBilingualCollocationsToFile` mensintesis pasangan EN+ID per kartu secara paralel (`Promise.all`) sambil menjaga urutan frame & checksum identik — gunakan `--concurrency=6` (~85 klip/menit, `0` error) agar tidak terkena throttling WebSocket Edge TTS.
- Always verify `Failed=0`, `Mastering=ON` (when `ffmpeg` installed), exact frame alignment (`bytes % 144 === 0`), and folder size (`du -sh public/audio/commute`, target ~180–220 MB total).
- Never auto-commit application code (`src/` or `scripts/`); generated audio assets & `manifest.json` may be committed when requested.
  - **Sejak commit `ab5042bd`** `public/audio/commute/` sudah *gitignored* dan di-host di Cloudflare R2 — **jangan** commit ulang 868 MB aset; upload lewat R2 saja.

## 5. Deployment Gotchas (Compounded — baca sebelum debug "suara jadi robotik")

1. **Fallback `GoogleFreeTtsProvider` = literal Google Translate.** Chain di [`src/services/tts/TtsProviderFactory.ts`](../../../src/services/tts/TtsProviderFactory.ts) berakhir di `translate.google.com/translate_tts`. Cek header `X-TTS-Provider` pada response `/api/commute/tts`.
   - **Compounded Fix (3 Des 2026):**
     - `*.r2.dev` bisa terkena **intermittent TLS/DNS error (`net::ERR_CERT_COMMON_NAME_INVALID`)** di jaringan ISP tertentu (Indonesia/mobile), DAN `manifest.json` (~717 KB) sempat bisa kalah balapan jika user klik Generate sebelum selesai dimuat — keduanya dulu diam-diam memicu fallback penuh ke Google TTS.
     - Kini [`src/utils/neuralAudioCache.ts`](../../../src/utils/neuralAudioCache.ts) + [`src/hooks/useCommuteEpisodeGenerator.ts`](../../../src/hooks/useCommuteEpisodeGenerator.ts) **wajib `await loadCommuteManifest()`** sebelum merangkai klip, melakukan **retry direct CDN**, lalu jatuh ke **same-origin proxy [`/api/commute/clip`](../../../src/app/api/commute/clip/route.ts)** (tetap 100% Neural MP3 dari R2!) sebelum pernah menyentuh `/api/commute/tts`. Cache failed `manifestPromise` tidak lagi diracuni permanen, dan fallback dinamis tidak lagi disimpan di key `static::`.
     - Jika memang ada kartu baru yang belum pre-generated dan jatuh ke Google TTS, `CommuteEpisode.audioSources.googleFallback` menampilkan peringatan transparan di UI player.
2. **`NEXT_PUBLIC_*` di-inline saat build.** Menambah env di dashboard Vercel tanpa **redeploy** tidak berefek. Set untuk **Production dan Preview**.
3. **Bucket public ≠ CORS aktif.** Stitcher memakai `fetch().arrayBuffer()`, bukan `<audio src>`, jadi R2 wajib mengirim `Access-Control-Allow-Origin`. Tanpa CORS: klip bisa diputar manual di browser tapi episode tetap memakai voice cadangan / proxy.
4. **Real MPEG Frame Parsing + Xing TOC Seek Table (3 Des 2026):** [`src/utils/mp3Stitcher.ts`](../../../src/utils/mp3Stitcher.ts) kini mem-parse header MPEG Layer III frame-demi-frame, membuang frame `Xing`/`Info`/`VBRI` per-klip (yang sebelumnya meracuni `audio.duration` menjadi durasi 1 klip pertama dan memblokir tombol `+10s`/scrubber), menyelaraskan format frame hening ke bitrate dominan, serta menyisipkan **Xing/Info header + 100-entry TOC seek table** untuk stream mixed-bitrate / non-48kbps (mis. Google 32kbps) agar durasi, chapter title, dan seeking Chrome/Safari tetap 100% akurat.
5. **Player Resilience (3 Des 2026):** [`src/hooks/useCommuteAudioPlayer.ts`](../../../src/hooks/useCommuteAudioPlayer.ts) kini mendengarkan `durationchange` & `seeked`, menyetel `preservesPitch = true` + re-apply `playbackRate` pada `play`/`playing`, melakukan resync pada `visibilitychange`/`pageshow` (saat kembali dari Google Maps), serta menyinkronkan `navigator.mediaSession.setPositionState`.
6. **Anki Parity (`Due Today (Anki)`):** [`src/utils/commuteScriptBuilder.ts`](../../../src/utils/commuteScriptBuilder.ts) & [`src/utils/commuteBatch.ts`](../../../src/utils/commuteBatch.ts) wajib memakai `getSortedAnkiDueCards` / `isCardDue` / `isCardNew` dari [`src/utils/ankiAlgorithm.ts`](../../../src/utils/ankiAlgorithm.ts) (Single Source of Truth dengan Home `/`) — jangan pernah filter manual `nextReviewDate <= Date.now()` tanpa mengecualikan kartu `New` atau tanpa sorting most-overdue-first.
7. **Debug cepat:** `curl -s -o /dev/null -w '%{http_code}' https://<domain>/api/commute/clip?manifest=1` untuk cek proxy R2, dan cek `X-TTS-Provider` pada `/api/commute/tts`.


