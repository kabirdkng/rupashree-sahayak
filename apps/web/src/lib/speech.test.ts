import { describe, expect, it } from 'vitest';
import { appendSpeechText, speechErrorMessage } from './speech';

describe('speech helpers', () => {
  it('appends a transcript without losing typed text', () => {
    expect(appendSpeechText('', 'বাড়িতে গিয়ে দেখলাম')).toBe('বাড়িতে গিয়ে দেখলাম');
    expect(appendSpeechText('পুরনো নোট', 'নতুন কথা')).toBe('পুরনো নোট নতুন কথা');
  });

  it('normalises whitespace and ignores empty speech', () => {
    expect(appendSpeechText('নোট', '  দুই   তিন  ')).toBe('নোট দুই তিন');
    expect(appendSpeechText('নোট', '   ')).toBe('নোট');
    expect(appendSpeechText('নোট  ', '')).toBe('নোট');
  });

  it('maps the important browser errors to Bangla', () => {
    expect(speechErrorMessage('not-allowed')).toContain('অনুমতি');
    expect(speechErrorMessage('no-speech')).toContain('শোনা যায়নি');
    expect(speechErrorMessage('network')).toContain('ইন্টারনেট');
    expect(speechErrorMessage('aborted')).toBe('');
  });
});
