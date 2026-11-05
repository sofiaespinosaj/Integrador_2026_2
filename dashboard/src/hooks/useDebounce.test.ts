import { renderHook, act } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useDebounce } from './useDebounce';

describe('useDebounce', () => {
  it('retorna el valor inicial inmediatamente', () => {
    const { result } = renderHook(() => useDebounce('inicial', 300));
    expect(result.current).toBe('inicial');
  });

  it('no actualiza el valor antes de que transcurra el tiempo de espera', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ val }) => useDebounce(val, 300), {
      initialProps: { val: 'primer valor' },
    });

    rerender({ val: 'segundo valor' });
    act(() => {
      vi.advanceTimersByTime(200);
    });

    expect(result.current).toBe('primer valor');
    vi.useRealTimers();
  });

  it('actualiza el valor después de que transcurre el retardo especificado', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ val }) => useDebounce(val, 300), {
      initialProps: { val: 'primer valor' },
    });

    rerender({ val: 'segundo valor' });
    act(() => {
      vi.advanceTimersByTime(350);
    });

    expect(result.current).toBe('segundo valor');
    vi.useRealTimers();
  });
});

