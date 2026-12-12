import JSZip from 'jszip';
import initSqlJs from 'sql.js';
import sqlWasmUrl from 'sql.js/dist/sql-wasm-browser.wasm?url';
import { decompress as fzstdDecompress } from 'fzstd';
import DOMPurify from 'dompurify';
import type { DeckPayload, ParsedCard } from '../shared/types';

interface AnkiModelInfo {
  id: string;
  name: string;
  isCloze: boolean;
  fieldNames: string[];
}

const CLOZE_REGEX = /\{\{c(\d+)::([\s\S]*?)(?:::([\s\S]*?))?\}\}/g;

function stripAnkiSoundAndCleanHtml(rawHtml: string): {
  text: string;
  firstImageFilename: string | null;
} {
  if (!rawHtml) return { text: '', firstImageFilename: null };

  // Extract first image filename before sanitizing/flattening
  const imgMatch = rawHtml.match(/<img[^>]+src=["']([^"']+)["']/i);
  const firstImageFilename = imgMatch ? imgMatch[1] : null;

  // Strip [sound:...] tags
  const withoutSound = rawHtml.replace(/\[sound:[^\]]+\]/gi, '');

  // Sanitize HTML safely with DOMPurify
  const cleanHtml = DOMPurify.sanitize(withoutSound, {
    ALLOWED_TAGS: ['br', 'p', 'div', 'li', 'ul', 'ol', 'b', 'strong', 'i', 'em', 'u', 'sub', 'sup'],
    ALLOWED_ATTR: [],
  });

  // Convert sanitized HTML to clean readable multi-line text
  const container = document.createElement('div');
  container.innerHTML = cleanHtml
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li)>/gi, '\n');

  const rawText = (container.textContent || container.innerText || '')
    .replace(/\u00a0/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { text: rawText, firstImageFilename };
}

function buildClozeCardsForNote(
  noteId: string,
  primaryFieldHtml: string,
  extraFieldHtml: string,
  activeOrds: Set<number>,
  mediaLookup: (filename: string | null) => Promise<string | undefined>
): Promise<ParsedCard[]> {
  return (async () => {
    const { text: cleanPrimary, firstImageFilename: primaryImg } =
      stripAnkiSoundAndCleanHtml(primaryFieldHtml);
    const { text: cleanExtra, firstImageFilename: extraImg } =
      stripAnkiSoundAndCleanHtml(extraFieldHtml);

    const imageDataUrl = await mediaLookup(primaryImg || extraImg);

    const foundOrds = new Set<number>();
    let match: RegExpExecArray | null;
    const scanRegex = new RegExp(CLOZE_REGEX.source, 'g');
    while ((match = scanRegex.exec(cleanPrimary)) !== null) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > 0) {
        foundOrds.add(n);
      }
    }

    if (foundOrds.size === 0) return [];

    // Use card ordinals from cards table if available (Anki cloze ord is 0-indexed -> c(ord+1))
    const targetClozeNums =
      activeOrds.size > 0
        ? Array.from(foundOrds).filter((num) => activeOrds.has(num - 1))
        : Array.from(foundOrds);

    const finalNums = targetClozeNums.length > 0 ? targetClozeNums : Array.from(foundOrds);
    const results: ParsedCard[] = [];

    for (const targetNum of finalNums) {
      const hiddenAnswers: string[] = [];
      const promptText = cleanPrimary.replace(
        new RegExp(CLOZE_REGEX.source, 'g'),
        (_full, numStr: string, ans: string, hint?: string) => {
          const num = Number(numStr);
          const cleanAns = (ans || '').trim();
          const cleanHint = (hint || '').trim();
          if (num === targetNum) {
            if (cleanAns) hiddenAnswers.push(cleanAns);
            return cleanHint ? `[ ${cleanHint} ]` : '[ ... ]';
          }
          return cleanAns;
        }
      );

      const answerText = hiddenAnswers.join(' · ').trim();
      if (promptText.trim() && answerText) {
        results.push({
          id: `${noteId}-c${targetNum}`,
          prompt: promptText.trim(),
          answer: answerText,
          extra: cleanExtra || undefined,
          imageDataUrl,
          isCloze: true,
        });
      }
    }

    return results;
  })();
}

function normalizeDeckTagName(rawDeckName: string): string {
  // Anki stores hierarchical deck names separated by \x1f in newer versions or :: in older
  const clean = rawDeckName.replace(/\x1f/g, '::').trim();
  if (!clean || clean === 'Default') return 'General';
  return clean;
}

