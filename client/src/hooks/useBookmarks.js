import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'ai_coach_bookmarks';

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function save(bookmarks) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(bookmarks));
  } catch { /* quota exceeded — silently ignore */ }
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
  const [bookmarks, setBookmarks] = useState(load);

  // Persist on every change
  useEffect(() => { save(bookmarks); }, [bookmarks]);

  const isBookmarked = useCallback(
    (sessionId, questionId) =>
      bookmarks.some((b) => b.id === `${sessionId}_${questionId}`),
    [bookmarks]
  );

  const toggle = useCallback((bookmark) => {
    const id = `${bookmark.sessionId}_${bookmark.questionId}`;
    setBookmarks((prev) => {
      const exists = prev.some((b) => b.id === id);
      if (exists) return prev.filter((b) => b.id !== id);
      return [{ ...bookmark, id, savedAt: new Date().toISOString() }, ...prev];
    });
  }, []);

  const remove = useCallback((id) => {
    setBookmarks((prev) => prev.filter((b) => b.id !== id));
  }, []);

  const clearAll = useCallback(() => setBookmarks([]), []);

  return { bookmarks, isBookmarked, toggle, remove, clearAll };
}
