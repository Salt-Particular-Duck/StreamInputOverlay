/**
 * Layout editor. Edits one layout at a time and saves it through the agent's API; overlays
 * showing that layout in OBS update as soon as it is saved.
 *
 * Key presses on this page come from the browser (only while the page is focused) and are
 * used to add keys and to try the look. The editor never sees the agent's global input.
 */
import {
  DEFAULT_THEME,
  DEFAULT_UNIT_PX,
  FONT_NAMES,
  type FontId,
  getPreset,
  keyLabel,
  type Layout,
  LAYOUT_ID_PATTERN,
  MAX_LABEL_LENGTH,
  MOUSE_SIZE,
  parseThemeFile,
  showsMouse,
  standardKeys,
  type Theme,
  THEME_PRESETS,
  themeVars,
  toEditable,
  toThemeFile,
  UNIT_RANGE,
} from "@sio/core";
import { render } from "preact";
import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import { deleteLayout, getLayout, listLayouts, overlayUrl, saveLayout } from "../api";
import { GAP, labelOf, overlaySizePx } from "../overlay-view";
import {
  addKey,
  joinColor,
  moveKey,
  moveMouse,
  newLayout,
  normalize,
  removeKey,
  resizeKey,
  setLabel,
  slugify,
  splitColor,
  uniqueId,
} from "./model";

const MOUSE = "mouse";
const HISTORY_LIMIT = 100;
const KEY_CODE = /^[A-Za-z0-9]{1,32}$/;

type Status = { kind: "idle" | "saving" | "saved" | "error"; text: string };

/** Inline CSS from a map of properties (custom properties included). */
const css = (vars: Record<string, string | number>) =>
  Object.entries(vars)
    .map(([k, v]) => `${k}:${v}`)
    .join(";");

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName));

