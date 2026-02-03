import { basename, resolve } from "path";

type BenchmarkResult = {
  responses: Array<{
    id: string;
    metrics: {
      tokenLevel: Array<Record<string, number>>;
    };
  }>;
};

function usage() {
  console.log("Usage: bun run examples/plot-json.ts <context-entropy.json> [--out <file>] [--format html|svg]");
  console.log("Optional: --response <index>");
}

function getArg(flag: string, args: string[]): string | undefined {
  const idx = args.indexOf(flag);
  if (idx === -1) return undefined;
  return args[idx + 1];
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    usage();
    process.exit(1);
  }

  const inputPath = args[0];
  const responseIndex = Number(getArg("--response", args) ?? "0");
  const outPath = getArg("--out", args);
  const format = (getArg("--format", args) ?? "html").toLowerCase();

  const inputFile = Bun.file(inputPath);
  if (!(await inputFile.exists())) {
    console.error(`File not found: ${inputPath}`);
    process.exit(1);
  }

  const content = await inputFile.text();
  const data = JSON.parse(content) as BenchmarkResult;
  const response = data.responses?.[responseIndex];

  if (!response) {
    console.error(`Response index ${responseIndex} not found.`);
    process.exit(1);
  }

  const tokenLevel = response.metrics?.tokenLevel ?? [];
  if (tokenLevel.length === 0) {
    console.error("No token-level metrics found in JSON.");
    process.exit(1);
  }

  const metrics = ["entropy", "perplexity", "normalizedEntropy", "variance", "topKMass", "klDivergence", "giniCoefficient"];
  const positions = tokenLevel.map((t) => Number(t.position ?? 0));
  const series = metrics.map((key) => ({
    key,
    values: tokenLevel.map((t) => Number(t[key])),
  }));

  if (format !== "html" && format !== "svg") {
    console.error(`Unknown format: ${format}`);
    process.exit(1);
  }

  const payload = {
    title: `Context Entropy Plot (${basename(inputPath)})`,
    responseId: response.id,
    positions,
    series,
  };

  const output = format === "svg" ? buildSvg(payload) : buildHtml(payload);
  const defaultOut = `${inputPath}.plot.${format === "svg" ? "svg" : "html"}`;
  const resolvedOut = resolve(outPath ?? defaultOut);
  await Bun.write(resolvedOut, output);

  console.log(`Wrote plot: ${resolvedOut}`);
}

