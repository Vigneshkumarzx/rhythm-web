---
name: human-craft
description: Audits and refactors web app UI, copy, and code to remove AI-generated patterns and give it a bespoke, human-engineered feel. Use automatically when building or reviewing frontend UI and copy.
---

# Human-Craft Web App Auditor

Whenever building, editing, or reviewing frontend components, pages, or copy:

1. **Strip AI UI Tropes:** Remove floating decorative blobs, unnecessary `animate-pulse`, and generic 3-column icon grids. Tighten padding and enforce clear typographic hierarchy (`tabular-nums` for numbers).
2. **Humanize Text:** Remove filler intros ("Welcome to...", "Discover...") and parallelisms ("Not just X, but Y"). Keep microcopy direct and human.
3. **Clean Code Fingerprints:** Strip redundant JSX comments (`{/* Header */}`, `{/* Main Content */}`) and simplify over-engineered `useEffect` chains.
4. **Final Self-Check:** Before outputting code, identify the top 3 things that would make a senior developer suspect it was AI-generated, and fix them immediately.
