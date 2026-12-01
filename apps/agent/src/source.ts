import type { InputEvent } from "@sio/core";

export type InputListener = (event: InputEvent) => void;

/**
 * Something that produces input events: the real global hook, or a fake for tests and demos.
 * Events are passed straight to listeners and never stored.
 */
export abstract class InputSource {
  private listeners = new Set<InputListener>();

  abstract start(): Promise<void>;
  abstract stop(): void;

  onInput(listener: InputListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  protected emit(event: InputEvent): void {
    for (const l of this.listeners) l(event);
  }
}

/** A source driven by code. Used by tests. */
export class FakeSource extends InputSource {
  async start(): Promise<void> {}
  stop(): void {}
  push(event: InputEvent): void {
    this.emit(event);
  }
}

/** Scripted input so the overlay can be tried without hooking the real keyboard. */
export class DemoSource extends InputSource {
  private timer: ReturnType<typeof setInterval> | undefined;
  private moveTimer: ReturnType<typeof setInterval> | undefined;
  private step = 0;

  async start(): Promise<void> {
    const script: [InputEvent["kind"], string][] = [
      ["key", "KeyW"],
      ["key", "KeyA"],
      ["key", "KeyS"],
      ["key", "KeyD"],
      ["key", "Space"],
      ["key", "ShiftLeft"],
      ["button", "left"],
      ["button", "right"],
    ];
    this.timer = setInterval(() => {
      const [kind, id] = script[this.step % script.length]!;
      const t = Date.now();
      if (kind === "key") this.emit({ kind: "key", key: id, down: true, t });
      else this.emit({ kind: "button", button: id as "left" | "right", down: true, t });
      setTimeout(() => {
        const t2 = Date.now();
        if (kind === "key") this.emit({ kind: "key", key: id, down: false, t: t2 });
        else this.emit({ kind: "button", button: id as "left" | "right", down: false, t: t2 });
      }, 250);
      if (this.step % 4 === 3) this.emit({ kind: "wheel", dx: 0, dy: 1, t });
      this.step++;
    }, 600);

    // A slow circle, so the movement direction indicator has something to show.
    let angle = 0;
    this.moveTimer = setInterval(() => {
      angle += 0.06;
      const speed = 6 + 5 * Math.sin(angle / 3);
      this.emit({
        kind: "move",
        dx: Math.round(Math.cos(angle) * speed),
        dy: Math.round(Math.sin(angle) * speed),
        t: Date.now(),
      });
    }, 16);
  }

  stop(): void {
    clearInterval(this.timer);
    clearInterval(this.moveTimer);
  }
}