function App() {
  const [layout, setLayoutState] = useState<Layout | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [taken, setTaken] = useState<string[]>([]);
  const [idEdited, setIdEdited] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: "idle", text: "" });
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pressed, setPressed] = useState<Set<string>>(new Set());
  const [capturing, setCapturing] = useState(false);
  const past = useRef<Layout[]>([]);
  const future = useRef<Layout[]>([]);

  // --- Loading ---
  useEffect(() => {
    void (async () => {
      const params = new URLSearchParams(location.search);
      try {
        const entries = await listLayouts().catch(() => []);
        const ids = entries.map((e) => e.layout.id);
        setTaken(ids);
        const id = params.get("layout");
        const from = params.get("from");
        if (id && !getPreset(id)) {
          const loaded = await getLayout(id);
          if (!loaded) throw new Error(`There is no saved layout called "${id}".`);
          setLayoutState(toEditable(loaded, loaded.id, loaded.name));
          setSavedId(loaded.id);
          setIdEdited(true);
        } else {
          setLayoutState(newLayout(from ?? id, ids));
          setDirty(true);
        }
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : String(err));
      }
    })();
  }, []);

  /** Applies an edit, recording it for undo. */
  const edit = useCallback((fn: (l: Layout) => Layout, record = true) => {
    setLayoutState((current) => {
      if (!current) return current;
      const next = fn(current);
      if (next === current) return current;
      if (record) {
        past.current = [...past.current.slice(-HISTORY_LIMIT + 1), current];
        future.current = [];
      }
      return next;
    });
    setDirty(true);
    setStatus((s) => (s.kind === "saved" ? { kind: "idle", text: "" } : s));
  }, []);

  const undo = useCallback(() => {
    setLayoutState((current) => {
      const prev = past.current.at(-1);
      if (!current || !prev) return current;
      past.current = past.current.slice(0, -1);
      future.current = [current, ...future.current];
      setDirty(true);
      return prev;
    });
  }, []);

  const redo = useCallback(() => {
    setLayoutState((current) => {
      const [next, ...rest] = future.current;
      if (!current || !next) return current;
      future.current = rest;
      past.current = [...past.current, current];
      setDirty(true);
      return next;
    });
  }, []);

  // --- Keyboard: add keys, try the look, undo ---
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      if (capturing) {
        e.preventDefault();
        if (e.code === "Escape") return setCapturing(false);
        if (KEY_CODE.test(e.code)) {
          edit((l) => addKey(l, e.code));
          setSelected(e.code);
        }
        setCapturing(false);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.code === "KeyZ") {
        e.preventDefault();
        return e.shiftKey ? redo() : undo();
      }
      if ((e.ctrlKey || e.metaKey) && e.code === "KeyY") {
        e.preventDefault();
        return redo();
      }
      if (e.code) setPressed((p) => new Set(p).add(`key:${e.code}`));
    };
    const up = (e: KeyboardEvent) =>
      setPressed((p) => {
        const n = new Set(p);
        n.delete(`key:${e.code}`);
        return n;
      });
    const clear = () => setPressed(new Set());
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clear);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
    };
  }, [capturing, edit, undo, redo]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  if (loadError) {
    return (
      <div class="editor-message">
        <h1>Can't open this layout</h1>
        <p>{loadError}</p>
        <a class="button" href="/">
          Back to layouts
        </a>
      </div>
    );
  }
  if (!layout) return <div class="editor-message">Loading…</div>;

  const idValid = LAYOUT_ID_PATTERN.test(layout.id) && !getPreset(layout.id);
  const idTaken = !savedId && taken.includes(layout.id);

  async function save() {
    if (!layout) return;
    if (!idValid) return setStatus({ kind: "error", text: "Choose a valid ID first." });
    if (idTaken) {
      return setStatus({ kind: "error", text: `"${layout.id}" is already used. Pick another ID.` });
    }
    setStatus({ kind: "saving", text: "Saving…" });
    try {
      const saved = await saveLayout(normalize(layout));
      setLayoutState(toEditable(saved, saved.id, saved.name));
      if (!savedId) {
        setSavedId(saved.id);
        setTaken((t) => [...t, saved.id]);
        history.replaceState(null, "", `?layout=${encodeURIComponent(saved.id)}`);
      }
      setIdEdited(true);
      setDirty(false);
      setStatus({ kind: "saved", text: "Saved. Overlays in OBS have updated." });
    } catch (err) {
      setStatus({ kind: "error", text: err instanceof Error ? err.message : String(err) });
    }
  }

  return (
    <div class="editor">
      <Header
        layout={layout}
        savedId={savedId}
        dirty={dirty}
        status={status}
        idValid={idValid}
        idTaken={idTaken}
        canUndo={past.current.length > 0}
        canRedo={future.current.length > 0}
        onUndo={undo}
        onRedo={redo}
        onName={(name) =>
          edit(
            (l) => ({
              ...l,
              name,
              id: savedId || idEdited ? l.id : uniqueId(slugify(name || "layout"), taken),
            }),
            false,
          )
        }
        onId={(id) => {
          setIdEdited(true);
          edit((l) => ({ ...l, id }), false);
        }}
        onSave={save}
        onDeleted={() => {
          setDirty(false);
          location.href = "/";
        }}
      />
      <div class="editor-body">
        <aside class="panel">
          <KeysPanel
            layout={layout}
            selected={selected}
            capturing={capturing}
            onCapture={() => {
              // Blur the button so Space or Enter is captured instead of clicking it again.
              (document.activeElement as HTMLElement | null)?.blur();
              setCapturing((c) => !c);
            }}
            onAdd={(key) => {
              edit((l) => addKey(l, key));
              setSelected(key);
            }}
            edit={edit}
            onDeselect={() => setSelected(null)}
          />
        </aside>
        <Canvas
          layout={layout}
          selected={selected}
          pressed={pressed}
          onSelect={setSelected}
          edit={edit}
        />
        <aside class="panel">
          <ThemePanel layout={layout} edit={edit} />
        </aside>
      </div>
    </div>
  );
}

// --- Header ---

