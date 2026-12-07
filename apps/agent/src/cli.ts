import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { isSea } from "node:sea";
import { fileURLToPath } from "node:url";
import { AGENT_HOST, AGENT_INFO_PATH, AGENT_NAME, AGENT_VERSION, agentPort } from "./config";
import { LayoutStore, layoutsDir } from "./layouts";
import { AgentServer } from "./server";
import { DemoSource, type InputSource } from "./source";
import { DirStaticFiles, SeaStaticFiles, type StaticFiles } from "./static";
import { messageBox, startTray, type Tray } from "./tray";
import { UiohookSource } from "./uiohook";

const HELP = `StreamInputOverlay agent ${AGENT_VERSION}

Usage: StreamInputOverlay [command] [options]

Commands:
  serve           Start the input hook and the local server (default)
  help            Show this help

Options:
  --demo          Play scripted input instead of hooking the real keyboard and mouse
  --open          Open the start page in your browser (default when double-clicked)

Environment:
  SIO_PORT        Port to listen on (default 4646). Always bound to 127.0.0.1.
  SIO_CONFIG_DIR  Folder for saved layouts (default %LOCALAPPDATA%\\StreamInputOverlay)
`;

/** Web pages: embedded in the exe, or apps/web/dist when run from source. */
function webPages(): StaticFiles {
  if (isSea()) return new SeaStaticFiles();
  return new DirStaticFiles(join(dirname(fileURLToPath(import.meta.url)), "../../web/dist"));
}

/** Opens a URL in the default browser. Used once at launch when the exe is double-clicked. */
function openBrowser(url: string) {
  if (process.platform !== "win32") return;
  const child = spawn("explorer.exe", [url], { detached: true, stdio: "ignore" });
  child.on("error", () => {}); // the URL is printed anyway
  child.unref();
}

/** The icon shown in the tray: the exe's own, or the source icon when run from source. */
function trayIconFile(): string {
  if (isSea()) return process.execPath;
  return join(dirname(fileURLToPath(import.meta.url)), "../assets/icon.ico");
}

/** Whether StreamInputOverlay itself is answering on a port (another copy already running). */
async function isAgentRunning(port: number): Promise<boolean> {
  try {
    const res = await fetch(`http://${AGENT_HOST}:${port}${AGENT_INFO_PATH}`, {
      signal: AbortSignal.timeout(1500),
    });
    const body: unknown = await res.json();
    return typeof body === "object" && body !== null && "name" in body && body.name === AGENT_NAME;
  } catch {
    return false;
  }
}

async function serve(demo: boolean, open: boolean) {
  process.title = "StreamInputOverlay";
  const source: InputSource = demo ? new DemoSource() : new UiohookSource();
  const layouts = new LayoutStore(layoutsDir());
  const server = new AgentServer({ port: agentPort(), source, pages: webPages(), layouts });

  let port: number;
  try {
    port = await server.listen();
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "EADDRINUSE") {
      if (await isAgentRunning(agentPort())) {
        // Launched again while already running: show the running copy instead.
        const url = `http://${AGENT_HOST}:${agentPort()}`;
        console.log(`StreamInputOverlay is already running at ${url}.`);
        if (open) openBrowser(url);
        process.exit(0);
      }
      throw new Error(
        `Port ${agentPort()} is already in use by another program.` +
          ` Close it, or set SIO_PORT to use another port.`,
      );
    }
    throw err;
  }
  await source.start();
  const url = `http://${AGENT_HOST}:${port}`;

  let tray: Tray | undefined;
  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    tray?.stop();
    source.stop();
    await server.close();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  // Never leave a dead icon in the tray, however the process ends.
  process.on("exit", () => tray?.stop());

  try {
    tray = await startTray({
      tooltip: demo ? "StreamInputOverlay (demo input)" : "StreamInputOverlay: reading input",
      heading: `StreamInputOverlay ${AGENT_VERSION}`,
      iconFile: trayIconFile(),
      notice: windowless
        ? {
            title: "StreamInputOverlay is running",
            text: "It's in the tray. Click the icon for the start page; right-click it to quit.",
          }
        : undefined,
      onOpen: () => openBrowser(url),
      onQuit: () => void stop(),
    });
  } catch (err) {
    // Without a console the tray is the only way to quit, so don't run without it.
    if (windowless) {
      throw new Error(`Could not show the tray icon: ${(err as Error).message}`);
    }
    console.warn(`No tray icon (${(err as Error).message}).`);
  }

  console.log(`StreamInputOverlay ${AGENT_VERSION}`);
  console.log(`Open ${url} to set up your overlay.`);
  if (open) openBrowser(url);
  console.log(demo ? "Input: demo (scripted, no hook)" : "Input: live keyboard and mouse hook");
  console.log("To stop: press Ctrl+C, or choose Quit from the tray icon's menu.");
}

const argv = process.argv.slice(2);
/** Double-clicking the exe passes no arguments: start, and open the start page. */
const doubleClicked = isSea() && argv.length === 0;
/**
 * The exe is a Windows GUI program with no console window: it lives in the tray, and
 * messages go to message boxes. Run from source, it keeps its console.
 */
const windowless = isSea();

/** Shows a message: in the console, or in a message box when there is none. */
async function report(text: string, kind: "info" | "error" = "info") {
  if (!windowless) {
    if (kind === "error") console.error(text);
    else console.log(text);
    return;
  }
  await messageBox(text, kind);
}

async function main() {
  // The command is optional: `--demo` alone means `serve --demo`.
  const command = argv[0] && !argv[0].startsWith("-") ? argv[0] : "serve";
  const flags = command === argv[0] ? argv.slice(1) : argv;
  if (flags.includes("--help") || flags.includes("-h")) {
    await report(HELP);
    return;
  }
  switch (command) {
    case "serve":
      await serve(flags.includes("--demo"), doubleClicked || flags.includes("--open"));
      break;
    case "help":
      await report(HELP);
      break;
    default:
      await report(`Unknown command "${command}"\n\n${HELP}`, "error");
      process.exit(1);
  }
}

main().catch(async (err: unknown) => {
  await report(String(err instanceof Error ? err.message : err), "error").catch(() => {});
  process.exit(1);
});
