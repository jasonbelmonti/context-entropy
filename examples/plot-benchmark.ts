import { resolve } from "path";
import { aggregateBenchmark } from "../src/benchmark/aggregate";
import type { BenchmarkResult } from "../src/types";

function usage() {
  console.log("Usage: bun run examples/plot-benchmark.ts <benchmark-results.json> [--out <html>]");
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    usage();
    process.exit(1);
  }

  const inputPath = args[0];
  const outPath = getArg("--out", args) ?? `${inputPath}.plot.html`;

  const inputFile = Bun.file(inputPath);
  if (!(await inputFile.exists())) {
    console.error(`File not found: ${inputPath}`);
    process.exit(1);
  }

  const content = await inputFile.text();
  const data = JSON.parse(content) as BenchmarkResult;
  const aggregates = data.aggregates ?? aggregateBenchmark(data);

  const responses = data.responses
    .filter((r) => typeof r.evalScore === "number" && Number.isFinite(r.evalScore))
    .map((r) => ({
      provider: r.provider,
      model: r.model,
      variant: r.variant ?? r.promptId,
      promptId: r.promptId,
      prompt: r.prompt,
      evalScore: r.evalScore as number,
      metrics: r.metrics.responseLevel as Record<string, number>,
    }));

  if (responses.length === 0) {
    console.error("No responses with evalScore found in JSON.");
    process.exit(1);
  }

  const metricKeys = [
    "entropy",
    "perplexity",
    "normalizedEntropy",
    "variance",
    "topKMass",
    "klDivergence",
    "giniCoefficient",
    "avgEntropy",
  ];

  const promptLookup = new Map<string, string>();
  for (const response of data.responses) {
    if (response.prompt && response.promptId && !promptLookup.has(response.promptId)) {
      promptLookup.set(response.promptId, response.prompt);
    }
  }

  const payload = {
    title: data.benchmarkName ?? "Benchmark Results",
    responses,
    aggregates,
    metricKeys,
    prompts: Array.from(promptLookup.entries()).map(([id, prompt]) => ({ id, prompt })),
  };

  const html = buildHtml(payload);
  const resolvedOut = resolve(outPath);
  await Bun.write(resolvedOut, html);
  console.log(`Wrote plot: ${resolvedOut}`);
}

function getArg(flag: string, args: string[]): string | undefined {
  const idx = args.indexOf(flag);
  if (idx === -1) return undefined;
  return args[idx + 1];
}

