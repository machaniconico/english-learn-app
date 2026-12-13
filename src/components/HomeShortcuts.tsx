import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Brain,
  CalendarCheck,
  Check,
  Clock,
  Dumbbell,
  FileText,
  Gamepad2,
  Gauge,
  GraduationCap,
  Headphones,
  Image,
  Infinity as InfinityIcon,
  Keyboard,
  Layers,
  ListChecks,
  MessageCircle,
  MessagesSquare,
  Mic,
  PenTool,
  Pin,
  Plus,
  Radio,
  RotateCcw,
  Search,
  Shuffle,
  Sparkles,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { useHomePreferences } from '../hooks/useHomePreferences';
import {
  HOME_FEATURE_CATALOG,
  HOME_GOAL_VIEWS,
  MAX_PINNED_FEATURES,
  type HomeFeature,
  type HomeFeatureId,
} from '../utils/homeShortcuts';

const ICONS: Record<HomeFeatureId, LucideIcon> = {
  'daily-course': Clock,
  drill: InfinityIcon,
  srs: RotateCcw,
  'toeic-mock': ListChecks,
  shadowing: Headphones,
  'instant-composition': MessageCircle,
  'weak-points': Dumbbell,
  review: CalendarCheck,
  daily: Sparkles,
  'daily-quiz': Brain,
  'part1-listening': Image,
  'part2-listening': Mic,
  'part3-listening': MessagesSquare,
  'part4-listening': Radio,
  'toeic-practice': FileText,
  'reading-practice': BookOpen,
  'error-correction': Search,
  score: Gauge,
  pronunciation: Mic,
  dictation: PenTool,
  typing: Keyboard,
  decks: Layers,
  matching: Gamepad2,
  reorder: Shuffle,
  'section-toeic': GraduationCap,
  'section-phrases': MessagesSquare,
  'section-vocabulary': BookOpen,
};

const FOCUS_RING =
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-indigo-400 dark:focus-visible:ring-offset-gray-900';
const BUTTON = `inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-medium transition-colors aria-disabled:cursor-not-allowed aria-disabled:opacity-40 ${FOCUS_RING}`;
const NEUTRAL =
  'border-gray-200 bg-white text-gray-700 hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700';
const ACTIVE = 'border-indigo-600 bg-indigo-600 text-white hover:bg-indigo-700';

function FeatureCard({ feature }: { feature: HomeFeature & { id: HomeFeatureId } }) {
  const Icon = ICONS[feature.id];
  return (
    <Link
      to={feature.path}
      className={`flex h-full min-h-16 items-center gap-3 rounded-xl border p-3 transition-colors hover:border-indigo-400 dark:hover:border-indigo-500 border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800 ${FOCUS_RING}`}
    >
      <span className={`inline-flex size-10 shrink-0 items-center justify-center rounded-lg text-white ${feature.badgeColor}`}>
        <Icon aria-hidden="true" className="size-5" />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-bold text-gray-900 dark:text-gray-100">{feature.label}</span>
        <span className="block text-xs text-gray-600 dark:text-gray-400">{feature.shortDescription}</span>
      </span>
    </Link>
  );
}

type Preferences = ReturnType<typeof useHomePreferences>;

