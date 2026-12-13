const http = require("http");
const { execFile } = require("child_process");
const crypto = require("crypto");

const PORT = 5055;
const TOKEN = process.env.BRIDGE_TOKEN;
const VM = "Cloud-Server";

const VBOX = "C:\\Program Files\\Oracle\\VirtualBox\\VBoxManage.exe";

if (!TOKEN || TOKEN.length < 32) {
    console.error("A secure BRIDGE_TOKEN is required.");
    process.exit(1);
}

function authorized(token) {
    const a = Buffer.from(token || "");
    const b = Buffer.from(TOKEN);

    return a.length === b.length &&
        crypto.timingSafeEqual(a, b);
}

function runVBox(args) {
    return new Promise(resolve => {
        execFile(VBOX, args, {
            timeout: 30000,
            windowsHide: true
        }, (error, stdout, stderr) => {
            resolve({
                ok: !error,
                stdout: stdout.trim(),
                stderr: stderr.trim(),
                error: error ? error.message : null
            });
        });
    });
}

function send(res, data, status = 200) {
    res.statusCode = status;
    res.end(JSON.stringify(data));
}

async function execute(args, res) {
    const result = await runVBox(args);
    send(res, result);
}

let natBusy = false;

async function configureNAT(url, res) {
    const ruleName = url.searchParams.get("ruleName");
    const hostPort = Number(url.searchParams.get("hostPort"));
    const guestPort = Number(url.searchParams.get("guestPort"));

    const allowedRules = {
        "hybrid-private-app": 3000,
        "hybrid-private-node": 5001
    };

    if (
        !Object.hasOwn(allowedRules, ruleName) ||
        !Number.isInteger(hostPort) ||
        !Number.isInteger(guestPort) ||
        hostPort < 1024 ||
        hostPort > 65535 ||
        guestPort !== allowedRules[ruleName] ||
        [2222, 5055, 5173, 8081, 8085].includes(hostPort)
    ) {
        return send(res, {
            ok: false,
            error: "Invalid or reserved port configuration"
        }, 400);
    }

    if (natBusy) {
        return send(res, {
            ok: false,
            error: "Another NAT operation is running"
        }, 409);
    }

    natBusy = true;

    try {
        const info = await runVBox([
            "showvminfo",
            VM,
            "--machinereadable"
        ]);

        if (!info.ok) {
            return send(res, info);
        }

        const running = info.stdout.includes('VMState="running"');
        const poweredOff = info.stdout.includes('VMState="poweroff"');

        if (!running && !poweredOff) {
            return send(res, {
                ok: false,
                error: "VM must be running or powered off"
            });
        }

        const rules = info.stdout
            .split(/\r?\n/)
            .filter(line => line.startsWith("Forwarding("))
            .map(line => line.slice(line.indexOf("=") + 1)
                .replace(/^"|"$/g, ""));

        const existing = rules.find(rule =>
            rule.split(",")[0] === ruleName
        );

        const ruleSpec =
            `${ruleName},tcp,127.0.0.1,${hostPort},,${guestPort}`;

        if (existing === ruleSpec) {
            return send(res, {
                ok: true,
                stdout: "NAT rule already configured",
                stderr: ""
            });
        }

        const conflict = rules.some(rule => {
            const parts = rule.split(",");

            return parts[0] !== ruleName &&
                parts[1] === "tcp" &&
                Number(parts[3]) === hostPort;
        });

        if (conflict) {
            return send(res, {
                ok: false,
                error: "Host port is already assigned to another NAT rule"
            });
        }

        const baseArgs = running
            ? ["controlvm", VM, "natpf1"]
            : ["modifyvm", VM, "--natpf1"];

        if (existing) {
            const deleted = await runVBox([
                ...baseArgs,
                "delete",
                ruleName
            ]);

            if (!deleted.ok) {
                return send(res, deleted);
            }
        }

        const result = await runVBox([
            ...baseArgs,
            ruleSpec
        ]);

        if (!result.ok && existing) {
            const restored = await runVBox([
                ...baseArgs,
                existing
            ]);

            result.rollbackSuccessful = restored.ok;
        }

        return send(res, result);

    } finally {
        natBusy = false;
    }
}

const server = http.createServer(async (req, res) => {
    res.setHeader("Content-Type", "application/json");

    if (!authorized(req.headers["x-bridge-token"])) {
        return send(res, {
            error: "Unauthorized"
        }, 401);
    }

    try {
        const url = new URL(req.url, "http://localhost");

        if (req.method === "GET") {

            if (url.pathname === "/version") {
                return execute(["--version"], res);
            }

            if (url.pathname === "/vms") {
                return execute(["list", "vms"], res);
            }

            if (url.pathname === "/runningvms") {
                return execute(["list", "runningvms"], res);
            }

            if (url.pathname === "/info") {
                return execute([
                    "showvminfo",
                    VM,
                    "--machinereadable"
                ], res);
            }
        }

        if (req.method === "POST") {

            if (url.pathname === "/start") {
                return execute([
                    "startvm",
                    VM,
                    "--type",
                    "headless"
                ], res);
            }

            if (url.pathname === "/stop") {
                return execute([
                    "controlvm",
                    VM,
                    "acpipowerbutton"
                ], res);
            }

            if (url.pathname === "/nat") {
                return await configureNAT(url, res);
            }
        }

        return send(res, {
            error: "Invalid endpoint"
        }, 404);

    } catch (error) {
        return send(res, {
            ok: false,
            error: error.message
        }, 500);
    }
});

server.listen(PORT, "127.0.0.1", () => {
    console.log("VirtualBox Host Bridge running on port " + PORT);
});