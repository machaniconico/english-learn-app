import { Link, Outlet, useLocation } from 'react-router-dom';
import { Suspense, useState, useRef, useEffect } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useDarkMode } from '../hooks/useDarkMode';
import { useStudyTimer } from '../hooks/useStudyTimer';
import { useFontScale } from '../hooks/useFontScale';
import { useReminderScheduler } from '../hooks/useReminder';
import CommandPalette from './CommandPalette';
import InstallButton from './InstallButton';
import KeyboardShortcutsHelp from './KeyboardShortcutsHelp';
import { useLastActivity } from '../hooks/useLastActivity';
import { PALETTE_COMMANDS } from '../utils/commandPalette';
import {
  Home,
  BookOpen,
  Target,
  Bookmark,
  BarChart3,
  Search,
  BookMarked,
  ChevronDown,
  Command,
  Keyboard,
} from 'lucide-react';

const navLinkColorClass =
  'text-indigo-600 hover:text-indigo-800 dark:text-indigo-400 dark:hover:text-indigo-300';
const navLinkClass = `text-sm ${navLinkColorClass} font-medium transition-colors flex items-center gap-1`;

// 学習ページとして記録対象にするコマンドグループ(US-002)。
// メイン(ホーム/辞書/検索)とツール(進捗/設定 等)は記録対象外=ホームに戻っても前回の学習が上書きされない。
const LEARNING_COMMANDS = PALETTE_COMMANDS.filter(
  (cmd) => cmd.group === '練習' || cmd.group === 'リスニング' || cmd.group === '学習管理',
).sort((a, b) => b.path.length - a.path.length);

// pathname が学習ページ(練習/リスニング/学習管理)にマッチするかを返す。
// 完全一致、または cmd.path + '/' の下位パスを許容し、最長一致を優先する。
function matchLearningCommand(pathname: string) {
  for (const cmd of LEARNING_COMMANDS) {
    if (pathname === cmd.path || pathname.startsWith(cmd.path + '/')) {
      return cmd;
    }
  }
  return null;
}