function PinSection({ preferences }: { preferences: Preferences }) {
  const { pinnedFeatures, togglePin, movePin, resetPins, isPinned, isFull } = preferences;
  const [editing, setEditing] = useState(false);
  const panelId = useId();
  const headingId = useId();
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  // 並び替えで DOM が移動するとフォーカスが外れることがあるため、押したボタンへ戻す。
  const refocusRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    // パネルは縦長なので、フォーカスだけ移してスクロール位置は変えない。
    if (editing) panelRef.current?.focus({ preventScroll: true });
  }, [editing]);

  useLayoutEffect(() => {
    refocusRef.current?.focus();
    refocusRef.current = null;
  }, [pinnedFeatures]);

  const close = () => {
    setEditing(false);
    editButtonRef.current?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !editing) return;
    event.preventDefault();
    event.stopPropagation();
    close();
  };

  return (
    <section aria-labelledby={headingId} onKeyDown={handleKeyDown}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id={headingId} className="flex items-center gap-2 text-base font-bold text-gray-900 dark:text-gray-100">
          <Pin aria-hidden="true" className="size-4 text-indigo-600 dark:text-indigo-400" />
          よく使う機能
        </h2>
        <button
          ref={editButtonRef}
          type="button"
          className={`${BUTTON} ${NEUTRAL}`}
          aria-expanded={editing}
          aria-controls={editing ? panelId : undefined}
          aria-label="ピン留めを編集"
          onClick={() => setEditing((open) => !open)}
        >
          編集
        </button>
      </div>

      {pinnedFeatures.length > 0 ? (
        <ul className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 lg:grid-cols-3">
          {pinnedFeatures.map((feature) => (
            <li key={feature.id}>
              <FeatureCard feature={feature} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed border-gray-300 p-4 text-sm text-gray-600 dark:border-gray-700 dark:text-gray-400">
          ピン留めした機能はありません。「編集」から追加できます。
        </p>
      )}

      {editing && (
        <div
          ref={panelRef}
          id={panelId}
          tabIndex={-1}
          role="group"
          aria-label="ピン留めの編集"
          className={`mt-3 space-y-4 rounded-2xl border border-indigo-200 bg-indigo-50 p-4 dark:border-indigo-800 dark:bg-indigo-950/50 ${FOCUS_RING}`}
        >
          <p role="status" className="text-sm text-gray-700 dark:text-gray-300">
            最大{MAX_PINNED_FEATURES}件まで（現在 {pinnedFeatures.length}件）
            {isFull && '。追加するには、どれかを解除してください。'}
          </p>

          {pinnedFeatures.length > 1 && (
            <div>
              <h3 className="mb-2 text-sm font-bold text-gray-900 dark:text-gray-100">並び順</h3>
              <ol className="space-y-2">
                {pinnedFeatures.map((feature, index) => (
                  <li key={feature.id} className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 text-sm text-gray-800 dark:text-gray-200">{feature.label}</span>
                    {(['left', 'right'] as const).map((direction) => {
                      const disabled = direction === 'left' ? index === 0 : index === pinnedFeatures.length - 1;
                      const Arrow = direction === 'left' ? ArrowLeft : ArrowRight;
                      return (
                        <button
                          key={direction}
                          type="button"
                          className={`${BUTTON} ${NEUTRAL}`}
                          // disabled にするとフォーカスが失われるため aria-disabled を使う。
                          aria-disabled={disabled}
                          aria-label={`${feature.label}を${direction === 'left' ? '左' : '右'}へ移動`}
                          onClick={(event) => {
                            if (disabled) return;
                            refocusRef.current = event.currentTarget;
                            movePin(feature.id, direction);
                          }}
                        >
                          <Arrow aria-hidden="true" className="size-4" />
                        </button>
                      );
                    })}
                  </li>
                ))}
              </ol>
            </div>
          )}

          <div>
            <h3 className="mb-2 text-sm font-bold text-gray-900 dark:text-gray-100">追加・解除</h3>
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {HOME_FEATURE_CATALOG.map((feature) => {
                const pinned = isPinned(feature.id);
                const Mark = pinned ? Check : Plus;
                return (
                  <li key={feature.id}>
                    <button
                      type="button"
                      className={`${BUTTON} w-full !justify-start text-left ${pinned ? ACTIVE : NEUTRAL}`}
                      aria-pressed={pinned}
                      aria-disabled={!pinned && isFull}
                      aria-label={`${feature.label}をピン留め`}
                      onClick={() => togglePin(feature.id)}
                    >
                      <Mark aria-hidden="true" className="size-4 shrink-0" />
                      {feature.label}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={`${BUTTON} ${NEUTRAL}`} onClick={resetPins}>
              初期設定に戻す
            </button>
            <button type="button" className={`${BUTTON} ${ACTIVE}`} onClick={close}>
              閉じる
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

/** ホーム上部の「目的別ビュー切替」「目的別おすすめ」「ピン留め」。 */
export default function HomeShortcuts({ preferences }: { preferences: Preferences }) {
  const { goalView, setGoalView } = preferences;
  const activeView = HOME_GOAL_VIEWS.find((view) => view.id === goalView) ?? HOME_GOAL_VIEWS[0];
  const recommended = HOME_FEATURE_CATALOG.filter((feature) => feature.goals.includes(goalView));
  const allButtonRef = useRef<HTMLButtonElement>(null);

  return (
    <div className="mb-6 space-y-5">
      <div>
        <div role="group" aria-label="目的別ビュー" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {HOME_GOAL_VIEWS.map((view) => (
            <button
              key={view.id}
              ref={view.id === 'all' ? allButtonRef : undefined}
              type="button"
              className={`${BUTTON} ${view.id === goalView ? ACTIVE : NEUTRAL}`}
              aria-pressed={view.id === goalView}
              onClick={() => setGoalView(view.id)}
            >
              {view.label}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-gray-600 dark:text-gray-400">{activeView.description}</p>
      </div>

      {goalView !== 'all' && (
        <section
          aria-label="目的別おすすめメニュー"
          className="rounded-2xl border border-indigo-200 bg-indigo-50 p-4 dark:border-indigo-800 dark:bg-indigo-950/50"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-gray-900 dark:text-gray-100">{activeView.label}のおすすめメニュー</h2>
            <button
              type="button"
              className={`min-h-11 cursor-pointer rounded-lg px-2 text-sm font-medium text-indigo-700 underline dark:text-indigo-300 ${FOCUS_RING}`}
              onClick={() => {
                setGoalView('all');
                // このボタンは消えるので、切替バーの「すべて」へフォーカスを移す。
                allButtonRef.current?.focus();
              }}
            >
              すべて表示に戻す
            </button>
          </div>
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {recommended.map((feature) => (
              <li key={feature.id}>
                <FeatureCard feature={feature} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <PinSection preferences={preferences} />
    </div>
  );
}
