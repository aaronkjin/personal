import React, { useCallback, useEffect, useMemo, useRef } from "react";

const GLITCH = "abcdefghjknopqrsuvxyz!?#$";
const NARROW_GLITCH = "ijltf!:;";
const WORD_PATTERN = /(\s+|[^\s]+)/g;
const SCRAMBLE_REQUEST_EVENT = "text-scramble-request";
const TOUCH_TAP_MOVE_TOLERANCE_PX = 10;
const RANDOM_SCRAMBLE_MIN_DELAY_MS = 1000;
const RANDOM_SCRAMBLE_MAX_DELAY_MS = 4000;
const RANDOM_SCRAMBLE_SELECTOR = "[data-scramble-random-word]";

let randomScrambleTimerId = null;
let randomScrambleSubscriptionCount = 0;

const randomChar = (pool) => pool[Math.floor(Math.random() * pool.length)];
const canHoverScramble = () =>
  typeof window !== "undefined" &&
  window.matchMedia("(hover: hover) and (pointer: fine)").matches;
const canTouchScramble = (event) => {
  if (typeof window === "undefined") {
    return false;
  }

  if (event?.pointerType) {
    return event.pointerType !== "mouse";
  }

  return window.matchMedia("(hover: none), (pointer: coarse)").matches;
};
const dispatchScrambleRequest = (element) => {
  element?.dispatchEvent?.(new Event(SCRAMBLE_REQUEST_EVENT));
};
const getRandomScrambleDelay = () =>
  RANDOM_SCRAMBLE_MIN_DELAY_MS +
  Math.random() * (RANDOM_SCRAMBLE_MAX_DELAY_MS - RANDOM_SCRAMBLE_MIN_DELAY_MS);
const isVisibleScrambleTarget = (element) => {
  const rect = element.getBoundingClientRect();

  return (
    rect.width > 0 &&
    rect.height > 0 &&
    rect.bottom >= 0 &&
    rect.right >= 0 &&
    rect.top <= window.innerHeight &&
    rect.left <= window.innerWidth
  );
};
const getRandomScrambleTarget = () => {
  if (typeof document === "undefined" || typeof window === "undefined") {
    return null;
  }

  const candidates = Array.from(
    document.querySelectorAll(RANDOM_SCRAMBLE_SELECTOR),
  ).filter(isVisibleScrambleTarget);

  if (!candidates.length) {
    return null;
  }

  return candidates[(Math.random() * candidates.length) | 0];
};
const scheduleRandomScramble = () => {
  if (
    typeof window === "undefined" ||
    document.hidden ||
    randomScrambleTimerId !== null ||
    randomScrambleSubscriptionCount <= 0
  ) {
    return;
  }

  randomScrambleTimerId = window.setTimeout(() => {
    randomScrambleTimerId = null;
    if (!document.hidden) {
      dispatchScrambleRequest(getRandomScrambleTarget());
    }
    scheduleRandomScramble();
  }, getRandomScrambleDelay());
};
const clearRandomScrambleTimer = () => {
  if (randomScrambleTimerId !== null) {
    window.clearTimeout(randomScrambleTimerId);
    randomScrambleTimerId = null;
  }
};
const handleScrambleVisibilityChange = () => {
  // Discard background work and wait a fresh delay when the tab returns.
  clearRandomScrambleTimer();
  scheduleRandomScramble();
};
const subscribeRandomScramble = () => {
  if (typeof window === "undefined") {
    return () => {};
  }

  randomScrambleSubscriptionCount += 1;
  if (randomScrambleSubscriptionCount === 1) {
    document.addEventListener("visibilitychange", handleScrambleVisibilityChange);
  }
  scheduleRandomScramble();

  return () => {
    randomScrambleSubscriptionCount = Math.max(
      0,
      randomScrambleSubscriptionCount - 1,
    );

    if (!randomScrambleSubscriptionCount) {
      clearRandomScrambleTimer();
      document.removeEventListener("visibilitychange", handleScrambleVisibilityChange);
    }
  };
};
const isInteractiveTarget = (target) =>
  target?.closest?.("a, button, input, textarea, select, [role='button']");
const getPointerPoint = (event) => ({
  x: event.clientX,
  y: event.clientY,
});
const isTapGesture = (start, event) => {
  if (!start) {
    return false;
  }

  return (
    Math.hypot(event.clientX - start.x, event.clientY - start.y) <=
    TOUCH_TAP_MOVE_TOLERANCE_PX
  );
};
const getScrambleDuration = (duration, mobileDuration) => {
  if (
    typeof window !== "undefined" &&
    mobileDuration !== undefined &&
    window.matchMedia("(max-width: 767px)").matches
  ) {
    return mobileDuration;
  }

  return duration;
};