function buildHtml(payload: {
  title: string;
  responses: Array<{
    provider: string;
    model: string;
    variant: string;
    promptId: string;
    prompt?: string;
    evalScore: number;
    metrics: Record<string, number>;
  }>;
  aggregates: BenchmarkResult["aggregates"];
  metricKeys: string[];
  prompts: Array<{ id: string; prompt: string }>;
}): string {
  const data = JSON.stringify(payload);
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${payload.title}</title>
    <style>
      body {
        font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
        margin: 32px;
        color: #111;
        background: #faf9f6;
      }
      h1 {
        margin: 0 0 12px 0;
        font-size: 20px;
      }
      .controls {
        display: flex;
        gap: 12px;
        margin-bottom: 12px;
        flex-wrap: wrap;
      }
      .chart {
        border: 1px solid #ddd;
        background: #fff;
        padding: 16px;
        border-radius: 8px;
      }
      canvas {
        width: 100%;
        height: 420px;
      }
      table {
        width: 100%;
        border-collapse: collapse;
        margin-top: 24px;
        background: #fff;
      }
      th, td {
        border: 1px solid #ddd;
        padding: 8px;
        font-size: 12px;
        text-align: left;
      }
      th {
        background: #f1f3f5;
      }
    </style>
  </head>
  <body>
    <h1>${payload.title}</h1>
    <div class="controls">
      <label>
        Metric:
        <select id="metric"></select>
      </label>
      <label>
        Group by:
        <select id="group">
          <option value="model">model</option>
          <option value="variant">variant</option>
        </select>
      </label>
    </div>
    <div class="chart">
      <canvas id="chart" width="1200" height="420"></canvas>
    </div>

    <div id="table"></div>

    <script>
      const payload = ${data};
      const metricSelect = document.getElementById("metric");
      const groupSelect = document.getElementById("group");

      payload.metricKeys.forEach(key => {
        const opt = document.createElement("option");
        opt.value = key;
        opt.textContent = key;
        metricSelect.appendChild(opt);
      });

      function colorForGroup(group, groups) {
        const palette = ["#0b7285", "#e03131", "#1971c2", "#2f9e44", "#7048e8", "#e67700", "#364fc7", "#0c8599"];
        const index = groups.indexOf(group);
        return palette[index % palette.length];
      }

      function draw() {
        const metric = metricSelect.value;
        const groupKey = groupSelect.value;

        const points = payload.responses
          .map(r => ({
            x: Number(r.metrics[metric]),
            y: r.evalScore,
            group: r[groupKey],
          }))
          .filter(p => Number.isFinite(p.x) && Number.isFinite(p.y));

        const groups = Array.from(new Set(points.map(p => p.group)));

        const canvas = document.getElementById("chart");
        const ctx = canvas.getContext("2d");
        const width = canvas.width;
        const height = canvas.height;
        ctx.clearRect(0, 0, width, height);

        const padding = { left: 60, right: 20, top: 20, bottom: 40 };
        const plotW = width - padding.left - padding.right;
        const plotH = height - padding.top - padding.bottom;

        const xs = points.map(p => p.x);
        const ys = points.map(p => p.y);
        const minX = Math.min(...xs);
        const maxX = Math.max(...xs);
        let minY = Math.min(...ys);
        let maxY = Math.max(...ys);
        const xRange = maxX - minX || 1;

        // If eval scores are constant (common for binary evals), expand the range for readability.
        if (Math.abs(maxY - minY) < 1e-6) {
          if (minY === 0 || minY === 1) {
            minY = 0;
            maxY = 1;
          } else {
            minY = minY - 0.1;
            maxY = maxY + 0.1;
          }
        } else {
          const pad = (maxY - minY) * 0.05;
          minY -= pad;
          maxY += pad;
        }

        const yRange = maxY - minY || 1;

        ctx.strokeStyle = "#ccc";
        ctx.beginPath();
        ctx.moveTo(padding.left, padding.top);
        ctx.lineTo(padding.left, padding.top + plotH);
        ctx.lineTo(padding.left + plotW, padding.top + plotH);
        ctx.stroke();

        ctx.fillStyle = "#666";
        ctx.font = "12px sans-serif";
        ctx.fillText(minX.toFixed(3), padding.left, height - 12);
        ctx.fillText(maxX.toFixed(3), padding.left + plotW - 30, height - 12);
        ctx.fillText(minY.toFixed(3), 6, padding.top + plotH);
        ctx.fillText(maxY.toFixed(3), 6, padding.top + 10);

        points.forEach((point, idx) => {
          const x = padding.left + ((point.x - minX) / xRange) * plotW;
          const jitter = (points.length > 1 && Math.abs(maxY - minY) < 1e-6) ? ((idx % 5) - 2) * 2 : 0;
          const y = padding.top + plotH - ((point.y - minY) / yRange) * plotH + jitter;
          ctx.fillStyle = colorForGroup(point.group, groups);
          ctx.beginPath();
          ctx.arc(x, y, 4, 0, Math.PI * 2);
          ctx.fill();
        });

        const table = document.getElementById("table");
        const rows = payload.aggregates?.byPrompt ?? [];
        if (!rows.length) {
          table.innerHTML = "";
          return;
        }

        const header = \`
      <table>
            <thead>
              <tr>
                <th>Variant</th>
                <th>Model</th>
                <th>Runs</th>
                <th>Eval Avg</th>
                <th>\${metric} Avg</th>
                <th>Perplexity Avg</th>
                <th>Prompt</th>
              </tr>
            </thead>
            <tbody>
              \${rows.map(r => \`
                <tr>
                  <td>\${r.variant ?? r.promptId}</td>
                  <td>\${r.model}</td>
                  <td>\${r.runs}</td>
                  <td>\${r.eval ? r.eval.avg.toFixed(3) : "n/a"}</td>
                  <td>\${r.metrics?.[metric] ? r.metrics[metric].avg.toFixed(3) : "n/a"}</td>
                  <td>\${r.metrics?.perplexity ? r.metrics.perplexity.avg.toFixed(3) : "n/a"}</td>
                  <td>\${renderPrompt(r)}</td>
                </tr>
              \`).join("")}
            </tbody>
          </table>
        \`;
        table.innerHTML = header;
      }

      function renderPrompt(row) {
        const promptMap = new Map(payload.prompts.map(p => [p.id, p.prompt]));
        const prompt = row.prompt || promptMap.get(row.promptId);
        if (!prompt) return "n/a";
        const safe = escapeHtml(prompt);
        return \`<details><summary>View</summary><pre>\${safe}</pre></details>\`;
      }

      function escapeHtml(text) {
        return text
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/\"/g, "&quot;")
          .replace(/'/g, "&#39;");
      }

      metricSelect.value = payload.metricKeys[0];
      metricSelect.addEventListener("change", draw);
      groupSelect.addEventListener("change", draw);
      draw();
    </script>
  </body>
</html>`;
}

main().catch((error) => {
  console.error("Failed:", error);
  process.exit(1);
});