function Header(props: {
  layout: Layout;
  savedId: string | null;
  dirty: boolean;
  status: Status;
  idValid: boolean;
  idTaken: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo(): void;
  onRedo(): void;
  onName(name: string): void;
  onId(id: string): void;
  onSave(): void;
  onDeleted(): void;
}) {
  const { layout, savedId, status } = props;
  const size = overlaySizePx(layout);
  const [copied, setCopied] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const url = savedId ? overlayUrl(savedId) : null;

  return (
    <header class="editor-header">
      <a class="back" href="/">
        ← Layouts
      </a>
      <label class="field name">
        <span>Name</span>
        <input
          value={layout.name}
          maxLength={60}
          onInput={(e) => props.onName(e.currentTarget.value)}
        />
      </label>
      <label class="field id">
        <span>ID {savedId ? "(fixed once saved)" : "(used in the URL)"}</span>
        <input
          value={layout.id}
          maxLength={40}
          readOnly={!!savedId}
          aria-invalid={!props.idValid || props.idTaken}
          onInput={(e) => props.onId(e.currentTarget.value.toLowerCase())}
        />
      </label>
      <div class="header-actions">
        <button
          type="button"
          class="button secondary"
          disabled={!props.canUndo}
          onClick={props.onUndo}
          title="Undo (Ctrl+Z)"
        >
          Undo
        </button>
        <button
          type="button"
          class="button secondary"
          disabled={!props.canRedo}
          onClick={props.onRedo}
          title="Redo (Ctrl+Y)"
        >
          Redo
        </button>
        <button
          type="button"
          class="button"
          disabled={status.kind === "saving" || (!props.dirty && !!savedId)}
          onClick={props.onSave}
        >
          {savedId ? "Save" : "Save layout"}
        </button>
      </div>
      <div class="header-info">
        <span class="size">
          OBS size: {size.width} × {size.height} px
        </span>
        {url && (
          <span class="url">
            <code>{url}</code>
            <button
              type="button"
              class="link"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(url);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                } catch {
                  // clipboard blocked: the URL is shown and selectable
                }
              }}
            >
              {copied ? "Copied" : "Copy URL"}
            </button>
          </span>
        )}
        {!props.idValid && (
          <span class="status error">IDs use lowercase letters, digits and dashes.</span>
        )}
        {props.idTaken && <span class="status error">That ID is already used.</span>}
        {status.text && <span class={`status ${status.kind}`}>{status.text}</span>}
        {savedId &&
          (confirmDelete ? (
            <span class="confirm">
              Delete this layout?{" "}
              <button
                type="button"
                class="link danger"
                onClick={async () => {
                  try {
                    await deleteLayout(savedId);
                    props.onDeleted();
                  } catch {
                    setConfirmDelete(false);
                  }
                }}
              >
                Delete
              </button>{" "}
              <button type="button" class="link" onClick={() => setConfirmDelete(false)}>
                Cancel
              </button>
            </span>
          ) : (
            <button type="button" class="link danger" onClick={() => setConfirmDelete(true)}>
              Delete layout
            </button>
          ))}
      </div>
    </header>
  );
}

// --- Canvas ---

interface Drag {
  target: string;
  startX: number;
  startY: number;
  origX: number;
  origY: number;
  recorded: boolean;
}

