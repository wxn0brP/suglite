import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	writeFileSync,
} from "fs";
import { homedir } from "os";
import { relative, resolve } from "path";
import yargs from "yargs";
import { hideBin } from "yargs/helpers";
import {
	getEmptyConfig,
	getSuglitePath,
	loadJson,
	loadPredefinedConfig,
	saveJson5,
} from "./config.utils";
import { HISTORY_FILE, MULTI_FILE } from "./const";
import { groupArguments } from "./groupArgs";
import { COLORS, log } from "./logger";
import { SugliteConfig } from "./types";
import { deepMerge } from "./utils";

const { version } = loadJson(getSuglitePath() + "package.json");

export let mainConfig = getEmptyConfig();
export const configs = [
	mainConfig,
];

const globalConfigDir =
	(process.platform === "win32"
		? process.env.APPDATA || ""
		: homedir() + "/.config") + "/suglite";
const globalConfigPath = globalConfigDir + "/config.json5";

const rawArgs = groupArguments(process.argv);
export const argv = await yargs(hideBin(rawArgs))
	.scriptName("suglite")
	.version(version)
	.usage("$0 [options] [-- <cmd args>]")
	.env("SUGLITE")

	// suglite config
	.option("ref", {
		type: "string",
		description: "Reference config to other config (extend)",
	})
	.option("cmd", {
		alias: "c",
		type: "string",
		description: "Command to run",
	})
	.option("args", {
		alias: "a",
		type: "array",
		description: "Command arguments",
	})
	.option("watch", {
		alias: "w",
		type: "array",
		description: "Watch directories",
	})
	.option("ignore", {
		alias: "i",
		type: "array",
		description: "Ignore directories",
	})
	.option("restart-cmd", {
		alias: "r",
		type: "string",
		description: "Command to run on restart",
	})
	.option("history", {
		alias: "y",
		type: "number",
		description: "History size",
	})
	.option("delay", {
		alias: "d",
		type: "number",
		description: "Delay before restarting",
	})
	.option("snooze", {
		alias: "S",
		type: "number",
		description: "Block automatic restarts for N seconds after each restart",
	})
	.option("trusted-shells", {
		alias: "t",
		type: "array",
		description: "Trusted shells",
	})
	.option("server", {
		alias: "s",
		type: "number",
		description: "Port for server",
	})

	.group(
		[
			"ref",
			"cmd",
			"args",
			"watch",
			"ignore",
			"restart-cmd",
			"history",
			"delay",
			"snooze",
			"trusted-shells",
			"server",
		],
		"Config:",
	)

	// runtime config
	.option("p", {
		type: "string",
		description: "Use predefined config",
	})

	.option("bun", {
		alias: "b",
		type: "string",
		description: "Run a file with bun and watch it",
	})

	.option("run", {
		type: "string",
		description: "Run command once and exit",
	})

	.option("file", {
		alias: "f",
		type: "string",
		description: "Config file",
		default: "default",
	})

	.option("igc", {
		type: "boolean",
		description: "Ignore global config",
		default: false,
	})

	.option("multi", {
		type: "boolean",
		alias: "m",
		description: "Run multiple instances",
		default: false,
	})

	.group(
		[
			"p",
			"bun",
			"run",
			"file",
			"igc",
			"multi",
		],
		"Runtime:",
	)

	// make config
	.command(
		"mc [name]",
		"Make config",
		yargs =>
			yargs.positional("name", {
				type: "string",
				description: "Predefined config reference name",
			}),
		arg => {
			const file =
				arg.file && arg.file !== "default" ? arg.file : "suglite.json5";
			if (existsSync(file)) {
				log(COLORS.red, file + " already exists");
				process.exit(1);
			}
			if (arg.name) {
				mainConfig = deepMerge(mainConfig, loadPredefinedConfig(arg.name));
				log(COLORS.yellow, `Using predefined config: ${arg.name}`);
			}
			writeFileSync(file, Bun.JSON5.stringify(mainConfig, null, 4));
			log(COLORS.green, file + " created");
			process.exit(0);
		},
	)

	.command("mgc", "Make global config", () => {
		if (existsSync(globalConfigPath)) {
			log(COLORS.red, globalConfigPath + " already exists");
			process.exit(1);
		}
		if (!existsSync(globalConfigDir)) mkdirSync(globalConfigDir);
		writeFileSync(globalConfigPath, Bun.JSON5.stringify(mainConfig, null, 4));
		log(COLORS.green, globalConfigPath + " created");
		process.exit(0);
	})

	.command("id", "display instance info", () => {
		log(
			COLORS.cyan,
			"Dir:\t\t\t",
			import.meta.dirname.split("/").slice(0, -1).join("/"),
		);
		log(COLORS.cyan, "Version:\t\t", version);
		log(COLORS.cyan, "Global config:\t", globalConfigPath);
		process.exit(0);
	})

	.command(
		"migrate [source]",
		"migrate config",
		yargs =>
			yargs.positional("source", {
				type: "string",
				description: "Migration source file",
				choices: [
					"suglite.json",
					"nodemon.json",
					".nodemonrc",
				],
			}),
		async ({ source }) => {
			const { migrate } = await import("./migrate");
			migrate(source);
			process.exit(0);
		},
	)

	.command("ls", "List predefined configs", () => {
		const dir = getSuglitePath() + "config/";
		const files = readdirSync(dir)
			.filter(f => f.endsWith(".json5"))
			.sort();

		if (files.length === 0) {
			log(COLORS.red, "No predefined configs found");
			process.exit(1);
		}

		log(COLORS.green, "Available predefined configs:");
		for (const f of files) {
			const name = f.replace(/\.json5$/, "");
			const cfg = loadJson(dir + f);
			log(COLORS.green, "", `${name} -> ${cfg.cmd ?? "(no cmd)"}`);
		}
		process.exit(0);
	})

	.command(
		"history [clear]",
		"Show or clear REPL history",
		yargs =>
			yargs.option("clear", {
				type: "boolean",
				description: "Clear history",
			}),
		({ clear }) => {
			if (clear) {
				writeFileSync(HISTORY_FILE, "");
				log(COLORS.green, "History cleared");
				process.exit(0);
			}

			if (!existsSync(HISTORY_FILE)) {
				log(COLORS.red, "No history file:", HISTORY_FILE);
				process.exit(1);
			}

			const lines = readFileSync(HISTORY_FILE, "utf8")
				.split("\n")
				.filter(Boolean);
			if (lines.length === 0) {
				log(COLORS.yellow, "History is empty");
				process.exit(0);
			}

			lines.forEach((line, i) => log(COLORS.green, "", `${i + 1}\t${line}`));
			process.exit(0);
		},
	)

	.command("mm", "Make multi config (suglite.multi.json5)", () => {
		if (existsSync(MULTI_FILE)) {
			log(COLORS.red, MULTI_FILE + " already exists");
			process.exit(1);
		}

		saveJson5(MULTI_FILE, [
			"./subproject",
			{
				cmd: "echo hello",
				watch: [
					"src",
				],
			},
		]);
		log(COLORS.green, MULTI_FILE + " created");
		process.exit(0);
	})

	.recommendCommands()
	.example("$0 -w src -c bun run build", "Build with watch on src directory")
	.example("$0 -p python", "Use python config")
	.epilogue("Report bugs: https://github.com/wxn0brP/suglite")

	.completion("completions")

	.help()
	.alias("h", "help")
	.alias("v", "version")
	.strict()
	.parse();

