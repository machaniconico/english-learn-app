import { describe, it, expect, afterEach, vi } from 'vitest';
import { Routes, Route, Link } from 'react-router-dom';
import { renderWithRouter, screen, fireEvent, act } from '../test/test-utils';
import Layout from './Layout';
import ReminderSettings from './ReminderSettings';

// 監査 #5 / #6: 文字サイズとリマインダーは /settings 以外でも有効であること。

const INTERVAL_MS = 60_000;

function renderApp() {
  return renderWithRouter(
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Link to="/settings">設定を開く</Link>} />
        <Route
          path="settings"
          element={
            <>
              <ReminderSettings />
              <Link to="/">トップへ戻る</Link>
            </>
          }
        />
      </Route>
    </Routes>,
  );
}

function setup(time = '2026-06-21T20:05:00') {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(time));
  const ctor = vi.fn();
  vi.stubGlobal('Notification', Object.assign(ctor, { permission: 'granted' }));
  return ctor;
}

const advance = (ms = INTERVAL_MS) => act(() => void vi.advanceTimersByTime(ms));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.documentElement.style.fontSize = '';
});

describe('Layout — 全画面で有効な設定', () => {
  it('/settings を開かなくても保存済みの文字サイズを適用する', () => {
    localStorage.setItem('english-learn-font-scale', 'large');
    renderApp();
    expect(document.documentElement.style.fontSize).toBe('18px');
  });

  it('/settings 以外の画面でもリマインダーを1日1回だけ通知する', () => {
    const ctor = setup();
    localStorage.setItem('english-learn-reminder', JSON.stringify({ enabled: true, time: '20:00' }));
    renderApp();
    advance(INTERVAL_MS * 3);
    expect(ctor).toHaveBeenCalledTimes(1);
  });

  it('設定画面での時刻変更とON/OFFが常駐スケジューラへ反映される', () => {
    const ctor = setup();
    renderApp();
    fireEvent.click(screen.getByRole('link', { name: '設定を開く' }));
    const toggle = screen.getByLabelText('リマインダーを有効にする');
    fireEvent.click(toggle);
    fireEvent.change(screen.getByLabelText('通知時刻'), { target: { value: '21:00' } });
    advance();
    expect(ctor).not.toHaveBeenCalled(); // まだ 21:00 前

    fireEvent.change(screen.getByLabelText('通知時刻'), { target: { value: '20:00' } });
    fireEvent.click(toggle); // OFF
    advance();
    expect(ctor).not.toHaveBeenCalled();

    fireEvent.click(toggle); // ON
    fireEvent.click(screen.getByRole('link', { name: 'トップへ戻る' }));
    advance(INTERVAL_MS * 2);
    expect(ctor).toHaveBeenCalledTimes(1); // 設定画面を離れても発火、二重起動なし
  });

  it('通知済みの日付を保存できなくても、毎分は通知しない', () => {
    const ctor = setup();
    localStorage.setItem('english-learn-reminder', JSON.stringify({ enabled: true, time: '20:00' }));
    const original = localStorage.setItem;
    Object.defineProperty(localStorage, 'setItem', {
      configurable: true,
      value: () => {
        throw new Error('QuotaExceededError');
      },
    });
    try {
      renderApp();
      advance(INTERVAL_MS * 3);
      expect(ctor).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(localStorage, 'setItem', { configurable: true, value: original });
    }
  });

  it('設定UI(ReminderSettings)単体はスケジューラを起動しない', () => {
    const ctor = setup();
    localStorage.setItem('english-learn-reminder', JSON.stringify({ enabled: true, time: '20:00' }));
    renderWithRouter(<ReminderSettings />);
    advance(INTERVAL_MS * 3);
    expect(ctor).not.toHaveBeenCalled();
  });

  it('起動中に日付が変わっても、その日の学習状況で判定する', () => {
    const ctor = setup('2026-06-21T23:58:00');
    localStorage.setItem('english-learn-reminder', JSON.stringify({ enabled: true, time: '00:00' }));
    localStorage.setItem('english-learn-reminder-last-notified', '2026-06-21');
    renderApp();
    advance();
    expect(ctor).not.toHaveBeenCalled();
    advance(INTERVAL_MS * 2);
    expect(ctor).toHaveBeenCalledTimes(1);
  });
});
