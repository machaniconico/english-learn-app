import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface DialogEntry {
  root: HTMLElement;
  returnFocus: HTMLElement | null;
}

// 開いているダイアログ(末尾が最上位)と、最初にロックする前の body の overflow。
const dialogStack: DialogEntry[] = [];
let savedBodyOverflow = '';

function openDialog(entry: DialogEntry, closeButton: HTMLElement | null): void {
  if (dialogStack.length === 0) {
    savedBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  // 同時にマウントすると子の effect が先に走るので、子孫より下に積む。
  const index = dialogStack.findIndex(({ root }) => entry.root.contains(root));
  if (index === -1) {
    dialogStack.push(entry);
    return;
  }
  // 戻り先は子が持っている。親が引き継ぎ、子は親の閉じるボタンへ戻す。
  const child = dialogStack[index];
  entry.returnFocus = child.returnFocus;
  child.returnFocus = closeButton;
  dialogStack.splice(index, 0, entry);
}

function closeDialog(entry: DialogEntry): void {
  const index = dialogStack.indexOf(entry);
  if (index !== -1) dialogStack.splice(index, 1);
  if (dialogStack.length === 0) document.body.style.overflow = savedBodyOverflow;
}

const isTopDialog = (root: HTMLElement) => dialogStack[dialogStack.length - 1]?.root === root;

interface ChallengeDialogProps {
  title: string;
  description: string;
  onClose: () => void;
  children: ReactNode;
}

/**
 * Part 3 / Part 4 の「すべてに挑戦する」用の全画面モーダル。
 * Escape で閉じる・フォーカスの閉じ込めと復帰・背景スクロールロックを担う。
 */
export default function ChallengeDialog({ title, description, onClose, children }: ChallengeDialogProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const root = rootRef.current!;
    const entry: DialogEntry = { root, returnFocus: document.activeElement as HTMLElement | null };
    openDialog(entry, closeRef.current);
    if (isTopDialog(root)) closeRef.current?.focus();

    // 中のボタンが差し替わるとフォーカスは body に落ちるため、document で受ける。
    function handleKeyDown(e: KeyboardEvent) {
      if (!isTopDialog(root)) return;
      // 上に重なった別のオーバーレイ(コマンドパレット等)の操作はそちらに任せる。
      if (e.target !== document.body && !dialogStack.some((d) => d.root.contains(e.target as Node))) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        // 閉じた直後に下のダイアログが最上位になり、同じ Escape を処理しないようにする。
        e.stopImmediatePropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab') return;

      const focusables = root.querySelectorAll<HTMLElement>(FOCUSABLE);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      const outside = active === root || !root.contains(active);
      if (e.shiftKey && (active === first || outside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !root.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      closeDialog(entry);
      // まだ表示中のダイアログがあれば、その外へはフォーカスを戻さない。
      const top = dialogStack.findLast((d) => d.root.isConnected)?.root;
      const { returnFocus } = entry;
      if (returnFocus?.isConnected && (!top || top.contains(returnFocus))) returnFocus.focus();
    };
  }, []);

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      tabIndex={-1}
      className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto overscroll-contain bg-black/50 px-4 py-8 outline-none"
    >
      <div className="relative w-full max-w-3xl rounded-2xl bg-gray-50 p-6 shadow-2xl sm:p-8 dark:border dark:border-gray-700 dark:bg-[oklch(18%_0.01_270)]">
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          className="absolute top-3 right-3 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg text-gray-600 transition-colors hover:bg-gray-200 hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-gray-300 dark:hover:bg-gray-700 dark:hover:text-white"
          aria-label="閉じる"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
        <div className="mb-6 pr-12">
          <h2 id={titleId} className="text-xl font-bold text-gray-900 dark:text-gray-100">
            <span aria-hidden="true">{'\u{1F3AF}'} </span>
            {title}
          </h2>
          <p id={descriptionId} className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            {description}
          </p>
        </div>
        {children}
      </div>
    </div>
  );
}