const flattenChildren = (children) => {
  const parts = [];

  const visit = (node) => {
    if (node === null || node === undefined || typeof node === "boolean") {
      return;
    }

    if (typeof node === "string" || typeof node === "number") {
      parts.push({ type: "text", text: String(node) });
      return;
    }

    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }

    if (!React.isValidElement(node)) {
      return;
    }

    const { children: elementChildren, ...props } = node.props;

    if (node.type === "a") {
      parts.push({
        type: "link",
        props,
        text: flattenChildren(elementChildren)
          .map((part) => part.text)
          .join(""),
      });
      return;
    }

    visit(elementChildren);
  };

  visit(children);
  return parts;
};

const splitWords = (text) => text.match(WORD_PATTERN) || [];

const ScramblePiece = ({
  text,
  duration,
  mobileDuration,
  onMouseEnter,
  onPointerDown,
  onPointerUp,
  className = "",
  isWord = false,
  enableTouchBrush = false,
  enableRandomScramble = false,
}) => {
  const pieceRef = useRef(null);

  useEffect(() => {
    const element = pieceRef.current;
    const letters = Array.from(element.querySelectorAll(".scramble-letter"));
    const pools = Array.from(text, (ch) =>
      /[ilIjtfr.,!':;]/.test(ch) ? NARROW_GLITCH : GLITCH,
    );
    let frame = null;

    const settle = () => {
      if (frame !== null) {
        cancelAnimationFrame(frame);
        frame = null;
      }
      document.removeEventListener("visibilitychange", settle);
      for (const letter of letters) {
        letter.removeAttribute("data-char");
      }
    };

    const start = () => {
      if (document.hidden || frame !== null || !text.trim()) {
        return;
      }

      const started = performance.now();
      const revealDuration = getScrambleDuration(duration, mobileDuration);
      let revealed = 0;

      // Only the visual overlay changes. The original letters hold their widths.
      const animate = (now) => {
        const progress = (now - started) / revealDuration;
        if (document.hidden || progress >= 1) {
          settle();
          return;
        }

        const count = Math.floor(progress * letters.length);
        while (revealed < count) {
          letters[revealed++].removeAttribute("data-char");
        }
        for (let i = revealed; i < letters.length; i++) {
          if (letters[i].textContent !== " ") {
            letters[i].dataset.char = randomChar(pools[i]);
          }
        }
        frame = requestAnimationFrame(animate);
      };

      document.addEventListener("visibilitychange", settle);
      animate(started);
    };

    element.addEventListener(SCRAMBLE_REQUEST_EVENT, start);
    return () => {
      element.removeEventListener(SCRAMBLE_REQUEST_EVENT, start);
      settle();
    };
  }, [duration, mobileDuration, text]);

  return (
    <span
      ref={pieceRef}
      className={className}
      onMouseEnter={onMouseEnter}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      aria-label={text}
      data-scramble-piece=""
      data-scramble-word={isWord ? "" : undefined}
      data-scramble-brush-word={enableTouchBrush ? "" : undefined}
      data-scramble-random-word={enableRandomScramble ? "" : undefined}
    >
      <span className="scramble-placeholder" aria-hidden="true">
        {text}
      </span>
      <span className="scramble-animated" aria-hidden="true">
        {Array.from(text, (ch, index) => (
          <span
            key={index}
            className="scramble-letter"
            style={{ "--scramble-delay": `${-index * 0.05}s` }}
          >
            {ch}
          </span>
        ))}
      </span>
    </span>
  );
};

const TextScramble = ({
  children,
  delay = 0,
  revealDuration = 600,
  mobileRevealDuration,
  className = "",
  rescrambleOnHover = false,
  rescrambleOnTouch = false,
  scrambleOnMount = false,
  scrambleOnWordHover = false,
  scrambleOnWordTouch = false,
  scrambleOnWordTouchMove = false,
  allowRandomScramble = true,
}) => {
  const rootRef = useRef(null);
  const fullTouchStartRef = useRef(null);
  const wordTouchStartRef = useRef(null);
  const parts = useMemo(() => flattenChildren(children), [children]);
  const isRandomScrambleEnabled =
    allowRandomScramble && (rescrambleOnHover || scrambleOnWordHover);

  const triggerFullScramble = useCallback(() => {
    rootRef.current
      ?.querySelectorAll("[data-scramble-piece]")
      .forEach(dispatchScrambleRequest);
  }, []);

  const triggerWordScramble = useCallback((event) => {
    if (canHoverScramble()) {
      dispatchScrambleRequest(event.currentTarget);
    }
  }, []);

  useEffect(() => {
    if (!scrambleOnMount) {
      return undefined;
    }

    const timeoutId = setTimeout(triggerFullScramble, delay);
    return () => clearTimeout(timeoutId);
  }, [delay, scrambleOnMount, triggerFullScramble]);

  useEffect(() => {
    if (!isRandomScrambleEnabled) {
      return undefined;
    }

    return subscribeRandomScramble();
  }, [isRandomScrambleEnabled]);

  const handleMouseEnter = useCallback(() => {
    if (!rescrambleOnHover || scrambleOnWordHover || !canHoverScramble()) {
      return;
    }

    triggerFullScramble();
  }, [rescrambleOnHover, scrambleOnWordHover, triggerFullScramble]);

  const handlePointerDown = useCallback(
    (event) => {
      if (
        !rescrambleOnTouch ||
        !canTouchScramble(event) ||
        isInteractiveTarget(event.target)
      ) {
        return;
      }

      fullTouchStartRef.current = getPointerPoint(event);
    },
    [rescrambleOnTouch],
  );

  const handlePointerUp = useCallback(
    (event) => {
      const start = fullTouchStartRef.current;
      fullTouchStartRef.current = null;

      if (
        !rescrambleOnTouch ||
        !canTouchScramble(event) ||
        isInteractiveTarget(event.target) ||
        !isTapGesture(start, event)
      ) {
        return;
      }

      triggerFullScramble();
    },
    [rescrambleOnTouch, triggerFullScramble],
  );

  const handleWordPointerDown = useCallback(
    (event) => {
      if (
        !scrambleOnWordTouch ||
        !canTouchScramble(event) ||
        isInteractiveTarget(event.target)
      ) {
        return;
      }

      wordTouchStartRef.current = {
        ...getPointerPoint(event),
        target: event.currentTarget,
      };
    },
    [scrambleOnWordTouch],
  );

  const handleWordPointerUp = useCallback(
    (event) => {
      const start = wordTouchStartRef.current;
      wordTouchStartRef.current = null;

      if (
        !scrambleOnWordTouch ||
        !canTouchScramble(event) ||
        isInteractiveTarget(event.target) ||
        !isTapGesture(start, event)
      ) {
        return;
      }

      dispatchScrambleRequest(start.target || event.currentTarget);
    },
    [scrambleOnWordTouch],
  );

  const handleWordPointerMove = useCallback(
    (event) => {
      if (!scrambleOnWordTouchMove || !canTouchScramble(event)) {
        return;
      }

      const target = document.elementFromPoint(event.clientX, event.clientY);

      if (isInteractiveTarget(target)) {
        return;
      }

      dispatchScrambleRequest(target?.closest?.("[data-scramble-brush-word]"));
    },
    [scrambleOnWordTouchMove],
  );

  return (
    <span
      ref={rootRef}
      className={`scramble-text ${className}`}
      onMouseEnter={handleMouseEnter}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerMove={handleWordPointerMove}
    >
      {parts.map((part, partIndex) => {
        if (part.type === "link") {
          return (
            <a key={partIndex} {...part.props}>
              {part.text}
            </a>
          );
        }

        if (scrambleOnWordHover) {
          return splitWords(part.text).map((word, wordIndex) => {
            const key = `${partIndex}-${wordIndex}`;

            if (!word.trim()) {
              return <React.Fragment key={key}>{word}</React.Fragment>;
            }

            return (
              <ScramblePiece
                key={key}
                text={word}
                duration={revealDuration}
                mobileDuration={mobileRevealDuration}
                className="scramble-piece scramble-word"
                isWord
                enableTouchBrush={scrambleOnWordTouchMove}
                enableRandomScramble={isRandomScrambleEnabled}
                onMouseEnter={triggerWordScramble}
                onPointerDown={
                  scrambleOnWordTouch ? handleWordPointerDown : undefined
                }
                onPointerUp={
                  scrambleOnWordTouch ? handleWordPointerUp : undefined
                }
              />
            );
          });
        }

        return (
          <ScramblePiece
            key={partIndex}
            text={part.text}
            duration={revealDuration}
            mobileDuration={mobileRevealDuration}
            className="scramble-piece"
            enableRandomScramble={isRandomScrambleEnabled}
          />
        );
      })}
    </span>
  );
};

export default TextScramble;
