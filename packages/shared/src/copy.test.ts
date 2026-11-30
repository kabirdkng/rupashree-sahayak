import { describe, expect, it } from 'vitest';
import { authoredReturnSlip } from './copy';

describe('authored return slip', () => {
  it('does not ask for papers when the applicant withdrew', () => {
    const slip = authoredReturnSlip(['withdrawn']).textBn;
    expect(slip).toContain('নিজে আবেদন ফেরত');
    expect(slip).not.toContain('কাগজ');
  });

  it('keeps the paperwork instructions for a missing document', () => {
    const slip = authoredReturnSlip(['income_cert']).textBn;
    expect(slip).toContain('আয়ের প্রমাণপত্র');
    expect(slip).toContain('কাগজ');
  });
});
