# Content Maintenance

The reviewed, published content is [library.json](library.json). PDFs are references, not an automatic source of truth: replacing a PDF does not overwrite questions or corrections.

## Open the Local Editor

```sh
npm install
npm run content:edit
```

Open the local URL printed by the command, normally `http://127.0.0.1:5174/`. The editor binds only to the loopback interface. Do not expose it through a proxy, tunnel, or shared network interface. It is not included in the GitHub Pages build and does not require hosted credentials.

## Edit Content

1. Choose Vocabulary, Questions, Throws, or Rank requirements, then search/select an entry or use **+** to add one.
2. Edit its wording, source rank, document, and PDF page. Vocabulary includes pronunciation. Questions support automatic choices, written-only answers, explicit single-answer choices, multi-select lists, and ordered lists. Supplemental answers and references are separate from the original source answer.
3. Use **Apply to draft**. This changes the in-memory draft, not the files on disk.
4. Use **Review & save** to inspect the changed entries and validation results, then **Save to repository**. Save writes the content atomically and keeps the previous version under `.history/`, which is ignored by Git.

Uncheck **Include in Practice Test and Flashcards** to retire a prompt without deleting the source record. Existing sessions drop retired questions while retaining other answers. Explicit IDs remain unchanged when wording, page, or rank changes. New cards are appended to saved flashcard decks rather than resetting their current card. Automatically checked test answers are rechecked against updated content; manual self-assessments remain manual.

Throw IDs and rank-requirement IDs also remain stable through spelling/wording changes. A requirement's **Linked catalog throw** connects it to the demonstration and source-rank catalog mapping. New or changed video IDs are treated as unverified references until the official-video verifier checks them. Use **Throw groups** when a new source adds another curriculum group.

**Guide sections** provides an advanced JSON editor for native guide pages, explanatory prose, tables, and record forms. Preserve section IDs and keep each row's ID arrays aligned with the rows. Prefer the dedicated entry forms for questions/vocabulary/requirements, which maintain these relationships automatically.

## New or Updated PDFs

1. In Documents, select an existing source to replace it, or use **+** for a new source.
2. Choose **Add or replace PDF**. The PDF is staged in memory, assigned a content-hash filename, and inspected for page text. Review the PDF preview and extracted text. Scanned pages can use **OCR page**, which requires local Tesseract (`TESSERACT_PATH` may point to its executable).
3. Confirm the title, version, and page count, then apply the document to the draft. A replacement keeps its document ID, so references use the new PDF after saving. Old PDFs are not deleted.
4. Review affected content and correct page references, wording, answers, and choices using the entry forms. Extraction is a review aid, not automatic question generation or automatic merging. Existing curated corrections must be checked against the new version deliberately.
5. Save after validation succeeds. Out-of-range pages must be corrected, including native Guide sections when a replacement changes pagination. Additional published PDFs appear in the document library and can be referenced by questions, vocabulary, requirements, or throw groups.

Uploads are limited to 40 MiB and 500 pages. OCR processes one selected page with a time limit. Staged PDFs are not written to `docs/` until the content save is accepted; restart the editor if an abandoned staging batch reaches its limit.

## Validate and Publish

```sh
npm run content:check
npm run build
git diff
```

Review the JSON and any new PDFs, then commit and push through the existing GitHub Pages workflow. **Save to repository** does not commit, push, or deploy. Confirm permission to publish each document. The build validates IDs, required ranks, page references, linked throws, answer choices, and referenced PDF files before bundling.

Run `npm test` for application changes. Some existing tests deliberately assert baseline source values and counts; after intentional curriculum changes, review any resulting content-expectation failures rather than weakening validation or silently changing approved answers.

## Backups and Concurrent Edits

**Export draft JSON** downloads a portable copy; **Import content JSON** loads a library/backup into a draft for review. Referenced PDFs must also be present or staged before saving. Local `.history/` snapshots contain the previous JSON, not copies of the PDFs.

Saving rejects stale revisions if another editor or file edit changed the library on disk. Export the draft, reload from disk, and reconcile the changes before saving again. Unsaved drafts and staged uploads do not survive closing the editor; export or save them first.