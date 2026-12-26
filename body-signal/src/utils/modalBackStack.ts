import { useEffect, useRef } from 'react';

interface BackHandlerEntry {
  id: number;
  handler: () => void;
}

let nextId = 1;
const stack: BackHandlerEntry[] = [];

export function pushModalBackHandler(handler: () => void): () => void {
  const id = nextId++;
  stack.push({ id, handler });
  return () => {
    const idx = stack.findIndex((entry) => entry.id === id);
    if (idx !== -1) {
      stack.splice(idx, 1);
    }
  };
}

/**
 * Invokes the topmost registered modal/overlay close handler (LIFO).
 * Returns true if a modal consumed the back press.
 */
export function consumeTopModalBackHandler(): boolean {
  const top = stack[stack.length - 1];
  if (!top) return false;
  top.handler();
  return true;
}

export function getActiveModalBackHandlerCount(): number {
  return stack.length;
}

export function useModalBackHandler(isOpen: boolean, onClose: () => void): void {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    return pushModalBackHandler(() => {
      onCloseRef.current();
    });
  }, [isOpen]);
}