function Canvas(props: {
  layout: Layout;
  selected: string | null;
  pressed: Set<string>;
  onSelect(id: string | null): void;
  edit(fn: (l: Layout) => Layout, record?: boolean): void;
}) {
  const { layout, selected, pressed, edit } = props;
  const unit = layout.unit ?? DEFAULT_UNIT_PX;
  const drag = useRef<Drag | null>(null);
  const keys = layout.keys.map((key) => ({ key, ...layout.placements![key]! }));
  const mouse =
    showsMouse(layout) && layout.mouse.x !== undefined && layout.mouse.y !== undefined
      ? { x: layout.mouse.x, y: layout.mouse.y, ...MOUSE_SIZE }
      : null;

  const items = [...keys, ...(mouse ? [mouse] : [])];
  const stageW = Math.max(20, ...items.map((r) => r.x + r.w + 2));
  const stageH = Math.max(8, ...items.map((r) => r.y + r.h + 2));

  const startDrag = (e: PointerEvent, target: string, x: number, y: number) => {
    e.stopPropagation();
    props.onSelect(target);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = {
      target,
      startX: e.clientX,
      startY: e.clientY,
      origX: x,
      origY: y,
      recorded: false,
    };
  };

  const onMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = (e.clientX - d.startX) / unit;
    const dy = (e.clientY - d.startY) / unit;
    if (!d.recorded && Math.abs(dx) < 0.1 && Math.abs(dy) < 0.1) return;
    const record = !d.recorded; // one undo step per drag
    d.recorded = true;
    edit(
      (l) =>
        d.target === MOUSE
          ? moveMouse(l, d.origX + dx, d.origY + dy)
          : moveKey(l, d.target, d.origX + dx, d.origY + dy),
      record,
    );
  };

  const endDrag = () => {
    drag.current = null;
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (!selected) return;
    const step = e.shiftKey ? 1 : 0.25;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const mv = moves[e.code];
    if (mv) {
      e.preventDefault();
      e.stopPropagation();
      edit((l) => {
        if (selected === MOUSE)
          return moveMouse(l, (l.mouse.x ?? 0) + mv[0], (l.mouse.y ?? 0) + mv[1]);
        const r = l.placements?.[selected];
        return r ? moveKey(l, selected, r.x + mv[0], r.y + mv[1]) : l;
      });
    } else if ((e.code === "Delete" || e.code === "Backspace") && selected !== MOUSE) {
      e.preventDefault();
      e.stopPropagation();
      edit((l) => removeKey(l, selected));
      props.onSelect(null);
    }
  };

  const themeStyle = css({ "--u": `${unit}px`, ...themeVars(layout.theme ?? DEFAULT_THEME) });
  const box = (r: { x: number; y: number; w: number; h: number }) =>
    css({
      left: `${r.x * unit}px`,
      top: `${r.y * unit}px`,
      width: `${r.w * unit - GAP * unit}px`,
      height: `${r.h * unit - GAP * unit}px`,
    });
  const down = (id: string) => (pressed.has(id) ? " down" : "");

  return (
    <div class="canvas-wrap">
      <div
        class="canvas"
        tabIndex={0}
        aria-label="Layout canvas. Drag keys to move them; arrow keys nudge the selected key."
        style={css({ "--grid": `${unit}px` })}
        onPointerDown={() => props.onSelect(null)}
        onPointerMove={onMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={onKeyDown}
      >
        <div class="overlay editing" style={themeStyle}>
          <div
            class="stage"
            style={css({ width: `${stageW * unit}px`, height: `${stageH * unit}px` })}
          >
            {keys.map((k) => {
              const label = labelOf(layout, k.key);
              return (
                <div
                  key={k.key}
                  class={`key${down(`key:${k.key}`)}${selected === k.key ? " selected" : ""}`}
                  style={box(k)}
                  title={k.key}
                  onPointerDown={(e) => startDrag(e, k.key, k.x, k.y)}
                >
                  <div class={label.length > 3 ? "label small" : "label"}>{label}</div>
                </div>
              );
            })}
            {mouse && (
              <div
                class={`mouse${selected === MOUSE ? " selected" : ""}`}
                style={box(mouse)}
                title="Mouse"
                onPointerDown={(e) => startDrag(e, MOUSE, mouse.x, mouse.y)}
              >
                {layout.mouse.buttons && (
                  <>
                    <div class="mbtn left" />
                    <div class="mbtn right" />
                    <div class="mbtn side back" />
                    <div class="mbtn side forward" />
                  </>
                )}
                <div class="wheel">
                  {layout.mouse.wheel && (
                    <>
                      <div class="notch notch-up" />
                      <div class="notch notch-down" />
                    </>
                  )}
                </div>
                {layout.mouse.movement && (
                  <div class="pad">
                    <div class="beam" />
                    <div class="stick" />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
      <p class="hint">
        Drag to move · Arrow keys nudge (Shift for 1 key) · Delete removes · Press keys to try the
        look
      </p>
    </div>
  );
}

// --- Keys panel ---

function KeysPanel(props: {
  layout: Layout;
  selected: string | null;
  capturing: boolean;
  onCapture(): void;
  onAdd(key: string): void;
  onDeselect(): void;
  edit(fn: (l: Layout) => Layout, record?: boolean): void;
}) {
  const { layout, selected, edit } = props;
  const available = useMemo(
    () => standardKeys().filter((k) => !layout.keys.includes(k)),
    [layout.keys],
  );
  const rect = selected && selected !== MOUSE ? layout.placements?.[selected] : undefined;

  return (
    <>
      <section>
        <h2>Add keys</h2>
        <button
          type="button"
          class={`button wide${props.capturing ? " capturing" : ""}`}
          onClick={props.onCapture}
        >
          {props.capturing ? "Press any key… (Esc to cancel)" : "Press a key to add it"}
        </button>
        <select
          class="wide"
          value=""
          aria-label="Add a key from the list"
          onChange={(e) => {
            const key = e.currentTarget.value;
            if (key) props.onAdd(key);
            e.currentTarget.value = "";
          }}
        >
          <option value="">Or pick from the list…</option>
          {available.map((k) => (
            <option key={k} value={k}>
              {keyLabel(k)} ({k})
            </option>
          ))}
        </select>
        <p class="muted">{layout.keys.length} keys in this layout.</p>
      </section>

      {selected && selected !== MOUSE && rect && (
        <section>
          <h2>Selected key</h2>
          <p class="key-id">
            <code>{selected}</code>
          </p>
          <label class="field">
            <span>Label</span>
            <input
              value={layout.labels?.[selected] ?? ""}
              placeholder={keyLabel(selected)}
              maxLength={MAX_LABEL_LENGTH}
              onInput={(e) => edit((l) => setLabel(l, selected, e.currentTarget.value), false)}
            />
          </label>
          <div class="grid-2">
            <NumberField
              label="Width"
              value={rect.w}
              min={0.5}
              max={10}
              onChange={(w) => edit((l) => resizeKey(l, selected, w, rect.h))}
            />
            <NumberField
              label="Height"
              value={rect.h}
              min={0.5}
              max={10}
              onChange={(h) => edit((l) => resizeKey(l, selected, rect.w, h))}
            />
            <NumberField
              label="X"
              value={rect.x}
              min={0}
              max={60}
              onChange={(x) => edit((l) => moveKey(l, selected, x, rect.y))}
            />
            <NumberField
              label="Y"
              value={rect.y}
              min={0}
              max={60}
              onChange={(y) => edit((l) => moveKey(l, selected, rect.x, y))}
            />
          </div>
          <button
            type="button"
            class="button secondary danger wide"
            onClick={() => {
              edit((l) => removeKey(l, selected));
              props.onDeselect();
            }}
          >
            Remove key
          </button>
        </section>
      )}

      <section>
        <h2>Mouse</h2>
        <Toggle
          label="Mouse buttons"
          checked={layout.mouse.buttons}
          onChange={(v) => edit((l) => withMouse(l, { buttons: v }))}
        />
        <Toggle
          label="Scroll wheel"
          checked={layout.mouse.wheel}
          onChange={(v) => edit((l) => withMouse(l, { wheel: v }))}
        />
        <Toggle
          label="Movement direction"
          checked={layout.mouse.movement}
          onChange={(v) => edit((l) => withMouse(l, { movement: v }))}
        />
        <p class="muted">
          Movement direction shows which way the mouse is moving, never where the cursor is. Drag
          the mouse on the canvas to move it.
        </p>
      </section>
    </>
  );
}

/** Changes mouse settings, placing the mouse beside the keys when it first appears. */
function withMouse(l: Layout, change: Partial<Layout["mouse"]>): Layout {
  const mouse = { ...l.mouse, ...change };
  if (showsMouse({ ...l, mouse }) && (mouse.x === undefined || mouse.y === undefined)) {
    const rects = l.keys.flatMap((k) => (l.placements?.[k] ? [l.placements[k]] : []));
    const right = rects.length ? Math.max(...rects.map((r) => r.x + r.w)) : 0;
    const bottom = rects.length ? Math.max(...rects.map((r) => r.y + r.h)) : MOUSE_SIZE.h;
    mouse.x = right ? right + 0.5 : 0;
    mouse.y = Math.max(0, bottom - MOUSE_SIZE.h);
  }
  return { ...l, mouse };
}

// --- Theme panel ---

function ThemePanel(props: {
  layout: Layout;
  edit(fn: (l: Layout) => Layout, record?: boolean): void;
}) {
  const { layout, edit } = props;
  const theme = layout.theme ?? DEFAULT_THEME;
  const [importError, setImportError] = useState<string | null>(null);
  const set = (change: Partial<Theme>, record = true) =>
    edit((l) => ({ ...l, theme: { ...(l.theme ?? DEFAULT_THEME), ...change } }), record);

  const exportTheme = () => {
    const blob = new Blob([JSON.stringify(toThemeFile(layout.name, theme), null, 2)], {
      type: "application/json",
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${slugify(layout.name)}.theme.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const importTheme = async (file: File | undefined) => {
    setImportError(null);
    if (!file) return;
    try {
      const parsed = parseThemeFile(JSON.parse(await file.text()));
      if (!parsed) throw new Error();
      edit((l) => ({ ...l, theme: parsed.theme }));
    } catch {
      setImportError("That file is not a StreamInputOverlay theme.");
    }
  };

  return (
    <>
      <section>
        <h2>Theme</h2>
        <div class="presets">
          {THEME_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              class="preset"
              style={css(themeVars(p.theme))}
              onClick={() => edit((l) => ({ ...l, theme: p.theme }))}
            >
              <span class="swatch" />
              {p.name}
            </button>
          ))}
        </div>
      </section>

      <section>
        <h2>Keys</h2>
        <ColorField
          label="Background"
          value={theme.keyBg}
          onChange={(keyBg, r) => set({ keyBg }, r)}
        />
        <ColorField
          label="Border"
          value={theme.keyBorder}
          onChange={(keyBorder, r) => set({ keyBorder }, r)}
        />
        <ColorField
          label="Text"
          value={theme.keyText}
          onChange={(keyText, r) => set({ keyText }, r)}
        />
        <h3>Pressed</h3>
        <ColorField
          label="Background"
          value={theme.keyBgDown}
          onChange={(keyBgDown, r) => set({ keyBgDown }, r)}
        />
        <ColorField
          label="Border"
          value={theme.keyBorderDown}
          onChange={(keyBorderDown, r) => set({ keyBorderDown }, r)}
        />
        <ColorField
          label="Text"
          value={theme.keyTextDown}
          onChange={(keyTextDown, r) => set({ keyTextDown }, r)}
        />
        <Toggle
          label="Glow"
          checked={theme.glow !== null}
          onChange={(on) => set({ glow: on ? (DEFAULT_THEME.glow ?? "#ffffff99") : null })}
        />
        {theme.glow !== null && (
          <ColorField
            label="Glow colour"
            value={theme.glow}
            onChange={(glow, r) => set({ glow }, r)}
          />
        )}
      </section>

      <section>
        <h2>Shape and text</h2>
        <Range
          label="Corner radius"
          value={theme.radius}
          min={0}
          max={0.5}
          step={0.02}
          onChange={(radius, r) => set({ radius }, r)}
        />
        <label class="field">
          <span>Font</span>
          <select
            value={theme.font}
            onChange={(e) => set({ font: e.currentTarget.value as FontId })}
          >
            {Object.entries(FONT_NAMES).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <Range
          label="Text size"
          value={theme.fontSize}
          min={0.2}
          max={0.5}
          step={0.01}
          onChange={(fontSize, r) => set({ fontSize }, r)}
        />
        <Toggle label="Bold text" checked={theme.bold} onChange={(bold) => set({ bold })} />
      </section>

      <section>
        <h2>Animation and size</h2>
        <Range
          label="Press speed"
          unit="ms"
          value={theme.pressMs}
          min={0}
          max={300}
          step={10}
          onChange={(pressMs, r) => set({ pressMs }, r)}
        />
        <Range
          label="Release fade"
          unit="ms"
          value={theme.releaseMs}
          min={0}
          max={800}
          step={10}
          onChange={(releaseMs, r) => set({ releaseMs }, r)}
        />
        <Range
          label="Key size"
          unit="px"
          value={layout.unit ?? DEFAULT_UNIT_PX}
          min={UNIT_RANGE.min}
          max={96}
          step={4}
          onChange={(unit, r) => edit((l) => ({ ...l, unit }), r)}
        />
      </section>

      <section>
        <h2>Share</h2>
        <div class="grid-2">
          <button type="button" class="button secondary" onClick={exportTheme}>
            Export theme
          </button>
          <label class="button secondary file">
            Import theme
            <input
              type="file"
              accept=".json,application/json"
              onChange={(e) => {
                void importTheme(e.currentTarget.files?.[0]);
                e.currentTarget.value = "";
              }}
            />
          </label>
        </div>
        {importError && <p class="status error">{importError}</p>}
      </section>
    </>
  );
}

// --- Small controls ---

function Toggle(props: { label: string; checked: boolean; onChange(v: boolean): void }) {
  return (
    <label class="toggle">
      <input
        type="checkbox"
        checked={props.checked}
        onChange={(e) => props.onChange(e.currentTarget.checked)}
      />
      <span>{props.label}</span>
    </label>
  );
}

function NumberField(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange(v: number): void;
}) {
  return (
    <label class="field">
      <span>{props.label}</span>
      <input
        type="number"
        step={0.25}
        min={props.min}
        max={props.max}
        value={props.value}
        onChange={(e) => {
          const v = Number(e.currentTarget.value);
          if (Number.isFinite(v)) props.onChange(v);
        }}
      />
    </label>
  );
}

/**
 * Records one undo step per interaction: the first live update of a drag records the value
 * from before the drag; later updates in the same drag do not.
 */
function useInteraction() {
  const active = useRef(false);
  return {
    live: () => {
      const first = !active.current;
      active.current = true;
      return first;
    },
    end: () => {
      active.current = false;
    },
  };
}

/** A slider that updates live and records one undo step per drag. */
function Range(props: {
  label: string;
  unit?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange(v: number, record: boolean): void;
}) {
  const step = useInteraction();
  return (
    <label class="field range">
      <span>
        {props.label}{" "}
        <output>
          {props.unit ? `${Math.round(props.value)} ${props.unit}` : props.value.toFixed(2)}
        </output>
      </span>
      <input
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        onInput={(e) => props.onChange(Number(e.currentTarget.value), step.live())}
        onChange={step.end}
      />
    </label>
  );
}

/** A colour with transparency: a colour picker plus an opacity slider. */
function ColorField(props: {
  label: string;
  value: string;
  onChange(v: string, record: boolean): void;
}) {
  const { rgb, alpha } = splitColor(props.value);
  const step = useInteraction();
  return (
    <div class="color-field">
      <span>{props.label}</span>
      <input
        type="color"
        value={rgb}
        aria-label={`${props.label} colour`}
        onInput={(e) => props.onChange(joinColor(e.currentTarget.value, alpha), step.live())}
        onChange={step.end}
      />
      <input
        type="range"
        min={0}
        max={100}
        value={Math.round(alpha * 100)}
        aria-label={`${props.label} opacity`}
        title={`Opacity ${Math.round(alpha * 100)}%`}
        onInput={(e) =>
          props.onChange(joinColor(rgb, Number(e.currentTarget.value) / 100), step.live())
        }
        onChange={step.end}
      />
    </div>
  );
}

render(<App />, document.getElementById("app")!);
