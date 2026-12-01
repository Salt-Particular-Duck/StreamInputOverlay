import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { AGENT_HOST, AGENT_VERSION, agentPort } from "./config";
import { AgentServer } from "./server";
import { DemoSource, type InputSource } from "./source";
import { UiohookSource } from "./uiohook";

const HELP = `StreamInputOverlay agent ${AGENT_VERSION}

Usage: sio-agent <command> [options]

Commands:
  serve           Start the input hook and the local server
  help            Show this help

Options:
  --demo          Play scripted input instead of hooking the real keyboard and mouse

Environment:
  SIO_PORT        Port to listen on (default 4646). Always bound to 127.0.0.1.
`;

async function serve(demo: boolean) {
  const source: InputSource = demo ? new DemoSource() : new UiohookSource();
  const staticDir = join(dirname(fileURLToPath(import.meta.url)), "../../web/dist");
  const server = new AgentServer({ port: agentPort(), source, staticDir });

  const port = await server.listen();
  await source.start();
  console.log(`Agent ${AGENT_VERSION} listening on http://${AGENT_HOST}:${port}`);
  console.log(demo ? "Input: demo (scripted, no hook)" : "Input: live keyboard and mouse hook");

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

const [command = "help", ...args] = process.argv.slice(2);
switch (command) {
  case "serve":
    await serve(args.includes("--demo"));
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