function getRouteLabel(pathname: string): string {
  const exactCommand = PALETTE_COMMANDS.find((cmd) => cmd.path === pathname);
  if (exactCommand) {
    return exactCommand.label;
  }

  const parentCommand = PALETTE_COMMANDS
    .filter((cmd) => cmd.path !== '/')
    .sort((a, b) => b.path.length - a.path.length)
    .find((cmd) => pathname.startsWith(cmd.path + '/'));
  if (parentCommand) {
    return parentCommand.label;
  }

  if (typeof document !== 'undefined') {
    const title = document.title.trim();
    if (title) {
      return title;
    }
  }

  const segments = pathname.split('/').filter(Boolean);
  const lastSegment = segments[segments.length - 1];
  if (!lastSegment) {
    return 'ホーム';
  }

  return decodeURIComponent(lastSegment)
    .replace(/[-_]/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function getRouteAnnouncement(pathname: string, main: HTMLElement | null): string {
  const heading = main?.querySelector('h1, [role="heading"][aria-level="1"], h2, [role="heading"]');
  const headingText = heading?.textContent?.replace(/\s+/g, ' ').trim();
  return headingText || getRouteLabel(pathname);
}

function Breadcrumbs() {
  const location = useLocation();
  const paths = location.pathname.split('/').filter(Boolean);

  if (paths.length === 0) return null;

  const crumbs = paths.map((segment, index) => {
    const to = '/' + paths.slice(0, index + 1).join('/');
    const label = decodeURIComponent(segment)
      .replace(/-/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());
    return { to, label };
  });

  return (
    <nav aria-label="パンくずリスト" className="mb-4 flex items-center gap-1.5 text-sm text-gray-500 dark:text-gray-400 overflow-x-auto">
      <Link
        to="/"
        className={`shrink-0 ${navLinkColorClass} transition-colors`}
      >
        Home
      </Link>
      {crumbs.map((crumb, i) => (
        <span key={crumb.to} className="flex items-center gap-1.5 min-w-0">
          <span className="text-gray-300 dark:text-gray-600">/</span>
          {i === crumbs.length - 1 ? (
            <span className="truncate text-gray-700 dark:text-gray-300 font-medium">
              {crumb.label}
            </span>
          ) : (
            <Link
              to={crumb.to}
              className={`truncate ${navLinkColorClass} transition-colors`}
            >
              {crumb.label}
            </Link>
          )}
        </span>
      ))}
    </nav>
  );
}

const bottomNavItems = [
  { to: '/', label: 'ホーム', icon: Home },
  { to: '/dictionary', label: '辞書', icon: BookOpen },
  { to: '/toeic-practice', label: '練習', icon: Target },
  { to: '/bookmarks', label: 'ブックマーク', icon: Bookmark },
  { to: '/progress', label: '進捗', icon: BarChart3 },
];

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function StudyTimerIndicator() {
  const { isTracking, currentDuration, stopTimer } = useStudyTimer();

  if (!isTracking) return null;

  return (
    <button
      onClick={stopTimer}
      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-emerald-50 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition-colors text-sm font-mono"
      aria-label="学習タイマーを停止"
      title="クリックで停止"
    >
      <span className="relative flex h-2 w-2">
        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
      </span>
      <span className="tabular-nums">{formatTimer(currentDuration)}</span>
    </button>
  );
}

function MoreDropdown({ isActive }: { isActive: (path: string) => boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  function closeAndRefocus() {
    setOpen(false);
    btnRef.current?.focus();
  }

  function handleKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Escape' && open) {
      e.stopPropagation();
      closeAndRefocus();
    }
  }

  const moreLinks = [
    { to: '/plan', label: '学習プラン' },
    { to: '/decks', label: '単語帳' },
    { to: '/reading-practice', label: '読解' },
    { to: '/study-guide', label: 'ロードマップ' },
    { to: '/score', label: 'スコア' },
    { to: '/analytics', label: '分析' },
    { to: '/srs', label: 'SRS' },
    { to: '/backup', label: 'バックアップ' },
    // 設定ページへの導線(US-003)。Home の前が自然な末尾位置。
    { to: '/settings', label: '設定' },
    { to: '/', label: 'Home' },
  ];

  return (
    <div className="relative" ref={ref} onKeyDown={handleKeyDown}>
      <button
        ref={btnRef}
        onClick={() => setOpen(!open)}
        aria-haspopup="true"
        aria-expanded={open}
        className={`${navLinkClass} focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 rounded`}
      >
        その他
        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-2 w-40 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-[oklch(18%_0.01_270)] shadow-lg py-1 z-50">
          {moreLinks.map((link) => (
            <Link
              key={link.to + link.label}
              to={link.to}
              onClick={closeAndRefocus}
              aria-current={isActive(link.to) ? 'page' : undefined}
              className="block px-4 py-2 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 focus:outline-none focus-visible:bg-gray-100 dark:focus-visible:bg-gray-800 transition-colors"
            >
              {link.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Layout() {
  const location = useLocation();
  const { isDark, toggle } = useDarkMode();
  // 保存済みの文字サイズをどの画面でも適用し、リマインダーを常駐させる。
  useFontScale();
  useReminderScheduler();
  const mainRef = useRef<HTMLElement>(null);
  const previousPathRef = useRef(location.pathname);
  // 最後に開いた学習ページを localStorage に記録する(US-002)。
  const { record } = useLastActivity();
  // コマンドパレットの開閉状態。
  const [paletteOpen, setPaletteOpen] = useState(false);
  // キーボードショートカットヘルプ(? キー)の開閉状態。
  const [helpOpen, setHelpOpen] = useState(false);
  const [routeAnnouncement, setRouteAnnouncement] = useState('');

  // グローバルショートカット:
  //  - ⌘K / Ctrl+K: コマンドパレットのトグル(既存挙動・維持)
  //  - ?           : キーボードショートカットヘルプを開く
  // paletteOpen を依存配列に含めることで再订阅が走るが、cleanup で安全に入れ替わる。
  // ⌘K 側は functional updater なので stale closure は起きない。
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      // ⌘K / Ctrl+K: コマンドパレットのトグル(既存挙動・維持)。
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }
      // ? : ヘルプを開く。入力中(INPUT/TEXTAREA/SELECT/contentEditable)と
      // コマンドパレットオープン中は無視(検索欄等で ? を打っても開かない)。
      if (e.key === '?' && !paletteOpen) {
        const ae = document.activeElement as HTMLElement | null;
        const tag = ae?.tagName;
        const isTyping =
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          ae?.isContentEditable === true;
        if (!isTyping) {
          e.preventDefault();
          setHelpOpen(true);
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [paletteOpen]);

  // location.pathname が変わるたびに、学習ページ(練習/リスニング/学習管理)なら
  // useLastActivity.record で localStorage に記録する。メイン/ツールページは
  // マッチしないので記録されず、ホームに戻っても前回の学習が上書きされない。
  useEffect(() => {
    const cmd = matchLearningCommand(location.pathname);
    if (cmd) {
      record({ path: location.pathname, label: cmd.label });
    }
  }, [location.pathname, record]);

  useEffect(() => {
    if (previousPathRef.current === location.pathname) {
      return;
    }

    previousPathRef.current = location.pathname;
    mainRef.current?.focus();
    setRouteAnnouncement(getRouteAnnouncement(location.pathname, mainRef.current));
  }, [location.pathname]);

  const isActive = (path: string) => {
    if (path === '/') return location.pathname === '/';
    return location.pathname.startsWith(path);
  };

  return (
    <div className="min-h-screen flex flex-col bg-gray-50 dark:bg-[oklch(13%_0.01_270)]">
      {/* コマンドパレット(⌘K / Ctrl+K)。open=false のとき何も描画しない。 */}
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      {/* キーボードショートカットヘルプ(? キー / ヘッダーボタン)。open=false のとき何も描画しない。 */}
      <KeyboardShortcutsHelp open={helpOpen} onClose={() => setHelpOpen(false)} />
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:z-[100] focus:top-2 focus:left-2 focus:bg-white focus:text-indigo-700 focus:px-4 focus:py-2 focus:rounded-lg focus:shadow"
      >
        本文へスキップ
      </a>
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {routeAnnouncement}
      </div>
      <header className="sticky top-0 z-50 bg-white/80 dark:bg-[oklch(18%_0.01_270/0.8)] backdrop-blur-md border-b border-gray-200 dark:border-gray-700 shadow-sm">
        <div className="max-w-4xl mx-auto px-4 py-3 sm:py-4 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2 group">
            <BookOpen className="w-7 h-7 sm:w-8 sm:h-8 text-indigo-600 dark:text-indigo-400" />
            <div>
              <span className="block text-lg sm:text-xl font-bold text-indigo-700 dark:text-indigo-400 group-hover:text-indigo-900 dark:group-hover:text-indigo-300 transition-colors">
                English Learn
              </span>
              <p className="text-xs text-gray-500 dark:text-gray-400 -mt-0.5">英語学習</p>
            </div>
          </Link>
          <div className="flex items-center gap-2">
            {/* PWA インストール促進ボタン(インストール可能なときだけ表示) */}
            <InstallButton />
            {/* Study timer indicator */}
            <StudyTimerIndicator />
            {/* Dark mode toggle */}
            <button
              onClick={toggle}
              className="flex items-center justify-center w-9 h-9 rounded-full bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2"
              aria-label={isDark ? 'ライトモードに切り替え' : 'ダークモードに切り替え'}
            >
              {isDark ? (
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" />
                </svg>
              ) : (
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
                </svg>
              )}
            </button>
            {/* コマンドパレットを開くボタン(検索アイコン近く・既存ボタンスタイル準拠) */}
            <button
              onClick={() => setPaletteOpen(true)}
              className="flex items-center justify-center w-9 h-9 rounded-full bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2"
              aria-label="コマンドパレットを開く (Ctrl+K)"
              title="コマンドパレット (Ctrl+K)"
            >
              <Command className="w-5 h-5" />
            </button>
            {/* キーボードショートカットヘルプを開くボタン(? キーと同じ挙動・控えめ) */}
            <button
              onClick={() => setHelpOpen(true)}
              className="flex items-center justify-center w-9 h-9 rounded-full bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2"
              aria-label="キーボードショートカット (?)"
              title="キーボードショートカット (?)"
            >
              <Keyboard className="w-5 h-5" />
            </button>
            {/* Mobile search icon */}
            <Link
              to="/search"
              className="md:hidden flex items-center justify-center w-9 h-9 rounded-full bg-indigo-50 dark:bg-indigo-900/50 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 dark:hover:bg-indigo-900 transition-colors"
              aria-label="検索"
            >
              <Search className="w-5 h-5" />
            </Link>
          </div>
          {/* H4: Simplified desktop header — 5 key links + More dropdown */}
          <nav aria-label="グローバルナビゲーション" className="hidden md:flex items-center gap-4">
            <Link
              to="/search"
              aria-current={isActive('/search') ? 'page' : undefined}
              className={navLinkClass}
            >
              <Search className="w-4 h-4" />
              検索
            </Link>
            <Link
              to="/dictionary"
              aria-current={isActive('/dictionary') ? 'page' : undefined}
              className={navLinkClass}
            >
              <BookOpen className="w-4 h-4" />
              辞書
            </Link>
            <Link
              to="/toeic-practice"
              aria-current={isActive('/toeic-practice') ? 'page' : undefined}
              className={navLinkClass}
            >
              <Target className="w-4 h-4" />
              練習
            </Link>
            <Link
              to="/bookmarks"
              aria-current={isActive('/bookmarks') ? 'page' : undefined}
              className={navLinkClass}
            >
              <BookMarked className="w-4 h-4" />
              ブックマーク
            </Link>
            <Link
              to="/progress"
              aria-current={isActive('/progress') ? 'page' : undefined}
              className={navLinkClass}
            >
              <BarChart3 className="w-4 h-4" />
              進捗
            </Link>
            <MoreDropdown isActive={isActive} />
          </nav>
        </div>
      </header>

      <main
        id="main-content"
        ref={mainRef}
        tabIndex={-1}
        className="flex-1 max-w-4xl w-full mx-auto px-4 py-6 sm:py-8 pb-24 md:pb-8 outline-none"
      >
        <Breadcrumbs />
        <Suspense fallback={<div className="flex items-center justify-center py-20"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div></div>}>
          <Outlet />
        </Suspense>
      </main>

      <footer className="border-t border-gray-200 dark:border-gray-700 bg-white dark:bg-[oklch(18%_0.01_270)]">
        <div className="max-w-4xl mx-auto px-4 py-4 sm:py-6 text-center text-sm text-gray-500 dark:text-gray-400">
          <p>&copy; {new Date().getFullYear()} English Learn. All rights reserved.</p>
        </div>
      </footer>

      {/* Mobile bottom navigation — C2: increased touch targets */}
      <nav aria-label="メインメニュー" className="fixed bottom-0 left-0 right-0 z-50 bg-white dark:bg-[oklch(18%_0.01_270)] border-t border-gray-200 dark:border-gray-700 md:hidden">
        <div className="flex items-center justify-around px-2 pt-2 pb-[env(safe-area-inset-bottom,8px)]">
          {bottomNavItems.map((item) => {
            const active = isActive(item.to);
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center justify-center min-w-0 flex-1 py-2.5 min-h-[48px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-inset rounded-lg ${
                  active
                    ? 'text-indigo-600 dark:text-indigo-400'
                    : 'text-gray-500 hover:text-gray-700 dark:text-gray-500 dark:hover:text-gray-300'
                }`}
              >
                <Icon className="w-6 h-6" />
                <span
                  className={`text-xs mt-0.5 truncate ${
                    active ? 'font-bold' : 'font-medium'
                  }`}
                >
                  {item.label}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
