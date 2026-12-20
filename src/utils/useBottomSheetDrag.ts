import React, { useCallback, useEffect, useRef, useState } from 'react';

interface UseBottomSheetDragOptions {
  isOpen: boolean;
  onClose: () => void;
}

export function useBottomSheetDrag({ isOpen, onClose }: UseBottomSheetDragOptions) {
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);
  const [entered, setEntered] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [dragY, setDragY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const dragYRef = useRef(0);
  const isClosingRef = useRef(false);
  const closeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Reset and play smooth bottom-up entrance animation whenever modal opens
  useEffect(() => {
    if (closeTimeoutRef.current) {
      clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }

    if (!isOpen) {
      setEntered(false);
      setIsClosing(false);
      isClosingRef.current = false;
      setDragY(0);
      setIsDragging(false);
      dragYRef.current = 0;
      return;
    }

    setEntered(false);
    setIsClosing(false);
    isClosingRef.current = false;
    setDragY(0);
    setIsDragging(false);
    dragYRef.current = 0;

    const raf = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setEntered(true);
      });
    });

    return () => cancelAnimationFrame(raf);
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (closeTimeoutRef.current) {
        clearTimeout(closeTimeoutRef.current);
      }
    };
  }, []);

  const triggerAnimatedClose = useCallback(() => {
    if (isClosingRef.current) return;
    isClosingRef.current = true;
    setIsClosing(true);
    setIsDragging(false);
    setDragY(0);
    dragYRef.current = 0;

    if (closeTimeoutRef.current) clearTimeout(closeTimeoutRef.current);
    closeTimeoutRef.current = setTimeout(() => {
      onCloseRef.current();
    }, 220);
  }, []);

  // Native touch listeners on scrollable body:
  // - Allows completely natural scrolling up & down when content overflows
  // - Transitions seamlessly into pulling the sheet down to dismiss when at scrollTop <= 1
  useEffect(() => {
    const el = scrollBodyRef.current;
    if (!isOpen || !el) return;

    let tracking = false;
    let pullingSheet = false;
    let startY = 0;
    let dragAnchorY = 0;
    let lastY = 0;
    let lastTime = 0;
    let velocityY = 0;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      tracking = true;
      pullingSheet = false;
      startY = e.touches[0].clientY;
      dragAnchorY = startY;
      lastY = startY;
      lastTime = performance.now();
      velocityY = 0;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!tracking || e.touches.length !== 1) return;
      const curY = e.touches[0].clientY;
      const now = performance.now();
      const dt = Math.max(1, now - lastTime);
      velocityY = (curY - lastY) / dt;
      lastY = curY;
      lastTime = now;

      const dyFromStart = curY - startY;
      const atTop = el.scrollTop <= 1;

      if (!pullingSheet) {
        // Begin dragging the sheet downward only when at top of scroll & pulling down
        if (atTop && dyFromStart > 8) {
          pullingSheet = true;
          dragAnchorY = curY;
          setIsDragging(true);
        } else {
          return;
        }
      }

      if (pullingSheet) {
        const offset = Math.max(0, curY - dragAnchorY);
        dragYRef.current = offset;
        setDragY(offset);
        if (e.cancelable) {
          e.preventDefault();
        }
      }
    };

    const finishTouchDrag = () => {
      if (!tracking) return;
      tracking = false;
      if (!pullingSheet) return;
      pullingSheet = false;
      setIsDragging(false);

      const finalOffset = dragYRef.current;
      if (finalOffset > 88 || (velocityY > 0.42 && finalOffset > 28)) {
        triggerAnimatedClose();
      } else {
        dragYRef.current = 0;
        setDragY(0);
      }
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', finishTouchDrag, { passive: true });
    el.addEventListener('touchcancel', finishTouchDrag, { passive: true });

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', finishTouchDrag);
      el.removeEventListener('touchcancel', finishTouchDrag);
    };
  }, [isOpen, triggerAnimatedClose]);

  // Pointer drag on top crown / grab handle / header bar (works on both touch and desktop mouse)
  const handleDragStateRef = useRef<{
    active: boolean;
    startY: number;
    lastY: number;
    lastTime: number;
    velocityY: number;
  }>({
    active: false,
    startY: 0,
    lastY: 0,
    lastTime: 0,
    velocityY: 0,
  });

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, input, a, select, textarea')) {
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    const now = performance.now();
    handleDragStateRef.current = {
      active: true,
      startY: e.clientY,
      lastY: e.clientY,
      lastTime: now,
      velocityY: 0,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = handleDragStateRef.current;
    if (!st.active) return;
    const now = performance.now();
    const dt = Math.max(1, now - st.lastTime);
    st.velocityY = (e.clientY - st.lastY) / dt;
    st.lastY = e.clientY;
    st.lastTime = now;

    const dy = e.clientY - st.startY;
    // Downward pull follows finger 1:1; slight upward pull gives gentle rubber-band feedback
    const nextOffset = dy >= 0 ? dy : -Math.min(14, Math.abs(dy) * 0.18);
    dragYRef.current = nextOffset;
    setDragY(nextOffset);
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = handleDragStateRef.current;
    if (!st.active) return;
    st.active = false;
    setIsDragging(false);

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const finalOffset = dragYRef.current;
    if (finalOffset > 88 || (st.velocityY > 0.42 && finalOffset > 28)) {
      triggerAnimatedClose();
    } else {
      dragYRef.current = 0;
      setDragY(0);
    }
  };

  const backdropOpacity = isClosing
    ? 0
    : !entered
      ? 0
      : Math.max(0.15, 1 - Math.max(0, dragY) / 360);

  const sheetTransform = isClosing
    ? 'translate3d(0, 100%, 0)'
    : !entered
      ? 'translate3d(0, 100%, 0)'
      : `translate3d(0, ${dragY}px, 0)`;

  const sheetTransition = isDragging
    ? 'none'
    : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)';

  return {
    scrollBodyRef,
    triggerAnimatedClose,
    backdropStyle: {
      opacity: backdropOpacity,
      transition: isDragging ? 'none' : 'opacity 240ms ease-out',
    } as React.CSSProperties,
    sheetStyle: {
      transform: sheetTransform,
      transition: sheetTransition,
    } as React.CSSProperties,
    dragHandleProps: {
      onPointerDown: handlePointerDown,
      onPointerMove: handlePointerMove,
      onPointerUp: handlePointerEnd,
      onPointerCancel: handlePointerEnd,
    },
  };
}
