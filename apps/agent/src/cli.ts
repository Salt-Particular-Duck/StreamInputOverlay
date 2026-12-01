import { dirname, join } from "node:path";
import { isSea } from "node:sea";
import { fileURLToPath } from "node:url";
import { AGENT_HOST, AGENT_VERSION, agentPort } from "./config";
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

Environment:
  SIO_PORT        Port to listen on (default 4646). Always bound to 127.0.0.1.
`;

/** Web pages: embedded in the exe, or apps/web/dist when run from source. */
function webPages(): StaticFiles {
  if (isSea()) return new SeaStaticFiles();
  return new DirStaticFiles(join(dirname(fileURLToPath(import.meta.url)), "../../web/dist"));
}

async function serve(demo: boolean) {
  const source: InputSource = demo ? new DemoSource() : new UiohookSource();
  const server = new AgentServer({ port: agentPort(), source, pages: webPages() });

  const port = await server.listen();
  await source.start();
  console.log(`StreamInputOverlay ${AGENT_VERSION}`);
  console.log(`Open http://${AGENT_HOST}:${port} to set up your overlay.`);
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

async function main() {
  const [command = "serve", ...args] = process.argv.slice(2);
  switch (command) {
    case "serve":
      await serve(args.includes("--demo"));
      break;
    case "--demo":
      await serve(true);
      break;
    case "help":
    case "--help":
    case "-h":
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
  process.exit(1);
});