function buildHtml(payload: {
  title: string;
  responseId: string;
  positions: number[];
  series: Array<{ key: string; values: number[] }>;
}): string {
  const colors = getColors();
  const data = JSON.stringify(payload);
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${payload.title}</title>
    <style>
      :root {
        color-scheme: light;
      }
      body {
        font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
        margin: 32px;
        color: #111;
        background: #faf9f6;
      }
      h1 {
        font-size: 20px;
        margin: 0 0 8px 0;
      }
      .meta {
        font-size: 12px;
        color: #555;
        margin-bottom: 16px;
      }
      .controls {
        display: flex;
        flex-wrap: wrap;
        gap: 12px;
        margin-bottom: 12px;
      }
      .chart-wrap {
        border: 1px solid #ddd;
        background: #fff;
        padding: 16px;
        border-radius: 8px;
      }
      canvas {
        width: 100%;
        height: 420px;
      }
      .legend {
        margin-top: 12px;
        display: flex;
        flex-wrap: wrap;
        gap: 10px;
        font-size: 12px;
      }
      .legend span {
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }
      .dot {
        width: 10px;
        height: 10px;
        border-radius: 50%;
        display: inline-block;
      }
    </style>
  </head>
  <body>
    <h1>Context Entropy Metrics</h1>
    <div class="meta">Response: ${payload.responseId}</div>
    <div class="controls" id="controls"></div>
    <div class="chart-wrap">
      <canvas id="chart" width="1200" height="420"></canvas>
      <div class="legend" id="legend"></div>
    </div>

    <script>
      const payload = ${data};
      const colors = ${JSON.stringify(colors)};

      const state = {
        enabled: new Set(payload.series.map(s => s.key))
      };

      const controls = document.getElementById("controls");
      const legend = document.getElementById("legend");

      payload.series.forEach(series => {
        const label = document.createElement("label");
        label.style.display = "inline-flex";
        label.style.alignItems = "center";
        label.style.gap = "6px";
        const input = document.createElement("input");
        input.type = "checkbox";
        input.checked = true;
        input.addEventListener("change", () => {
          if (input.checked) {
            state.enabled.add(series.key);
          } else {
            state.enabled.delete(series.key);
          }
          draw();
        });
        const text = document.createElement("span");
        text.textContent = series.key;
        label.appendChild(input);
        label.appendChild(text);
        controls.appendChild(label);
      });

      function draw() {
        const canvas = document.getElementById("chart");
        const ctx = canvas.getContext("2d");
        const width = canvas.width;
        const height = canvas.height;
        ctx.clearRect(0, 0, width, height);

        const enabledSeries = payload.series.filter(s => state.enabled.has(s.key));
        if (enabledSeries.length === 0) {
          ctx.fillStyle = "#888";
          ctx.fillText("Select at least one metric", 20, 30);
          legend.innerHTML = "";
          return;
        }

        const padding = { left: 50, right: 20, top: 20, bottom: 40 };
        const plotW = width - padding.left - padding.right;
        const plotH = height - padding.top - padding.bottom;

        const allValues = enabledSeries.flatMap(s => s.values).filter(v => Number.isFinite(v));
        const minY = Math.min(...allValues);
        const maxY = Math.max(...allValues);
        const yRange = maxY - minY || 1;

        const xs = payload.positions;
        const minX = Math.min(...xs);
        const maxX = Math.max(...xs);
        const xRange = maxX - minX || 1;

        // Axes
        ctx.strokeStyle = "#ccc";
        ctx.beginPath();
        ctx.moveTo(padding.left, padding.top);
        ctx.lineTo(padding.left, padding.top + plotH);
        ctx.lineTo(padding.left + plotW, padding.top + plotH);
        ctx.stroke();

        ctx.fillStyle = "#666";
        ctx.font = "12px sans-serif";
        ctx.fillText(minY.toFixed(4), 6, padding.top + plotH);
        ctx.fillText(maxY.toFixed(4), 6, padding.top + 10);
        ctx.fillText(String(minX), padding.left, height - 12);
        ctx.fillText(String(maxX), padding.left + plotW - 14, height - 12);

        enabledSeries.forEach(series => {
          ctx.strokeStyle = colors[series.key] || "#333";
          ctx.beginPath();
          series.values.forEach((value, idx) => {
            if (!Number.isFinite(value)) return;
            const x = padding.left + ((xs[idx] - minX) / xRange) * plotW;
            const y = padding.top + plotH - ((value - minY) / yRange) * plotH;
            if (idx === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          });
          ctx.stroke();
        });

        legend.innerHTML = "";
        enabledSeries.forEach(series => {
          const item = document.createElement("span");
          const dot = document.createElement("span");
          dot.className = "dot";
          dot.style.background = colors[series.key] || "#333";
          const text = document.createElement("span");
          text.textContent = series.key;
          item.appendChild(dot);
          item.appendChild(text);
          legend.appendChild(item);
        });
      }

      draw();
    </script>
  </body>
</html>`;
}

function buildSvg(payload: {
  title: string;
  responseId: string;
  positions: number[];
  series: Array<{ key: string; values: number[] }>;
}): string {
  const width = 1200;
  const height = 420;
  const padding = { left: 60, right: 20, top: 30, bottom: 50 };
  const plotW = width - padding.left - padding.right;
  const plotH = height - padding.top - padding.bottom;
  const colors = getColors();

  const allValues = payload.series.flatMap((s) => s.values).filter((v) => Number.isFinite(v));
  const minY = Math.min(...allValues);
  const maxY = Math.max(...allValues);
  const yRange = maxY - minY || 1;

  const xs = payload.positions;
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const xRange = maxX - minX || 1;

  const axis = `
    <line x1="${padding.left}" y1="${padding.top}" x2="${padding.left}" y2="${padding.top + plotH}" stroke="#ccc" />
    <line x1="${padding.left}" y1="${padding.top + plotH}" x2="${padding.left + plotW}" y2="${padding.top + plotH}" stroke="#ccc" />
    <text x="10" y="${padding.top + plotH}" font-size="12" fill="#666">${minY.toFixed(4)}</text>
    <text x="10" y="${padding.top + 12}" font-size="12" fill="#666">${maxY.toFixed(4)}</text>
    <text x="${padding.left}" y="${height - 12}" font-size="12" fill="#666">${minX}</text>
    <text x="${padding.left + plotW - 14}" y="${height - 12}" font-size="12" fill="#666">${maxX}</text>
  `;

  const seriesLines = payload.series
    .map((series) => {
      const points = series.values
        .map((value, idx) => {
          if (!Number.isFinite(value)) return null;
          const x = padding.left + ((xs[idx] - minX) / xRange) * plotW;
          const y = padding.top + plotH - ((value - minY) / yRange) * plotH;
          return `${x.toFixed(2)},${y.toFixed(2)}`;
        })
        .filter(Boolean)
        .join(" ");
      return `<polyline fill="none" stroke="${colors[series.key] ?? "#333"}" stroke-width="2" points="${points}" />`;
    })
    .join("\n");

  const legendItems = payload.series
    .map((series, idx) => {
      const x = padding.left + (idx % 4) * 220;
      const y = padding.top + plotH + 25 + Math.floor(idx / 4) * 16;
      return `
        <rect x="${x}" y="${y - 10}" width="10" height="10" fill="${colors[series.key] ?? "#333"}" />
        <text x="${x + 16}" y="${y - 1}" font-size="12" fill="#333">${series.key}</text>
      `;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="${width}" height="${height}" fill="#faf9f6" />
  <text x="${padding.left}" y="20" font-size="16" fill="#111">Context Entropy Metrics</text>
  <text x="${padding.left}" y="36" font-size="12" fill="#555">Response: ${payload.responseId}</text>
  ${axis}
  ${seriesLines}
  ${legendItems}
</svg>`;
}

function getColors(): Record<string, string> {
  return {
    entropy: "#0b7285",
    perplexity: "#1971c2",
    normalizedEntropy: "#2f9e44",
    variance: "#e67700",
    topKMass: "#e03131",
    klDivergence: "#7048e8",
    giniCoefficient: "#0c8599",
  };
}

main().catch((error) => {
  console.error("Failed:", error);
  process.exit(1);
});
