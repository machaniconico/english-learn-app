import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download } from 'lucide-react';
import { useWeakPoints, type WeakPoint } from '../hooks/useWeakPoints';
import {
  filterAndSortWeakPoints,
  isMastered,
  WEAKPOINT_SORT_OPTIONS,
  type WeakPointSortKey,
} from './weakPointsSort';
import {
  buildWeakPointsCsvFilename,
  getWeakPointQuestionText,
  weakPointsToCsv,
} from './weakPointsCsv';

const TYPE_LABELS: Record<WeakPoint['type'], string> = {
  'fill-in-blank': 'TOEIC模試',
  'error-correction': '誤り訂正',
  part1: 'Part 1 写真描写',
  part2: 'Part 2 応答問題',
  dictation: 'ディクテーション',
  'instant-composition': '瞬間英作文',
  reorder: '語順クイズ',
  'listening-quiz': 'リスニングクイズ',
  reading: '長文読解',
  part3: 'Part 3 会話問題',
  part4: 'Part 4 説明文問題',
};

const TYPE_ICONS: Record<WeakPoint['type'], string> = {
  'fill-in-blank': '\u{1F4DD}',
  'error-correction': '\u{1F50D}',
  part1: '\u{1F5BC}',
  part2: '\u{1F3A4}',
  dictation: '\u{270D}',
  'instant-composition': '\u{1F4AC}',
  reorder: '\u{1F500}',
  'listening-quiz': '\u{1F3A7}',
  reading: '\u{1F4D6}',
  part3: '\u{1F4AC}',
  part4: '\u{1F4E2}',
};

type FilterType = 'all' | WeakPoint['type'];

