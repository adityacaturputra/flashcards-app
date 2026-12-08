---
name: coding-standards
description: >-
  Core engineering standards for all coding tasks in the flashcards Next.js/TypeScript
  repository (features, UI components, pages, hooks, utilities, bugfixes, refactors).
  Use whenever writing or modifying application code under src/.
---

# 💻 Coding Standards Skill

> [!IMPORTANT]
> **MANDATORY PREREQUISITE:** Sebelum menulis atau mengubah kode aplikasi di `src/`, **WAJIB baca dan patuhi [BESTPRACTICE.md](../../../BESTPRACTICE.md)**.

## Core Architectural Rules
1. **Strict File Shortness (< 120–150 Lines)**:
   - Setiap file komponen harus tetap pendek, fokus, dan mudah dibaca.
   - Begitu sebuah komponen menangani lebih dari satu concern visual (mis. kartu + tabel + aturan + control bar), **segera ekstrak** ke file terpisah di `src/components/molecules/` atau `src/components/atoms/`.
   - **Orchestrator Pattern**: Parent organism/page (< 100–120 baris) cukup mengimpor dan merangkai child components.
2. **Atomic Component Hierarchy**:
   - `src/components/atoms/`: Pure, dumb UI building blocks (`Button`, `Card`, `MarkdownViewer`).
   - `src/components/molecules/`: Komposisi atoms (`CategoryForm`, `MappingDetailModal`, `ConfusionPairCard`).
   - `src/components/organisms/`: Widget fitur lengkap (`MappingTable`, `MappingFlashcards`, `AlphabetExplorer`).
   - `src/app/`: Next.js App Router pages & API route handlers.
3. **Ergonomic Layout Hierarchy**:
   - Letakkan aksi utama (kartu interaktif, drill trainer, input inti) di bagian **atas** viewport.
   - Letakkan tabel referensi, cheat sheet, dan konvensi sekunder di bagian **bawah**.
4. **Container-Defensive Responsiveness (`compact` Pattern)**:
   - Jangan hanya bergantung pada viewport breakpoints (`hidden xl:inline`) di dalam sidebar sempit, popover, atau modal drawer.
   - Untuk multi-choice toggle & pill selector, sediakan prop `compact={true}` dengan `flex-1 min-w-0` agar tidak overflow horizontal.
5. **DRY & Single Source of Truth**:
   - Pure helper/parser/link builder → `src/utils/`; reusable state/side-effect → `src/hooks/`.
   - Gunakan satu kontrak deterministik (mis. `?source=local` via `API_ENDPOINTS` & `resolveDataSource`) — dilarang membuat rantai fallback spekulatif.
6. **Git Commit Policy**:
   - **DILARANG auto-commit** kode aplikasi (`src/app/`, `src/components/`, `src/hooks/`, `src/services/`, `src/utils/`). Biarkan unstaged untuk ditinjau user.

## CSS & Mobile Gotchas (Compounded)
- **Unlayered `button` rule in `src/app/globals.css`**: `globals.css` declares unlayered `button { display: inline-flex; align-items: center; justify-content: center; white-space: nowrap; text-align: center; }`. In Tailwind CSS v4, unlayered rules override utility classes like `flex-col`, `text-left`, `items-start`, or `whitespace-normal` on `<button>` elements. For card-like or multi-row `<button>` components, set explicit inline `style={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', textAlign: 'left', whiteSpace: 'normal' }}`.
- **Unlayered `.flex-col` rule in `src/app/globals.css` (line ~183)**: `globals.css` declares an unlayered `.flex-col` class, which in Tailwind CSS v4 overrides layered responsive utilities like `sm:flex-row` / `md:flex-row` (causing containers with `flex-col sm:flex-row sm:items-center` to stay vertical and center-aligned on desktop). Prefer `flex flex-wrap items-baseline justify-between` or CSS Grid (`grid grid-cols-1 sm:grid-cols-2`) instead of `flex-col sm:flex-row`.
- **Mobile `h1` override (`<= 480px`)**: `globals.css` enforces `@media (max-width: 480px) { h1 { font-size: 1.25rem !important; } }`. For compact sticky headers on 390–393px phones (e.g. iPhone 16) that share a row with action buttons + `DataSourceToggle`, use `!text-[15px] sm:!text-lg` and concise mobile labels (`sm:hidden` / `hidden sm:inline`) to prevent mid-word truncation.
