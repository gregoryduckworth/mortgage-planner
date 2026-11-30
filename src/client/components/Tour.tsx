import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { placeNote, type Box } from "../tourPlacement.js";
import type { TourStep } from "../tourSteps.js";

/** Space between the highlighted area and the edge of its highlight. */
const PADDING = 6;
const RADIUS = 8;

const findTarget = (name: string): HTMLElement | null => document.querySelector<HTMLElement>(`[data-tour="${name}"]`);

const sameBox = (a: Box | null, b: Box | null): boolean =>
  a === b || (!!a && !!b && a.top === b.top && a.left === b.left && a.width === b.width && a.height === b.height);

/** A rounded rectangle as an SVG path, drawn the opposite way round to the page so it cuts a hole. */
function roundedRect({ top: y, left: x, width: w, height: h }: Box): string {
  const r = Math.min(RADIUS, w / 2, h / 2);
  return `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
}

interface Props {
  steps: TourStep[];
  onClose: () => void;
  /** Opens an editor tab, for a step whose area is on it. */
  onShowTab?: (tab: NonNullable<TourStep["tab"]>) => void;
}

/**
 * A guided tour: the page is dimmed except for one area at a time, with a note beside it. The
 * highlighted area stays usable, so people can fill in their plan as they go. Steps whose area
 * isn't on the page (say, results when nothing is compared) are left out.
 */
export function Tour({ steps, onClose, onShowTab }: Props) {
  // Which steps have their area on the page, checked once the page has updated for the tour (which
  // opens a mortgage part, so the part's steps have something to point at).
  const [available, setAvailable] = useState<TourStep[] | null>(null);
  useLayoutEffect(() => setAvailable(steps.filter((s) => findTarget(s.target))), [steps]);
  const [index, setIndex] = useState(0);
  const step = available?.[index];
  const total = available?.length ?? 0;
  const isLast = index === total - 1;

  const noteRef = useRef<HTMLDivElement>(null);
  const [hole, setHole] = useState<Box | null>(null);
  const [viewport, setViewport] = useState({ width: window.innerWidth, height: window.innerHeight });
  const [noteSize, setNoteSize] = useState({ width: 360, height: 220 });
  const titleId = useId();
  const bodyId = useId();

  useEffect(() => {
    if (available?.length === 0) onClose();
  }, [available, onClose]);

  // Open the step's tab, then bring its area into view (once the tab is showing) and move focus to
  // the note so it's read out.
  useEffect(() => {
    if (!step) return;
    if (step.tab) onShowTab?.(step.tab);
    const frame = requestAnimationFrame(() => {
      const target = findTarget(step.target);
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (target) {
        const tall = target.getBoundingClientRect().height > window.innerHeight * 0.5;
        target.scrollIntoView({ block: tall || window.innerWidth < 640 ? "start" : "center", behavior: reduceMotion ? "auto" : "smooth" });
      }
      noteRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [step, onShowTab]);

  // Follow the area as the page scrolls, resizes or changes under it.
  useEffect(() => {
    let frame = 0;
    const track = () => {
      const target = step ? findTarget(step.target) : null;
      const r = target?.getBoundingClientRect();
      const next = r ? { top: r.top - PADDING, left: r.left - PADDING, width: r.width + PADDING * 2, height: r.height + PADDING * 2 } : null;
      setHole((prev) => (sameBox(prev, next) ? prev : next));
      setViewport((prev) => (prev.width === window.innerWidth && prev.height === window.innerHeight ? prev : { width: window.innerWidth, height: window.innerHeight }));
      const note = noteRef.current;
      if (note) {
        setNoteSize((prev) => (prev.width === note.offsetWidth && prev.height === note.offsetHeight ? prev : { width: note.offsetWidth, height: note.offsetHeight }));
      }
      frame = requestAnimationFrame(track);
    };
    track();
    return () => cancelAnimationFrame(frame);
  }, [step]);

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!step) return null;

  const next = () => (isLast ? onClose() : setIndex((i) => i + 1));
  const back = () => setIndex((i) => Math.max(0, i - 1));
  // Arrow keys move between steps, but only from the note, so they still work in the page's fields.
  const onNoteKey = (event: KeyboardEvent) => {
    if (event.key === "ArrowRight") next();
    else if (event.key === "ArrowLeft") back();
  };

  const place = placeNote(hole ?? { top: viewport.height, left: 0, width: 0, height: 0 }, noteSize, viewport);
  const page = `M0 0H${viewport.width}V${viewport.height}H0Z`;

  return createPortal(
    <div className="tour">
      {/* The dimmed, greyed and softened page, with the highlighted area cut out so it stays sharp and clickable. */}
      <div className="tour-shade" aria-hidden="true" style={{ clipPath: `path(evenodd, "${hole ? `${page}${roundedRect(hole)}` : page}")` }} />
      {hole && (
        <svg className="tour-mark" width={viewport.width} height={viewport.height} aria-hidden="true">
          <rect key={index} className="tour-ring" x={hole.left} y={hole.top} width={hole.width} height={hole.height} rx={RADIUS} />
        </svg>
      )}
      <div
        ref={noteRef}
        className={`tour-note tour-note-${place.side}`}
        role="dialog"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        tabIndex={-1}
        style={{ top: place.top, left: place.left }}
        onKeyDown={onNoteKey}
      >
        <div
          className="tour-progress"
          role="progressbar"
          aria-label="Tour progress"
          aria-valuemin={1}
          aria-valuemax={total}
          aria-valuenow={index + 1}
        >
          <span style={{ width: `${((index + 1) / total) * 100}%` }} />
        </div>
        <div className="tour-head">
          <p className="tour-count">
            Step {index + 1} of {total}
          </p>
          <button type="button" className="link-button link-quiet" onClick={onClose}>
            End tour
          </button>
        </div>
        <h2 id={titleId} className="tour-title">
          {step.title}
        </h2>
        <p id={bodyId} className="tour-body">
          {step.body}
        </p>
        <div className="tour-actions">
          {index > 0 && (
            <button type="button" className="button button-quiet" onClick={back}>
              Back
            </button>
          )}
          <button type="button" className="button" onClick={next}>
            {isLast ? "Finish" : "Next"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
