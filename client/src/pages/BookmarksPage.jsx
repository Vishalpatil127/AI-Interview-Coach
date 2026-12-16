import { Link } from 'react-router-dom';
import WorkspaceShell from '../components/WorkspaceShell.jsx';
import ConfirmationDialog from '../components/ConfirmationDialog.jsx';
import { useBookmarks } from '../hooks/useBookmarks.js';
import { useState } from 'react';

function formatSavedAt(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Saved question'
    : `Saved ${date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`;
}

export default function BookmarksPage() {
  const { bookmarks, remove, clearAll, storageError } = useBookmarks();
  const [confirmation, setConfirmation] = useState(null);

  const confirmAction = () => {
    if (confirmation?.type === 'remove') remove(confirmation.bookmark.id);
    if (confirmation?.type === 'clear') clearAll();
    setConfirmation(null);
  };

  return (
    <WorkspaceShell>
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[.18em] text-indigo-300">Practice library</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-white sm:text-4xl">Saved questions</h1>
            <p className="mt-2 text-sm text-slate-400">Revisit questions you want to practice again.</p>
          </div>
          {bookmarks.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmation({ type: 'clear' })}
              className="self-start rounded-xl border border-rose-400/20 px-4 py-2.5 text-sm font-medium text-rose-200 transition hover:bg-rose-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 sm:self-auto"
            >
              Clear all
            </button>
          )}
        </header>

        {storageError && (
          <p role="alert" className="mb-6 rounded-2xl border border-amber-400/20 bg-amber-500/[.08] px-4 py-3 text-sm text-amber-100">
            {storageError}
          </p>
        )}

        {bookmarks.length ? (
          <ul className="grid gap-4 md:grid-cols-2">
            {bookmarks.map((bookmark) => (
              <li key={bookmark.id} className="flex flex-col rounded-3xl border border-white/10 bg-white/[.035] p-5 sm:p-6">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-indigo-400/20 bg-indigo-500/10 px-2.5 py-1 text-xs font-medium capitalize text-indigo-200">
                    {(bookmark.type || 'question').replace(/-/g, ' ')}
                  </span>
                  {bookmark.jobTitle && <span className="text-xs text-slate-400">{bookmark.jobTitle}</span>}
                </div>
                <p className="mt-4 flex-1 text-base font-medium leading-7 text-white">{bookmark.question}</p>
                <p className="mt-3 text-xs text-slate-500">{formatSavedAt(bookmark.savedAt)}</p>
                <div className="mt-5 flex flex-wrap gap-3 border-t border-white/[.07] pt-4">
                  <Link
                    to={`/results/${bookmark.sessionId}`}
                    className="btn-primary inline-flex items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300"
                  >
                    Review answer
                  </Link>
                  <button
                    type="button"
                    onClick={() => setConfirmation({ type: 'remove', bookmark })}
                    aria-label={`Remove saved question: ${bookmark.question}`}
                    className="rounded-xl border border-white/10 px-4 py-2.5 text-sm text-slate-300 transition hover:border-rose-400/30 hover:text-rose-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
                  >
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <section className="rounded-3xl border border-white/10 bg-white/[.035] px-6 py-14 text-center sm:px-10">
            <span aria-hidden="true" className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-indigo-400/20 bg-indigo-500/10 text-2xl text-indigo-200">☆</span>
            <h2 className="mt-5 text-xl font-semibold text-white">No saved questions yet</h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-400">
              Save questions from an interview report and they’ll be ready for your next practice session.
            </p>
            <Link to="/dashboard" className="btn-primary mt-6 inline-flex rounded-xl px-5 py-3 text-sm font-semibold text-white">
              Explore interviews
            </Link>
          </section>
        )}
      </main>
      <ConfirmationDialog
        isOpen={Boolean(confirmation)}
        title={confirmation?.type === 'clear' ? 'Clear all saved questions?' : 'Remove saved question?'}
        description={confirmation?.type === 'clear'
          ? `This will permanently remove all ${bookmarks.length} saved questions.`
          : 'This question will be removed from your saved questions.'}
        confirmLabel={confirmation?.type === 'clear' ? 'Clear all' : 'Remove question'}
        onCancel={() => setConfirmation(null)}
        onConfirm={confirmAction}
        danger
      />
    </WorkspaceShell>
  );
}
