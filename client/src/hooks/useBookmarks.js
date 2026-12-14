import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'ai_coach_bookmarks';

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) {
      return {
        bookmarks: [],
        storageError: 'Saved questions could not be read because the stored data is invalid.',
      };
    }
    return {
      bookmarks: parsed.filter((bookmark) =>
        bookmark && typeof bookmark.id === 'string' &&
        typeof bookmark.sessionId === 'string' &&
        typeof bookmark.question === 'string'
      ),
      storageError: '',
    };
  } catch (error) {
    return {
      bookmarks: [],
      storageError: error instanceof SyntaxError
        ? 'Saved questions could not be read because the stored data is invalid.'
        : 'Saved questions are unavailable in this browser.',
    };
  }
}

/**
 * Each bookmark shape:
 * {
 *   id:          string   — unique key: `${sessionId}_${questionId}`
 *   sessionId:   string,
 *   questionId:  string | number,
 *   question:    string,
 *   type:        string,   — 'mcq' | 'open-ended'
 *   jobTitle:    string,
 *   savedAt:     ISO string,
 * }
 */
export function useBookmarks() {
  const [state, setState] = useState(load);
  const { bookmarks, storageError } = state;

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(bookmarks));
    } catch {
      setState((previous) => ({
        ...previous,
        storageError: 'Changes to saved questions could not be stored in this browser.',
      }));
    }
  }, [bookmarks]);

  const isBookmarked = useCallback(
    (sessionId, questionId) =>
      bookmarks.some((b) => b.id === `${sessionId}_${questionId}`),
    [bookmarks]
  );

  const toggle = useCallback((bookmark) => {
    const id = `${bookmark.sessionId}_${bookmark.questionId}`;
    setState((previous) => {
      const exists = previous.bookmarks.some((b) => b.id === id);
      if (exists) return { ...previous, bookmarks: previous.bookmarks.filter((b) => b.id !== id) };
      return {
        ...previous,
        bookmarks: [{ ...bookmark, id, savedAt: new Date().toISOString() }, ...previous.bookmarks],
      };
    });
  }, []);

  const remove = useCallback((id) => setState((previous) => ({
    ...previous,
    bookmarks: previous.bookmarks.filter((b) => b.id !== id),
  })), []);

  const clearAll = useCallback(() => setState((previous) => ({ ...previous, bookmarks: [] })), []);

  return { bookmarks, storageError, isBookmarked, toggle, remove, clearAll };
}