export async function parseApkgFile(file: File): Promise<DeckPayload> {
  const arrayBuffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(arrayBuffer);

  // Locate SQLite collection inside .apkg
  let dbBytes: Uint8Array | null = null;
  const anki21bEntry = zip.file('collection.anki21b');
  const anki21Entry = zip.file('collection.anki21');
  const anki2Entry = zip.file('collection.anki2');

  if (anki21bEntry) {
    const compressed = await anki21bEntry.async('uint8array');
    dbBytes = fzstdDecompress(compressed);
  } else if (anki21Entry) {
    dbBytes = await anki21Entry.async('uint8array');
  } else if (anki2Entry) {
    dbBytes = await anki2Entry.async('uint8array');
  }

  if (!dbBytes) {
    throw new Error(
      'Invalid .apkg archive: missing Anki collection database (collection.anki2 / .anki21 / .anki21b).'
    );
  }

  // Build media index if JSON media manifest is present
  const mediaNameToZipKey = new Map<string, string>();
  const mediaEntry = zip.file('media');
  if (mediaEntry) {
    try {
      const mediaText = await mediaEntry.async('text');
      if (mediaText.trim().startsWith('{')) {
        const parsedMedia = JSON.parse(mediaText) as Record<string, string>;
        for (const [zipKey, originalFilename] of Object.entries(parsedMedia)) {
          mediaNameToZipKey.set(originalFilename, zipKey);
        }
      }
    } catch {
      // Binary protobuf media manifests in some anki21b packages are skipped gracefully
    }
  }

  const imageCache = new Map<string, string | undefined>();
  let totalEmbeddedImageBytes = 0;
  const MAX_TOTAL_IMAGE_BYTES = 4 * 1024 * 1024; // 4MB cap across deck for crisp LAN transfer

  const mediaLookup = async (filename: string | null): Promise<string | undefined> => {
    if (!filename) return undefined;
    if (imageCache.has(filename)) return imageCache.get(filename);

    const zipKey = mediaNameToZipKey.get(filename);
    if (!zipKey) {
      imageCache.set(filename, undefined);
      return undefined;
    }

    const zipFile = zip.file(zipKey);
    if (!zipFile) {
      imageCache.set(filename, undefined);
      return undefined;
    }

    try {
      const bytes = await zipFile.async('uint8array');
      if (bytes.byteLength > 140 * 1024 || totalEmbeddedImageBytes + bytes.byteLength > MAX_TOTAL_IMAGE_BYTES) {
        imageCache.set(filename, undefined);
        return undefined;
      }

      const ext = filename.split('.').pop()?.toLowerCase() || 'png';
      const mime =
        ext === 'jpg' || ext === 'jpeg'
          ? 'image/jpeg'
          : ext === 'webp'
            ? 'image/webp'
            : ext === 'gif'
              ? 'image/gif'
              : ext === 'svg'
                ? 'image/svg+xml'
                : 'image/png';

      let binary = '';
      for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      const dataUrl = `data:${mime};base64,${btoa(binary)}`;
      totalEmbeddedImageBytes += bytes.byteLength;
      imageCache.set(filename, dataUrl);
      return dataUrl;
    } catch {
      imageCache.set(filename, undefined);
      return undefined;
    }
  };

  const SQL = await initSqlJs({
    locateFile: () => sqlWasmUrl,
  });

  const db = new SQL.Database(dbBytes);

  try {
    const modelsMap = new Map<string, AnkiModelInfo>();
    const decksMap = new Map<string, string>();

    // Check which tables exist (legacy col vs v18 notetypes/decks)
    const tablesRes = db.exec("SELECT name FROM sqlite_master WHERE type='table'");
    const tableNames = new Set<string>(
      (tablesRes[0]?.values || []).map((row) => String(row[0]))
    );

    if (tableNames.has('notetypes')) {
      const ntRes = db.exec('SELECT id, name, config FROM notetypes');
      const fieldsRes = tableNames.has('fields')
        ? db.exec('SELECT ntid, ord, name FROM fields ORDER BY ntid, ord')
        : [];
      const fieldsByNt = new Map<string, string[]>();
      for (const row of fieldsRes[0]?.values || []) {
        const ntid = String(row[0]);
        const fname = String(row[2]);
        const list = fieldsByNt.get(ntid) || [];
        list.push(fname);
        fieldsByNt.set(ntid, list);
      }
      for (const row of ntRes[0]?.values || []) {
        const id = String(row[0]);
        const name = String(row[1]);
        const isCloze = name.toLowerCase().includes('cloze');
        modelsMap.set(id, {
          id,
          name,
          isCloze,
          fieldNames: fieldsByNt.get(id) || [],
        });
      }
    }

    if (tableNames.has('decks')) {
      const dkRes = db.exec('SELECT id, name FROM decks');
      for (const row of dkRes[0]?.values || []) {
        decksMap.set(String(row[0]), normalizeDeckTagName(String(row[1])));
      }
    }

    if (tableNames.has('col') && (modelsMap.size === 0 || decksMap.size === 0)) {
      const colRes = db.exec('SELECT models, decks FROM col LIMIT 1');
      const colRow = colRes[0]?.values?.[0];
      if (colRow) {
        if (modelsMap.size === 0 && typeof colRow[0] === 'string' && colRow[0].trim()) {
          try {
            const parsedModels = JSON.parse(colRow[0]) as Record<
              string,
              { name?: string; type?: number; flds?: Array<{ name: string }> }
            >;
            for (const [id, m] of Object.entries(parsedModels)) {
              modelsMap.set(id, {
                id,
                name: m.name || 'Basic',
                isCloze: m.type === 1 || (m.name || '').toLowerCase().includes('cloze'),
                fieldNames: (m.flds || []).map((f) => f.name),
              });
            }
          } catch {
            // Ignore malformed JSON
          }
        }
        if (decksMap.size === 0 && typeof colRow[1] === 'string' && colRow[1].trim()) {
          try {
            const parsedDecks = JSON.parse(colRow[1]) as Record<string, { name?: string }>;
            for (const [id, d] of Object.entries(parsedDecks)) {
              decksMap.set(id, normalizeDeckTagName(d.name || 'General'));
            }
          } catch {
            // Ignore malformed JSON
          }
        }
      }
    }

    // Gather cards per note (active ordinals & deck id)
    const noteDeckMap = new Map<string, string>();
    const noteOrdsMap = new Map<string, Set<number>>();
    if (tableNames.has('cards')) {
      const cardsRes = db.exec('SELECT nid, did, ord FROM cards');
      for (const row of cardsRes[0]?.values || []) {
        const nid = String(row[0]);
        const did = String(row[1]);
        const ord = Number(row[2]);
        if (!noteDeckMap.has(nid)) {
          noteDeckMap.set(nid, decksMap.get(did) || 'General');
        }
        const ords = noteOrdsMap.get(nid) || new Set<number>();
        ords.add(ord);
        noteOrdsMap.set(nid, ords);
      }
    }

    const notesRes = db.exec('SELECT id, mid, tags, flds FROM notes');
    const noteRows = notesRes[0]?.values || [];
    const tagsMap: Record<string, ParsedCard[]> = {};

    const addCardToTag = (tag: string, card: ParsedCard) => {
      if (!tagsMap[tag]) tagsMap[tag] = [];
      tagsMap[tag].push(card);
    };

    for (const row of noteRows) {
      const noteId = String(row[0]);
      const mid = String(row[1]);
      const rawTags = String(row[2] || '').trim();
      const rawFlds = String(row[3] || '');
      const fields = rawFlds.split('\x1f');

      const model = modelsMap.get(mid);
      const hasClozeSyntax = fields.some((f) => /\{\{c\d+::[\s\S]*?\}\}/.test(f));
      const isCloze = Boolean(model?.isCloze || hasClozeSyntax);

      let noteTags = rawTags
        .split(/\s+/)
        .map((t) => t.trim())
        .filter((t) => t.length > 0 && t !== 'marked' && t !== 'leech');

      if (noteTags.length === 0) {
        const fallbackDeckTag = noteDeckMap.get(noteId) || 'General';
        noteTags = [fallbackDeckTag];
      }

      let generatedCards: ParsedCard[] = [];

      if (isCloze) {
        // Find whichever field contains cloze syntax (usually field 0)
        const clozeIdx = fields.findIndex((f) => /\{\{c\d+::[\s\S]*?\}\}/.test(f));
        const primaryHtml = clozeIdx >= 0 ? fields[clozeIdx] : fields[0] || '';
        const extraParts = fields
          .filter((_, idx) => idx !== (clozeIdx >= 0 ? clozeIdx : 0))
          .filter((f) => f && f.trim());
        const extraHtml = extraParts.join('<br/>');
        const activeOrds = noteOrdsMap.get(noteId) || new Set<number>();

        generatedCards = await buildClozeCardsForNote(
          noteId,
          primaryHtml,
          extraHtml,
          activeOrds,
          mediaLookup
        );
      } else {
        const frontHtml = fields[0] || '';
        const backHtml = fields[1] || '';
        const extraHtml = fields.slice(2).filter(Boolean).join('<br/>');

        const front = stripAnkiSoundAndCleanHtml(frontHtml);
        const back = stripAnkiSoundAndCleanHtml(backHtml);
        const extra = stripAnkiSoundAndCleanHtml(extraHtml);

        if (front.text && back.text) {
          const imageDataUrl = await mediaLookup(
            front.firstImageFilename || back.firstImageFilename
          );
          generatedCards = [
            {
              id: `${noteId}-0`,
              prompt: front.text,
              answer: back.text,
              extra: extra.text || undefined,
              imageDataUrl,
              isCloze: false,
            },
          ];
        }
      }

      for (const card of generatedCards) {
        for (const tag of noteTags) {
          addCardToTag(tag, card);
        }
      }
    }

    const deckName =
      Array.from(decksMap.values()).find((n) => n !== 'General') ||
      file.name.replace(/\.apkg$/i, '') ||
      'Medical Anki Deck';

    if (Object.keys(tagsMap).length === 0) {
      throw new Error(
        'No playable flashcards found in this .apkg file. Ensure cards have Front/Back or {{c1::...}} Cloze fields.'
      );
    }

    return {
      name: deckName,
      tagsMap,
    };
  } finally {
    db.close();
  }
}
