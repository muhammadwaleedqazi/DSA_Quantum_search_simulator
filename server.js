const express = require("express");
const { spawn } = require("child_process");
const path = require("path");
const bodyParser = require("body-parser");

const app = express();
const MAX_SIZE = 100000;

// Configure body parser with unlimited limits for large arrays
app.use(bodyParser.json({ limit: Infinity }));
app.use(bodyParser.urlencoded({ limit: Infinity, extended: true }));
app.use(express.static(path.join(__dirname, "public")));

app.post("/run", bodyParser.json({ limit: Infinity }), (req, res) => {
    console.log("Received POST request to /run");
    console.log("Request body keys:", Object.keys(req.body));
    const { n, array, target } = req.body;

    if (n === undefined || n === null || n === "") {
        return res.status(400).json({ error: "Missing required field: n" });
    }

    let arrayData;
    if (typeof array === "string") {
        // Array sent as space-separated string
        arrayData = array.split(/\s+/).filter(x => x !== "").map(Number);
    } else if (Array.isArray(array)) {
        // Array sent as JSON array
        arrayData = array;
    } else {
        return res.status(400).json({ error: "Invalid array format" });
    }

    if (target === undefined || target === null || target === "") {
        return res.status(400).json({ error: "Missing required field: target" });
    }

    const nNum = Number(n);
    if (isNaN(nNum) || !Number.isInteger(nNum)) {
        return res.status(400).json({ error: "n must be a valid integer" });
    }

    if (nNum < 1 || nNum > MAX_SIZE) {
        return res.status(500).json({ error: `n must be between 1 and ${MAX_SIZE}` });
    }

    if (arrayData.length !== nNum) {
        return res.status(400).json({
            error: `Array has ${arrayData.length} elements but n is ${nNum}`
        });
    }

    for (let i = 0; i < arrayData.length; i++) {
        if (typeof arrayData[i] !== "number" || isNaN(arrayData[i])) {
            return res.status(400).json({
                error: `Array contains invalid value at position ${i + 1}`
            });
        }
    }

    // Removed sorted check - now allowing unsorted arrays for quantum demonstration

    const targetNum = Number(target);
    if (isNaN(targetNum)) {
        return res.status(400).json({ error: "target must be a valid number" });
    }

    // Check if executable exists
    const exePath = path.join(__dirname, "main.exe");
    const fs = require("fs");
    if (!fs.existsSync(exePath)) {
        return res.status(500).json({ error: "C++ executable not found at: " + exePath });
    }

    const input = `${nNum}\n${arrayData.join(" ")}\n${targetNum}\n`;

    // Try different approaches to spawn the executable
    let child;
    try {
        child = spawn(exePath, ["--json"], {
            stdio: ['pipe', 'pipe', 'pipe'],
            cwd: __dirname
        });
    } catch (e) {
        return res.status(500).json({ error: "Failed to spawn executable: " + e.message });
    }

    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (data) => {
        stdout += data.toString();
    });

    child.stderr.on("data", (data) => {
        stderr += data.toString();
    });

    child.on("error", (error) => {
        console.error("Spawn error:", error);
        res.status(500).json({ error: "Failed to execute C++ program: " + error.message });
    });

    child.on("close", (code) => {
        console.log("C++ process exited with code:", code);
        console.log("STDOUT:", stdout);
        console.log("STDERR:", stderr);

        if (code !== 0) {
            res.status(500).json({
                error: stderr || "Process exited with code " + code,
                stdout: stdout,
                code: code
            });
            return;
        }

        try {
            const jsonStart = stdout.indexOf("{");
            const jsonEnd = stdout.lastIndexOf("}");
            if (jsonStart === -1 || jsonEnd === -1 || jsonEnd < jsonStart) {
                throw new Error("No valid JSON found in output");
            }
            const cleanJson = stdout.slice(jsonStart, jsonEnd + 1);
            const parsed = JSON.parse(cleanJson);

            if (parsed.error) {
                res.status(400).json(parsed);
                return;
            }

            res.json(parsed);
        } catch (e) {
            res.status(500).json({
                error: "Invalid JSON from C++ program: " + e.message,
                rawOutput: stdout
            });
        }
    });

    child.stdin.write(input);
    child.stdin.end();
});

app.listen(3000, () => {
    console.log("Server running on http://localhost:3000");
});
