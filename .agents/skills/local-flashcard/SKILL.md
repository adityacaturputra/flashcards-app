---
name: local-flashcard
description: >-
  Create, enrich, and persist local English vocabulary/idiom/phrase flashcards in
  src/data/flashcards/flashcards.json with rich dynamicFields and category links.
  Use when the user asks to add words, phrases, or idioms to flashcards.
---

# Local Flashcard Workflow Skill

Follow the operational protocol in [FLASHCARD_WORKFLOW.md](references/FLASHCARD_WORKFLOW.md) and the Gold-Standard schema & category IDs in [FLASHCARD_RULES.md](../../../FLASHCARD_RULES.md):

1. **Immediate Lexical Coaching**: Deliver definition, IPA pronunciation, natural examples, and memory hooks immediately in chat.
2. **Search-First Deduplication**: Grep `src/data/flashcards/flashcards.json` first; enrich existing cards instead of duplicating.
3. **Pure Active Recall `question`**: Keep `question` clean (word/phrase only — no IPA, sublist, or part-of-speech spoilers; see `FLASHCARD_RULES.md`).
4. **Unshift to Index 0 (Unique `_id`)**: Always prepend new cards at index `0` of `flashcards.json` with a guaranteed-unique 24-char hex `_id` (verify it does not exist in `flashcards.json`, e.g., via `new mongoose.Types.ObjectId().toHexString()`).
5. **Gold-Standard `dynamicFields` & Categories**: Follow the required fields (`Part of Speech`, `Pronunciation (IPA)`, word family, collocations, Band 5 vs Band 8+ transformation, `Tips Mengingat`) and valid category `_id`s from `FLASHCARD_RULES.md` / `src/data/flashcards/categories.json`.
   - **Bilingual Collocations (Wajib)**: Setiap frasa di `Common Collocations` / `Kolokasi Emas IELTS` wajib menyertakan arti singkat bahasa Indonesia dalam tanda kurung tepat di belakang frasa Inggris, tanpa koma/kurung tambahan di dalam kurung — contoh: `bite-sized meat pieces (potongan daging seukuran gigitan), tender meat pieces (potongan daging empuk)` atau bullet `• conduct an analysis (melakukan analisis)`. Format ini otomatis dibaca dual-voice EN→ID oleh `/commute` dan dipisahkan rapi di UI Flashcards.
6. **MongoDB Sync (Required)**: After adding or updating a card in `flashcards.json`, immediately upsert the same document (with `ObjectId` for `_id` and `categories`, and `Date` for `nextReviewDate`) to the `flashcards` collection in MongoDB using `MONGODB_URI` from `.env.local` (never print or log the URI).
7. **Auto-Generate & Upload Commute Audio (Required)**: Immediately pre-generate Neural commute MP3s for the new card via `npm run commute:generate -- --ids=<id>` (see [commute-audio](../commute-audio/SKILL.md)), then upload `public/audio/commute/<id>/` and `public/audio/commute/manifest.json` to Cloudflare R2 bucket `flashcards-commute-audio` via `rclone copy` (using remote `r2:` from `~/.config/rclone/rclone.conf`, or `R2_*` env vars from `.env.local` without printing secrets).
8. **Commit Policy**: Follow `AGENTS.md` (pure data in `src/data/flashcards/` may be auto-committed; never auto-commit app code).