function formatDate(ts: number): string {
  const d = new Date(ts);
  const month = d.getMonth() + 1;
  const day = d.getDate();
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${month}/${day} ${hours}:${minutes}`;
}

export default function WeakPointsPage() {
  const { weakPoints, removeWeakPoint, clearAll } = useWeakPoints();
  const [filter, setFilter] = useState<FilterType>('all');
  const [sortKey, setSortKey] = useState<WeakPointSortKey>('newest');
  const [unmasteredOnly, setUnmasteredOnly] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [showClearMasteredConfirm, setShowClearMasteredConfirm] = useState(false);

  // Available types (only show tabs for types that have weak points)
  const availableTypes = useMemo(() => {
    const types = new Set(weakPoints.map((wp) => wp.type));
    return Array.from(types) as WeakPoint['type'][];
  }, [weakPoints]);

  // Filtered + sorted list
  const filtered = useMemo(
    () => filterAndSortWeakPoints(weakPoints, { type: filter, unmasteredOnly, sort: sortKey }),
    [weakPoints, filter, unmasteredOnly, sortKey],
  );

  // Stats
  const stats = useMemo(() => {
    const byType: Record<string, number> = {};
    for (const wp of weakPoints) {
      byType[wp.type] = (byType[wp.type] || 0) + 1;
    }
    const masteredCount = weakPoints.filter(isMastered).length;
    return { total: weakPoints.length, byType, masteredCount };
  }, [weakPoints]);

  const handleClearMastered = () => {
    const masteredIds = weakPoints.filter(isMastered).map((wp) => wp.id);
    for (const id of masteredIds) {
      removeWeakPoint(id);
    }
    setShowClearMasteredConfirm(false);
  };

  const handleClearAll = () => {
    clearAll();
    setShowClearConfirm(false);
  };

  // 全弱点(絞り込みに依存しない)を CSV でダウンロードする。
  // BOM を先頭に付け Excel 文字化けを防ぐ。
  // SSR や非対応環境(typeof document / URL.createObjectURL が無い)では何もしない安全策。
  const handleExportCsv = () => {
    try {
      if (
        typeof document === 'undefined' ||
        typeof URL?.createObjectURL !== 'function'
      ) {
        return;
      }
      const csv = weakPointsToCsv(weakPoints, TYPE_LABELS);
      const blob = new Blob(['﻿' + csv], {
        type: 'text/csv;charset=utf-8;',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = buildWeakPointsCsvFilename(new Date());
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      // SSR / 非対応環境では黙って無視する
    }
  };

  // Empty state
  if (weakPoints.length === 0) {
    return (
      <div className="text-center py-20">
        <p className="text-5xl mb-4">{'\u{1F389}'}</p>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mb-2">
          {'\u5F31\u70B9\u304C\u3042\u308A\u307E\u305B\u3093\uFF01\u7D20\u6674\u3089\u3057\u3044\uFF01'}
        </h1>
        <p className="text-gray-500 dark:text-gray-400 mb-6">
          {'\u554F\u984C\u3092\u9593\u9055\u3048\u308B\u3068\u81EA\u52D5\u7684\u306B\u3053\u3053\u306B\u8FFD\u52A0\u3055\u308C\u307E\u3059\u3002'}
          <br />
          {'\u5F15\u304D\u7D9A\u304D\u7DF4\u7FD2\u3092\u7D9A\u3051\u307E\u3057\u3087\u3046\uFF01'}
        </p>
        <Link
          to="/"
          className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 text-white font-bold text-sm hover:bg-indigo-700 transition-colors shadow-sm"
        >
          {'\u{1F4D6}'} {'\u30DB\u30FC\u30E0\u306B\u623B\u308B'}
        </Link>
      </div>
    );
  }

  return (
    <div>
      {/* Header */}
      <div className="mb-6">
        <Link
          to="/"
          className="inline-flex items-center gap-1 text-sm text-indigo-600 hover:text-indigo-800 font-medium transition-colors mb-4"
        >
          &larr; {'\u30DB\u30FC\u30E0'}
        </Link>
        <div className="flex items-center gap-3">
          <span className="text-3xl">{'\u{1F4AA}'}</span>
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 dark:text-gray-100">
              {'\u5F31\u70B9\u514B\u670D'}
            </h1>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
              {'\u9593\u9055\u3048\u305F\u554F\u984C\u3092\u5FA9\u7FD2\u3057\u3088\u3046'}
            </p>
          </div>
        </div>
      </div>

      {/* Stats Summary */}
      <div className="mb-6 rounded-xl border border-gray-200 bg-white dark:bg-gray-800 dark:border-gray-700 p-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="text-center p-3 rounded-lg bg-red-50 dark:bg-red-900/20">
            <p className="text-2xl font-bold text-red-600 dark:text-red-400">{stats.total}</p>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{'\u7DCF\u5F31\u70B9\u6570'}</p>
          </div>
          <div className="text-center p-3 rounded-lg bg-green-50 dark:bg-green-900/20">
            <p className="text-2xl font-bold text-green-600 dark:text-green-400">{stats.masteredCount}</p>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{'\u30DE\u30B9\u30BF\u30FC\u6E08\u307F'}</p>
          </div>
          <div className="text-center p-3 rounded-lg bg-blue-50 dark:bg-blue-900/20">
            <p className="text-2xl font-bold text-blue-600 dark:text-blue-400">{availableTypes.length}</p>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{'\u30BF\u30A4\u30D7\u6570'}</p>
          </div>
          <div className="text-center p-3 rounded-lg bg-amber-50 dark:bg-amber-900/20">
            <p className="text-2xl font-bold text-amber-600 dark:text-amber-400">
              {stats.total - stats.masteredCount}
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{'\u672A\u514B\u670D'}</p>
          </div>
        </div>
      </div>

      {/* Type Breakdown */}
      {availableTypes.length > 1 && (
        <div className="mb-4 rounded-xl border border-gray-200 bg-white dark:bg-gray-800 dark:border-gray-700 p-4">
          <p className="text-xs font-medium text-gray-400 dark:text-gray-500 mb-2">{'\u30BF\u30A4\u30D7\u5225\u5185\u8A33'}</p>
          <div className="flex flex-wrap gap-2">
            {availableTypes.map((type) => (
              <span
                key={type}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300"
              >
                <span>{TYPE_ICONS[type]}</span>
                {TYPE_LABELS[type]}: {stats.byType[type] || 0}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Filter Tabs */}
      <div className="mb-4 overflow-x-auto">
        <div className="flex items-center gap-1 bg-gray-100 dark:bg-gray-700 rounded-lg p-0.5 w-fit min-w-full sm:min-w-0">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              filter === 'all'
                ? 'bg-white dark:bg-gray-900 text-indigo-700 dark:text-indigo-300 shadow-sm'
                : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
            }`}
          >
            {'\u3059\u3079\u3066'} ({stats.total})
          </button>
          {availableTypes.map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => setFilter(type)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                filter === type
                  ? 'bg-white dark:bg-gray-900 text-indigo-700 dark:text-indigo-300 shadow-sm'
                  : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
              }`}
            >
              {TYPE_ICONS[type]} {TYPE_LABELS[type]} ({stats.byType[type] || 0})
            </button>
          ))}
        </div>
      </div>

      {/* Sort + unmastered filter */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="inline-flex items-center gap-2 text-xs font-medium text-gray-500 dark:text-gray-400">
          <span>{'並べ替え'}</span>
          <select
            aria-label={'並べ替え'}
            value={sortKey}
            onChange={(e) => setSortKey(e.target.value as WeakPointSortKey)}
            className="px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 text-xs font-medium cursor-pointer"
          >
            {WEAKPOINT_SORT_OPTIONS.map((opt) => (
              <option key={opt.key} value={opt.key}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <label
          htmlFor="unmastered-only"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-500 dark:text-gray-400 cursor-pointer"
        >
          <input
            id="unmastered-only"
            type="checkbox"
            checked={unmasteredOnly}
            onChange={(e) => setUnmasteredOnly(e.target.checked)}
            aria-label={'未習得のみ表示'}
            className="h-3.5 w-3.5 rounded border-gray-300 dark:border-gray-600 text-indigo-600 cursor-pointer"
          />
          {'未習得のみ表示'}
        </label>
      </div>

      {/* Action Buttons */}
      <div className="mb-6 flex flex-wrap items-center gap-2">
        {/* CSV エクスポート: 全弱点(絞り込みに依存しない)をダウンロード。 */}
        <button
          type="button"
          onClick={handleExportCsv}
          aria-label={'弱点をCSVでエクスポート'}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 text-xs font-bold hover:bg-indigo-100 dark:hover:bg-indigo-900/70 transition-colors cursor-pointer shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-800"
        >
          <Download aria-hidden="true" className="h-3.5 w-3.5" />
          {'CSVでエクスポート'}
        </button>

        {stats.masteredCount > 0 && (
          <>
            {!showClearMasteredConfirm ? (
              <button
                type="button"
                onClick={() => setShowClearMasteredConfirm(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-green-600 text-white text-xs font-bold hover:bg-green-700 transition-colors cursor-pointer shadow-sm"
              >
                {'\u2713'} {'\u30DE\u30B9\u30BF\u30FC\u6E08\u307F\u3092\u30AF\u30EA\u30A2'} ({stats.masteredCount})
              </button>
            ) : (
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleClearMastered}
                  className="px-3 py-1.5 rounded-lg bg-green-600 text-white text-xs font-bold hover:bg-green-700 transition-colors cursor-pointer"
                >
                  {'\u78BA\u8A8D'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowClearMasteredConfirm(false)}
                  className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400 text-xs font-medium hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors cursor-pointer"
                >
                  {'\u30AD\u30E3\u30F3\u30BB\u30EB'}
                </button>
              </div>
            )}
          </>
        )}

        <div className="flex-1" />

        {!showClearConfirm ? (
          <button
            type="button"
            onClick={() => setShowClearConfirm(true)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-800 text-red-500 dark:text-red-400 text-xs font-medium hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors cursor-pointer"
          >
            {'\u3059\u3079\u3066\u30AF\u30EA\u30A2'}
          </button>
        ) : (
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              onClick={handleClearAll}
              className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-bold hover:bg-red-700 transition-colors cursor-pointer"
            >
              {'\u672C\u5F53\u306B\u524A\u9664'}
            </button>
            <button
              type="button"
              onClick={() => setShowClearConfirm(false)}
              className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400 text-xs font-medium hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors cursor-pointer"
            >
              {'\u30AD\u30E3\u30F3\u30BB\u30EB'}
            </button>
          </div>
        )}
      </div>

      {/* Weak Point Cards */}
      <div className="space-y-3 mb-8">
        {filtered.map((wp) => {
          const questionText = getWeakPointQuestionText(wp);
          return (
            <div
              key={wp.id}
              className="rounded-xl border border-gray-200 bg-white dark:bg-gray-800 dark:border-gray-700 p-4 sm:p-5 transition-all duration-200 hover:border-indigo-200 dark:hover:border-indigo-700"
            >
              {/* Type badge + date */}
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-medium bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-300 border border-indigo-100 dark:border-indigo-800">
                  {TYPE_ICONS[wp.type]} {TYPE_LABELS[wp.type]}
                </span>
                <span className="text-[10px] text-gray-400 dark:text-gray-500">{formatDate(wp.timestamp)}</span>
              </div>

              {/* Question */}
              {questionText && (
                <p className="text-sm sm:text-base font-medium text-gray-900 dark:text-gray-100 mb-3 leading-relaxed">
                  {questionText}
                </p>
              )}

              {/* Answers comparison */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-3">
                <div className="flex items-start gap-2 p-2.5 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-100 dark:border-red-800">
                  <span className="text-xs mt-0.5 shrink-0">{'\u{274C}'}</span>
                  <div className="min-w-0">
                    <p className="text-[10px] font-medium text-red-500 dark:text-red-400 mb-0.5">
                      {'\u3042\u306A\u305F\u306E\u56DE\u7B54'}
                    </p>
                    <p className="text-sm text-red-700 dark:text-red-300 break-words">{wp.wrongAnswer}</p>
                  </div>
                </div>
                <div className="flex items-start gap-2 p-2.5 rounded-lg bg-green-50 dark:bg-green-900/20 border border-green-100 dark:border-green-800">
                  <span className="text-xs mt-0.5 shrink-0">{'\u{2705}'}</span>
                  <div className="min-w-0">
                    <p className="text-[10px] font-medium text-green-600 dark:text-green-400 mb-0.5">
                      {'\u6B63\u3057\u3044\u7B54\u3048'}
                    </p>
                    <p className="text-sm text-green-700 dark:text-green-300 break-words">{wp.correctAnswer}</p>
                  </div>
                </div>
              </div>

              {/* Footer: review stats + actions */}
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-gray-100 dark:border-gray-700">
                <div className="flex items-center gap-3">
                  <span className="text-[10px] text-gray-400 dark:text-gray-500">
                    {'\u5FA9\u7FD2'}: {wp.reviewCount}{'\u56DE'}
                  </span>
                  {wp.reviewCount > 0 && (
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] font-medium ${
                        wp.lastCorrect ? 'text-green-600 dark:text-green-400' : 'text-red-500 dark:text-red-400'
                      }`}
                    >
                      {wp.lastCorrect ? '\u{2705} \u524D\u56DE\u6B63\u89E3' : '\u{274C} \u524D\u56DE\u4E0D\u6B63\u89E3'}
                    </span>
                  )}
                  {isMastered(wp) && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300">
                      {'\u{1F451}'} {'\u30DE\u30B9\u30BF\u30FC'}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => removeWeakPoint(wp.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-gray-200 dark:border-gray-700 text-gray-400 dark:text-gray-500 text-[10px] font-medium hover:bg-red-50 dark:hover:bg-red-900/20 hover:text-red-500 dark:hover:text-red-400 hover:border-red-200 dark:hover:border-red-800 transition-colors cursor-pointer"
                >
                  {'\u524A\u9664'}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Empty filtered state (weakPoints > 0 here; this means filters matched nothing) */}
      {filtered.length === 0 && (
        <div className="text-center py-12">
          <p className="text-3xl mb-2">{'\u{1F389}'}</p>
          <p className="text-gray-500 dark:text-gray-400 text-sm">
            {'\u6761\u4EF6\u306B\u5408\u3046\u5F31\u70B9\u304C\u3042\u308A\u307E\u305B\u3093'}
          </p>
        </div>
      )}
    </div>
  );
}
