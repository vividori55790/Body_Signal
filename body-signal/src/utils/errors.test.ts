import { describe, expect, it } from 'vitest';
import { getErrorMessage, isRecord } from './errors';

/**
 * [HITL Co-Authoring — 오너 직접 작성 과제 (PR-B)]
 * 방금 만드신 errors.ts가 모든 경계 케이스에서 제대로 작동하는지
 * 직접 단위 테스트 2~3개를 채워보세요!
 */
describe('errors.ts runtime boundary helpers', () => {
  it('extracts message from Error, non-empty string, record, or falls back', () => {
    expect(getErrorMessage(new Error('DB locked'), 'fallback')).toBe('DB locked');
    expect(getErrorMessage(new Error(''), 'fallback')).toBe('fallback');
    // TODO 1: 공백이 아닌 문자열('Network down')과 공백만 있는 문자열('   ')을 각각 테스트해 보세요.

    // TODO 2: { message: 'Timed out' } 객체와 null/숫자(404)를 각각 넣어 예상 결과를 expect(...)로 검증해 보세요.
  });

  it('distinguishes plain record objects from null, arrays, and primitives', () => {
    expect(isRecord({ a: 1 })).toBe(true);
    // TODO 3: null, 배열([1, 2]), 문자열('hello')을 넣었을 때 모두 false가 나오는지 작성해 보세요.
  });
});
