// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '../test/test-utils';
import DrillMode from './DrillMode';
import { buildDrillPool } from '../utils/drillQuestionBank';
import type { DrillMistake } from '../utils/drillMistakes';
import {
  DRILL_PREFS_KEY,
  DRILL_RECENT_KEY,
  DRILL_STATS_KEY,
  type DrillStatsData,
} from '../utils/drillStats';

const zeroRand = () => 0;
const PROGRESS_KEY = 'english-learn-progress';
const DRILL_MISTAKES_KEY = 'english-learn-drill-mistakes';

interface StoredProgress {
  streak: number;
  lastStudyDate: string;
}

function todayString(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function readProgress(): StoredProgress {
  const raw = localStorage.getItem(PROGRESS_KEY);
  if (!raw) throw new Error('progress storage is missing');
  return JSON.parse(raw) as StoredProgress;
}

function setPrefs(genre: string, difficulty = 'beginner', timer = 'off', sessionLength = 'endless') {
  localStorage.setItem(
    DRILL_PREFS_KEY,
    JSON.stringify({ genre, difficulty, timer, sessionLength }),
  );
}

function optionButtons(): HTMLButtonElement[] {
  return screen
    .getAllByRole('button')
    .filter((button): button is HTMLButtonElement => button.getAttribute('aria-pressed') !== null);
}

async function renderReady(genre = 'vocab', difficulty = 'beginner', timer = 'off') {
  setPrefs(genre, difficulty, timer);
  render(<DrillMode rand={zeroRand} />);
  await screen.findByText('第 1 問');
}

async function renderReadyQuick(
  sessionLength: string,
  genre = 'vocab',
  difficulty = 'beginner',
  timer = 'off',
) {
  setPrefs(genre, difficulty, timer, sessionLength);
  render(<DrillMode rand={zeroRand} />);
  await screen.findByRole('progressbar');
}

function renderReadyWithFakeTimers(genre = 'vocab', difficulty = 'beginner', timer = 'off') {
  setPrefs(genre, difficulty, timer);
  render(<DrillMode rand={zeroRand} />);
  expect(screen.getByText('第 1 問')).toBeInTheDocument();
}

function answerCurrent(optionIndex = 0) {
  fireEvent.click(optionButtons()[optionIndex]);
}

function answerAndAdvance(optionIndex = 0) {
  answerCurrent(optionIndex);
  fireEvent.click(screen.getByRole('button', { name: '次の問題 →' }));
}

function readMistakes(): DrillMistake[] {
  return JSON.parse(localStorage.getItem(DRILL_MISTAKES_KEY) ?? '[]') as DrillMistake[];
}

describe('DrillMode', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('出題、回答、解説、次の問題のループを3問以上継続できる', async () => {
    await renderReady();

    answerAndAdvance();
    await screen.findByText('第 2 問');
    answerAndAdvance();
    await screen.findByText('第 3 問');
    answerAndAdvance();

    expect(await screen.findByText('第 4 問')).toBeInTheDocument();
    expect(screen.getByLabelText(/今回 3問中\d問正解 \d+パーセント/)).toBeInTheDocument();
  });

  it('難易度とジャンルとタイマーを出題中に変更し、次の問題から反映して設定も保存する', async () => {
    await renderReady('vocab', 'beginner');

    fireEvent.change(screen.getByLabelText('難易度'), { target: { value: 'expert' } });
    fireEvent.change(screen.getByLabelText('ジャンル'), { target: { value: 'listening' } });
    fireEvent.change(screen.getByLabelText('タイマー'), { target: { value: '20' } });

    answerAndAdvance();

    expect(await screen.findByText('リスニング / 満点レベル')).toBeInTheDocument();
    const savedPrefs = JSON.parse(localStorage.getItem(DRILL_PREFS_KEY) ?? '{}') as {
      genre?: string;
      difficulty?: string;
      timer?: string;
      sessionLength?: string;
    };
    expect(savedPrefs).toEqual({
      genre: 'listening',
      difficulty: 'expert',
      timer: '20',
      sessionLength: 'endless',
    });
  });

  it('回答ごとにセッションと累計を更新し、累計とrecentをlocalStorageに保存する', async () => {
    await renderReady();

    answerCurrent();

    expect(screen.getByLabelText(/今回 1問中\d問正解 \d+パーセント/)).toBeInTheDocument();
    expect(screen.getByLabelText(/全期間 1問中\d問正解 \d+パーセント/)).toBeInTheDocument();

    const savedStats = JSON.parse(
      localStorage.getItem(DRILL_STATS_KEY) ?? '{}',
    ) as DrillStatsData;
    const savedRecent = JSON.parse(localStorage.getItem(DRILL_RECENT_KEY) ?? '[]') as string[];

    expect(savedStats.total.answered).toBe(1);
    expect(savedStats.total.correct).toBeGreaterThanOrEqual(0);
    expect(savedStats.byGenreDifficulty.vocab.beginner.answered).toBe(1);
    expect(savedStats.byGenreDifficulty.vocab.beginner.correct).toBeGreaterThanOrEqual(0);
    expect(savedRecent).toHaveLength(1);
  });

  it('不正解回答後、間違い問題をlocalStorageに記録する', async () => {
    const [expected] = buildDrillPool('vocab', 'beginner', zeroRand);
    await renderReady('vocab', 'beginner');

    answerCurrent((expected.correctIndex + 1) % expected.options.length);

    const mistakes = readMistakes();
    expect(mistakes).toHaveLength(1);
    expect(mistakes[0]).toMatchObject({
      question: { id: expected.id },
      correctStreak: 0,
      wrongCount: 1,
    });
  });

  it('正解回答では間違い問題を記録しない', async () => {
    const [expected] = buildDrillPool('vocab', 'beginner', zeroRand);
    await renderReady('vocab', 'beginner');

    answerCurrent(expected.correctIndex);

    expect(readMistakes()).toEqual([]);
  });

  it('数字キーで未回答の問題に回答し、回答済みのEnterで次の問題へ進む', async () => {
    await renderReady();

    fireEvent.keyDown(window, { key: '1' });

    expect(optionButtons()[0]).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText(/今回 1問中\d問正解 \d+パーセント/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '次の問題 →' })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Enter' });

    expect(await screen.findByText('第 2 問')).toBeInTheDocument();
  });

  it('select上のキー入力ではショートカット回答を発火しない', async () => {
    await renderReady();

    const timerSelect = screen.getByLabelText('タイマー');
    timerSelect.focus();
    fireEvent.keyDown(timerSelect, { key: '1' });

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(optionButtons()[0]).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByLabelText('今回 0問中0問正解 0パーセント')).toBeInTheDocument();
  });

  it('未回答時のEnterでは次の問題へ進まない', async () => {
    await renderReady();

    fireEvent.keyDown(window, { key: 'Enter' });

    expect(screen.getByText('第 1 問')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByLabelText('今回 0問中0問正解 0パーセント')).toBeInTheDocument();
  });

  it('回答確定ごとに学習日を記録し、同じ日ならストリークを二重加算しない', async () => {
    await renderReady();

    await waitFor(() => {
      const progress = readProgress();
      expect(progress.streak).toBe(0);
      expect(progress.lastStudyDate).toBe('');
    });

    answerAndAdvance();

    await waitFor(() => {
      const progress = readProgress();
      expect(progress.streak).toBe(1);
      expect(progress.lastStudyDate).toBe(todayString());
    });

    await screen.findByText('第 2 問');
    answerCurrent();

    await waitFor(() => {
      const progress = readProgress();
      expect(progress.streak).toBe(1);
      expect(progress.lastStudyDate).toBe(todayString());
    });
  });

  it('リスニングは自動再生し、回答前は英文を隠して回答後に表示する', async () => {
    const [expected] = buildDrillPool('listening', 'beginner', zeroRand);
    await renderReady('listening', 'beginner');

    await waitFor(() => {
      expect(window.speechSynthesis.speak).toHaveBeenCalled();
    });
    expect(screen.getByText('音声を聞いて、内容に合う答えを選んでください。')).toBeInTheDocument();
    expect(screen.queryByText(expected.prompt)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '🔊 もう一度聞く' }));
    expect(window.speechSynthesis.speak).toHaveBeenCalledTimes(2);

    answerCurrent();

    expect(screen.getByText(`英文: ${expected.prompt}`)).toBeInTheDocument();
  });

  it('回答直後にaria-liveの正解または不正解と解説を表示する', async () => {
    await renderReady();

    answerCurrent();

    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-live', 'assertive');
    expect(status).toHaveTextContent(/正解|不正解/);
    expect(screen.getByText(/解説 \(/)).toBeInTheDocument();
  });

  it('タイマーが0になると時間切れとして不正解を記録し、選択肢クリックを無効にする', async () => {
    vi.useFakeTimers();
    const [expected] = buildDrillPool('vocab', 'beginner', zeroRand);
    renderReadyWithFakeTimers('vocab', 'beginner', '10');

    expect(screen.getByRole('timer', { name: '残り時間 10秒' })).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(9_000);
    });
    expect(screen.getByRole('timer', { name: '残り時間 1秒' })).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(1_000);
    });

    expect(screen.getByRole('status')).toHaveTextContent('時間切れ');
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    expect(screen.getByText(/解説 \(/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '次の問題 →' })).toBeInTheDocument();
    expect(screen.getByLabelText('今回 1問中0問正解 0パーセント')).toBeInTheDocument();
    // 回答後の選択肢は disabled ではなく aria-disabled で無効化する(フォーカス保持・読み上げ維持のため)。
    optionButtons().forEach((button) => {
      expect(button).toHaveAttribute('aria-disabled', 'true');
    });

    const savedStats = JSON.parse(
      localStorage.getItem(DRILL_STATS_KEY) ?? '{}',
    ) as DrillStatsData;
    expect(savedStats.total).toEqual({ answered: 1, correct: 0 });
    expect(savedStats.byGenre.vocab).toEqual({ answered: 1, correct: 0 });
    expect(savedStats.byDifficulty.beginner).toEqual({ answered: 1, correct: 0 });
    expect(savedStats.byGenreDifficulty.vocab.beginner).toEqual({ answered: 1, correct: 0 });
    expect(readMistakes()).toHaveLength(1);
    expect(readMistakes()[0].question.id).toBe(expected.id);

    fireEvent.click(optionButtons()[0]);
    const statsAfterDisabledClick = JSON.parse(
      localStorage.getItem(DRILL_STATS_KEY) ?? '{}',
    ) as DrillStatsData;
    expect(statsAfterDisabledClick.total).toEqual({ answered: 1, correct: 0 });
  });

  it('タイマー残り3秒以下で赤系の視覚警告に切り替える', async () => {
    vi.useFakeTimers();
    renderReadyWithFakeTimers('vocab', 'beginner', '10');

    expect(screen.getByRole('timer', { name: '残り時間 10秒' }).className).not.toContain(
      'animate-pulse',
    );

    await act(async () => {
      vi.advanceTimersByTime(6_000);
    });
    const fourSecondsTimer = screen.getByRole('timer', { name: '残り時間 4秒' });
    expect(fourSecondsTimer.className).toContain('bg-amber-50');
    expect(fourSecondsTimer.className).not.toContain('animate-pulse');

    await act(async () => {
      vi.advanceTimersByTime(1_000);
    });
    const threeSecondsTimer = screen.getByRole('timer', { name: '残り時間 3秒' });
    expect(threeSecondsTimer.className).toContain('animate-pulse');
    expect(threeSecondsTimer.className).toContain('bg-red-50');
    expect(threeSecondsTimer.className).toContain('text-red-700');
    expect(threeSecondsTimer.className).toContain('dark:bg-red-950/50');
    expect(threeSecondsTimer.className).toContain('dark:text-red-300');
  });

  it('タイマーオフではカウントダウンも時間切れも発生しない', async () => {
    vi.useFakeTimers();
    renderReadyWithFakeTimers('vocab', 'beginner', 'off');

    expect(screen.queryByRole('timer')).not.toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(optionButtons()[0]).not.toBeDisabled();
    const savedStats = JSON.parse(
      localStorage.getItem(DRILL_STATS_KEY) ?? '{}',
    ) as DrillStatsData;
    expect(savedStats.total).toEqual({ answered: 0, correct: 0 });
  });

  it('回答するとカウントダウンが止まり、その後タイマーが満了しても二重記録しない', async () => {
    vi.useFakeTimers();
    renderReadyWithFakeTimers('vocab', 'beginner', '10');

    await act(async () => {
      vi.advanceTimersByTime(3_000);
    });
    expect(screen.getByRole('timer', { name: '残り時間 7秒' })).toBeInTheDocument();

    fireEvent.click(optionButtons()[0]);

    // 回答した瞬間にタイマー表示は消え、1問だけ記録される。
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    const afterAnswer = JSON.parse(
      localStorage.getItem(DRILL_STATS_KEY) ?? '{}',
    ) as DrillStatsData;
    expect(afterAnswer.total.answered).toBe(1);

    // 元の持ち時間を大きく超えて進めても、時間切れによる二重記録は起きない。
    await act(async () => {
      vi.advanceTimersByTime(20_000);
    });
    const afterTimeout = JSON.parse(
      localStorage.getItem(DRILL_STATS_KEY) ?? '{}',
    ) as DrillStatsData;
    expect(afterTimeout.total.answered).toBe(1);
    expect(screen.queryByText('時間切れ')).not.toBeInTheDocument();
  });

  it('出題中にタイマーを変更すると残り時間がリセットされ、オフにすると時間切れが止まる', async () => {
    vi.useFakeTimers();
    renderReadyWithFakeTimers('vocab', 'beginner', '10');

    await act(async () => {
      vi.advanceTimersByTime(4_000);
    });
    expect(screen.getByRole('timer', { name: '残り時間 6秒' })).toBeInTheDocument();

    // 10→20 に変更すると新しい持ち時間で数え直す。
    fireEvent.change(screen.getByLabelText('タイマー'), { target: { value: '20' } });
    expect(screen.getByRole('timer', { name: '残り時間 20秒' })).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(5_000);
    });
    expect(screen.getByRole('timer', { name: '残り時間 15秒' })).toBeInTheDocument();

    // 途中でオフにするとタイマーが消え、以降いくら進めても時間切れにならない。
    fireEvent.change(screen.getByLabelText('タイマー'), { target: { value: 'off' } });
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.queryByText('時間切れ')).not.toBeInTheDocument();
    const savedStats = JSON.parse(
      localStorage.getItem(DRILL_STATS_KEY) ?? '{}',
    ) as DrillStatsData;
    expect(savedStats.total).toEqual({ answered: 0, correct: 0 });
  });

  it('終了時にdrillとしてuseAccuracyへ記録し、もう一度で再開できる', async () => {
    await renderReady();

    answerCurrent();
    fireEvent.click(screen.getByRole('button', { name: '終了' }));

    expect(screen.getByRole('heading', { name: 'ドリルモード終了' })).toBeInTheDocument();

    const results = JSON.parse(localStorage.getItem('english-learn-accuracy') ?? '[]') as {
      type?: string;
      setId?: string;
      total?: number;
      correct?: number;
      score?: number;
    }[];
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ type: 'drill', setId: 'drill', total: 1 });
    expect(results[0].score).toBeGreaterThanOrEqual(0);

    fireEvent.click(screen.getByRole('button', { name: 'もう一度' }));
    expect(await screen.findByText('第 1 問')).toBeInTheDocument();
    expect(screen.getByLabelText(/今回 0問中0問正解 0パーセント/)).toBeInTheDocument();
  });

  it('終了サマリーに累計のジャンル別と難易度別の成績内訳を表示する', async () => {
    const pool = buildDrillPool('vocab', 'beginner', zeroRand);
    await renderReady('vocab', 'beginner');

    answerCurrent(pool[0].correctIndex);
    fireEvent.click(screen.getByRole('button', { name: '次の問題 →' }));
    await screen.findByText('第 2 問');
    answerCurrent((pool[1].correctIndex + 1) % pool[1].options.length);
    fireEvent.click(screen.getByRole('button', { name: '終了' }));

    expect(screen.getByRole('heading', { name: 'ドリルモード終了' })).toBeInTheDocument();
    expect(screen.getByText('ジャンル別の成績')).toBeInTheDocument();
    expect(screen.getByText('難易度別の成績')).toBeInTheDocument();
    expect(screen.getByLabelText('単語 2問中1問正解 50パーセント')).toBeInTheDocument();
    expect(screen.getByLabelText('リスニング データなし')).toHaveTextContent('データなし');
    expect(screen.getByLabelText('初級 2問中1問正解 50パーセント')).toBeInTheDocument();
    expect(screen.getByLabelText('中級 データなし')).toHaveTextContent('データなし');
  });

  it('クイックセッションは指定問数を回答すると結果画面へ切り替わる', async () => {
    const pool = buildDrillPool('vocab', 'beginner', zeroRand);
    await renderReadyQuick('5', 'vocab', 'beginner');

    // クイックでは「第N問」バッジではなく進捗 n/N を表示する。
    expect(screen.queryByText('第 1 問')).not.toBeInTheDocument();
    expect(screen.getByText('1 / 5')).toBeInTheDocument();

    for (let i = 0; i < 4; i += 1) {
      answerCurrent(pool[i].correctIndex);
      fireEvent.click(screen.getByRole('button', { name: '次の問題 →' }));
    }
    // 5問目は不正解にして間違い一覧の表示も確認する。
    answerCurrent((pool[4].correctIndex + 1) % pool[4].options.length);
    fireEvent.click(screen.getByRole('button', { name: '結果を見る' }));

    expect(screen.getByRole('heading', { name: 'クイックセッション結果' })).toBeInTheDocument();
    expect(screen.getByLabelText('5問中4問正解 80パーセント')).toBeInTheDocument();
    expect(screen.getByText('間違えた問題 (1)')).toBeInTheDocument();
    expect(screen.getByText(pool[4].prompt)).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('クイックセッションのコンボは誤答でリセットされる', async () => {
    const pool = buildDrillPool('vocab', 'beginner', zeroRand);
    await renderReadyQuick('10', 'vocab', 'beginner');

    // 1問目正解: コンボ1(2未満なのでバッジ非表示)。
    answerCurrent(pool[0].correctIndex);
    expect(screen.queryByText(/連続正解/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '次の問題 →' }));

    // 2問目正解: コンボ2でバッジ表示。
    answerCurrent(pool[1].correctIndex);
    expect(screen.getByText('2連続正解！')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '次の問題 →' }));

    // 3問目誤答: コンボがリセットされバッジが消える。
    answerCurrent((pool[2].correctIndex + 1) % pool[2].options.length);
    expect(screen.queryByText(/連続正解/)).not.toBeInTheDocument();
  });

  it('セッション長エンドレスでは進捗バーも結果画面も出さず連続出題する(非退行)', async () => {
    await renderReady('vocab', 'beginner');

    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();

    answerAndAdvance();
    await screen.findByText('第 2 問');
    answerAndAdvance();
    await screen.findByText('第 3 問');

    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'クイックセッション結果' }),
    ).not.toBeInTheDocument();
    expect(screen.getByText('第 3 問')).toBeInTheDocument();
  });

  it('タイムアタック60秒を選択するとスタート待機画面になり、開始後に即次問＆時間切れで結果画面に遷移する', async () => {
    vi.useFakeTimers();
    try {
      render(<DrillMode rand={() => 0} />);

      fireEvent.change(screen.getByLabelText('セッション長'), { target: { value: 'ta-60' } });

      expect(screen.getByRole('heading', { name: 'タイムアタック（60秒）' })).toBeInTheDocument();
      expect(screen.getByLabelText('タイマー')).toBeDisabled();

      fireEvent.click(screen.getByRole('button', { name: /スタート/ }));

      expect(screen.getByLabelText('タイムアタック残り時間 60秒')).toBeInTheDocument();

      // 回答すると解説待ちなしで即座に次問へ進み、直前の正誤フィードバックが出る
      const optionButtons = screen
        .getAllByRole('button')
        .filter((btn) => btn.hasAttribute('aria-pressed'));
      fireEvent.click(optionButtons[0]);

      expect(screen.getByText(/正解!|不正解/)).toBeInTheDocument();

      // 60秒経過するとタイムアタック結果画面へ遷移する
      act(() => {
        vi.advanceTimersByTime(60_000);
      });

      expect(
        screen.getByRole('heading', { name: 'タイムアタック結果（60秒）' }),
      ).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('難易度とジャンルを変えると表示中の問題を即座に引き直し、セレクタのフォーカスは奪わない', async () => {
    await renderReady('vocab', 'beginner');

    const difficulty = screen.getByLabelText('難易度');
    fireEvent.change(difficulty, { target: { value: 'expert' } });
    expect(screen.getByText('単語 / 満点レベル')).toBeInTheDocument();

    const genre = screen.getByLabelText('ジャンル');
    genre.focus();
    fireEvent.change(genre, { target: { value: 'listening' } });
    expect(screen.getByText('リスニング / 満点レベル')).toBeInTheDocument();
    expect(document.activeElement).toBe(genre);
  });

  it('回答後に条件を変えると回答状態とフィードバックをリセットして回答できる', async () => {
    await renderReady('vocab', 'beginner');
    answerCurrent();

    fireEvent.change(screen.getByLabelText('難易度'), { target: { value: 'expert' } });

    expect(screen.queryByRole('button', { name: '次の問題 →' })).not.toBeInTheDocument();
    answerCurrent();
    expect(screen.getByLabelText(/今回 2問中\d問正解/)).toBeInTheDocument();
  });

  it('クイック最終問題の回答後は引き直さず設問数を超えない', async () => {
    await renderReadyQuick('5');
    for (let i = 0; i < 4; i++) answerAndAdvance();
    answerCurrent();

    fireEvent.change(screen.getByLabelText('難易度'), { target: { value: 'expert' } });

    expect(screen.getByText('単語 / 初級')).toBeInTheDocument();
    expect(screen.getByLabelText(/今回 5問中\d問正解/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /結果/ })).toBeInTheDocument();
  });

  it('タイムアタック中に条件を変えても残り時間は巻き戻らない', () => {
    vi.useFakeTimers();
    setPrefs('vocab', 'beginner', 'off', 'ta-60');
    render(<DrillMode rand={zeroRand} />);
    fireEvent.click(screen.getByRole('button', { name: /スタート/ }));
    act(() => {
      vi.advanceTimersByTime(30_000);
    });

    fireEvent.change(screen.getByLabelText('難易度'), { target: { value: 'expert' } });

    expect(screen.getByText('単語 / 満点レベル')).toBeInTheDocument();
    expect(screen.getByLabelText('タイムアタック残り時間 30秒')).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(screen.getByRole('heading', { name: 'タイムアタック結果（60秒）' })).toBeInTheDocument();
  });
});
