// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import * as matchers from 'vitest-axe/matchers';
import { fireEvent, render, screen, within } from '../test/test-utils';
import SpeechAccentSetting from './SpeechAccentSetting';

expect.extend(matchers);

describe('SpeechAccentSetting', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows four choices and persists the selected accent', () => {
    render(<SpeechAccentSetting />);
    const group = screen.getByRole('group', { name: '音声アクセント' });
    const us = within(group).getByRole('button', { name: /US/ });
    const uk = within(group).getByRole('button', { name: /UK/ });
    expect(within(group).getAllByRole('button')).toHaveLength(4);
    expect(us).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(uk);

    expect(us).toHaveAttribute('aria-pressed', 'false');
    expect(uk).toHaveAttribute('aria-pressed', 'true');
    expect(localStorage.getItem('english-learn-speech-accent')).toBe('en-GB');
    fireEvent.click(screen.getByRole('button', { name: '試聴する' }));
    expect(window.speechSynthesis.speak).toHaveBeenCalledWith(expect.objectContaining({ lang: 'en-GB' }));
  });

  it('previews all three accents in mixed mode', () => {
    render(<SpeechAccentSetting />);
    fireEvent.click(screen.getByRole('button', { name: 'ミックス' }));
    fireEvent.click(screen.getByRole('button', { name: '試聴する' }));
    expect(vi.mocked(window.speechSynthesis.speak).mock.calls.map(([utterance]) => utterance.lang))
      .toEqual(['en-US', 'en-GB', 'en-AU']);
  });

  it('has no axe-detectable accessibility violations', async () => {
    const { container } = render(<SpeechAccentSetting />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
