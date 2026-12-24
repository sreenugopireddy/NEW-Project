const { spawn, spawnSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const backendDir = __dirname;
const requirementsPath = path.join(backendDir, "requirements.txt");
const venvDir = path.join(backendDir, ".venv");
const isWindows = process.platform === "win32";
const pythonPath = path.join(
  venvDir,
  isWindows ? "Scripts" : "bin",
  isWindows ? "python.exe" : "python"
);

function runSync(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: backendDir,
    stdio: "inherit",
    ...options,
  });

  if (result.error) {
    console.error(`Failed to run ${command}: ${result.error.message}`);
    return false;
  }
  if (result.status !== 0) {
    console.error(`Command failed: ${command} ${args.join(" ")}`);
    return false;
  }
  return true;
}

function findSystemPython() {
  const candidates = isWindows
    ? [
        { command: "py", args: ["-3"] },
        { command: "python", args: [] },
      ]
    : [
        { command: "python3", args: [] },
        { command: "python", args: [] },
      ];

  for (const candidate of candidates) {
    const result = spawnSync(candidate.command, [...candidate.args, "--version"], {
      cwd: backendDir,
      stdio: "ignore",
    });
    if (!result.error && result.status === 0) {
      return candidate;
    }
  }
  return null;
}

if (!fs.existsSync(pythonPath)) {
  const systemPython = findSystemPython();
  if (!systemPython) {
    console.error("Python 3 was not found. Install Python 3 and ensure it is available on PATH.");
    process.exit(1);
  }

  console.log("Creating backend virtual environment...");
  if (!runSync(systemPython.command, [...systemPython.args, "-m", "venv", venvDir])) {
    console.error("Could not create backend/.venv.");
    process.exit(1);
  }
}

if (!fs.existsSync(pythonPath)) {
  console.error(`Virtual environment Python was not created at ${pythonPath}.`);
  process.exit(1);
}

try {
  const requirements = fs.readFileSync(requirementsPath);
  const requirementsHash = createHash("sha256").update(requirements).digest("hex");
  const markerPath = path.join(venvDir, ".requirements-sha256");
  const installedHash = fs.existsSync(markerPath)
    ? fs.readFileSync(markerPath, "utf8").trim()
    : "";

  if (installedHash !== requirementsHash) {
    console.log("Installing backend requirements (only needed when requirements change)...");
    if (!runSync(pythonPath, ["-m", "pip", "install", "-r", requirementsPath])) {
      console.error("Backend dependency installation failed; Flask was not started.");
      process.exit(1);
    }
    fs.writeFileSync(markerPath, requirementsHash);
  }
} catch (error) {
  console.error(`Could not prepare backend dependencies: ${error.message}`);
  process.exit(1);
}

console.log("Starting SmartGrid AI Flask backend on http://localhost:5000...");
const backend = spawn(pythonPath, ["run.py"], {
  cwd: backendDir,
  stdio: "inherit",
});

backend.on("error", (error) => {
  console.error(`Could not start Flask: ${error.message}`);
  process.exitCode = 1;
});
backend.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exitCode = code === null ? 1 : code;
});