const globalConfig =
	existsSync(globalConfigPath) && !argv.igc ? loadJson(globalConfigPath) : {};
mainConfig = deepMerge(mainConfig, globalConfig);
log(COLORS.cyan, "Global configuration loaded from:", globalConfigPath);

if (argv.p) {
	mainConfig = deepMerge(mainConfig, loadPredefinedConfig(argv.p));
	log(COLORS.yellow, `Using predefined config: ${argv.p}`);
}

if (argv.file === "default") {
	if (existsSync("suglite.json5")) argv.file = "suglite.json5";
	else argv.file = "suglite.json";
}

if (existsSync(argv.file)) {
	const localConfig = loadJson(argv.file) as Partial<SugliteConfig>;

	if (localConfig.ref) {
		let refConfig = {};
		if (existsSync(localConfig.ref)) {
			refConfig = loadJson(localConfig.ref);
		} else {
			refConfig = loadPredefinedConfig(localConfig.ref);
		}

		mainConfig = deepMerge(mainConfig, refConfig);
		log(COLORS.cyan, `Using referenced config: ${localConfig.ref}`);
	}

	mainConfig = deepMerge(mainConfig, localConfig);
	log(COLORS.cyan, "Local configuration loaded from:", argv.file);
}

if (argv.cmd) mainConfig.cmd = argv.cmd;
if (argv.args) mainConfig.args = argv.args as string[];
if (argv.watch) mainConfig.watch = argv.watch as string[];
if (argv.ignore) mainConfig.ignore = argv.ignore as string[];
if (argv.restartCmd) mainConfig.restart_cmd = argv.restartCmd;
if (argv.history) mainConfig.history = argv.history;
if (argv.delay) mainConfig.delay = argv.delay;
if (argv.snooze) mainConfig.snooze = argv.snooze;
if (argv.trustedShells)
	mainConfig.trustedShells = argv.trustedShells as string[];
if (argv.server) mainConfig.server = argv.server;

if (argv.bun) {
	mainConfig.cmd = "bun " + argv.bun;
	mainConfig.watch = [
		relative(mainConfig.cwd, resolve(mainConfig.cwd, argv.bun)),
	];
}

export const historyFileAllowed = !argv.bun || existsSync(HISTORY_FILE);

// @ts-ignore
if (typeof mainConfig.watch === "string")
	mainConfig.watch = [
		mainConfig.watch,
	];
// @ts-ignore
if (typeof mainConfig.ignore === "string")
	mainConfig.ignore = [
		mainConfig.ignore,
	];

if (!mainConfig.cmd && existsSync("package.json")) {
	const pkg = loadJson("package.json");

	if (pkg?.scripts?.start) {
		mainConfig.cmd = pkg.scripts.start;
	} else if (pkg?.main) {
		mainConfig.cmd = "node " + pkg.main;
	}
}

if (!mainConfig.cmd) {
	log(COLORS.red, "No `cmd` found in config or `package.json`. Exiting.");
	process.exit(1);
}

const dash = rawArgs.indexOf("--");
const cmdArgs = dash !== -1 ? rawArgs.slice(dash + 1) : [];
let processedCmd =
	mainConfig.cmd +
	(mainConfig.args?.length > 0 ? " " + mainConfig.args.join(" ") : "") +
	(cmdArgs.length > 0 ? " " + cmdArgs.join(" ") : "");

if (
	(processedCmd.startsWith(`"`) && processedCmd.endsWith(`"`)) ||
	(processedCmd.startsWith(`'`) && processedCmd.endsWith(`'`))
) {
	processedCmd = processedCmd.slice(1, -1);
}

// Legacy
if ((mainConfig as any).events) {
	log(COLORS.red, `[deprecated] "events" is deprecated, use "cmds"`);
	Object.assign((mainConfig.cmds ??= {}), (mainConfig as any).events);
}

mainConfig.cmd = processedCmd;
