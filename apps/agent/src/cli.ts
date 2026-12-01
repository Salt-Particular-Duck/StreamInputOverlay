import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { isSea } from "node:sea";
import { fileURLToPath } from "node:url";
import { AGENT_HOST, AGENT_VERSION, agentPort } from "./config";
import { LayoutStore, layoutsDir } from "./layouts";
import { AgentServer } from "./server";
import { DemoSource, type InputSource } from "./source";
import { DirStaticFiles, SeaStaticFiles, type StaticFiles } from "./static";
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
      throw new Error(
        `Port ${agentPort()} is already in use. StreamInputOverlay may already be running;` +
          ` close it first, or set SIO_PORT to use another port.`,
      );
    }
    throw err;
  }
  await source.start();
  const url = `http://${AGENT_HOST}:${port}`;
  console.log(`StreamInputOverlay ${AGENT_VERSION}`);
  console.log(`Open ${url} to set up your overlay.`);
  if (open) openBrowser(url);
  console.log(demo ? "Input: demo (scripted, no hook)" : "Input: live keyboard and mouse hook");
  console.log("Close this window or press Ctrl+C to stop.");

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    source.stop();
    await server.close();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

const argv = process.argv.slice(2);
/** Double-clicking the exe passes no arguments: start, and open the start page. */
const doubleClicked = isSea() && argv.length === 0;

async function main() {
  // The command is optional: `--demo` alone means `serve --demo`.
  const command = argv[0] && !argv[0].startsWith("-") ? argv[0] : "serve";
  const flags = command === argv[0] ? argv.slice(1) : argv;
  if (flags.includes("--help") || flags.includes("-h")) {
    console.log(HELP);
    return;
  }
  switch (command) {
    case "serve":
      await serve(flags.includes("--demo"), doubleClicked || flags.includes("--open"));
      break;
    case "help":
      console.log(HELP);
      break;
    default:
      console.error(`Unknown command "${command}"\n`);
      console.log(HELP);
      process.exit(1);
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  if (!doubleClicked) process.exit(1);
  // Keep the console window open so the message can be read.
  console.error("\nPress Enter to close.");
  process.stdin.once("data", () => process.exit(1));
});
