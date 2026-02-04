import { basename, resolve } from "path";

type BenchmarkResult = {
  responses: Array<{
    id: string;
    promptId?: string;
    prompt?: string;
    promptText?: string;
    provider?: string;
    model?: string;
    metrics: {
      tokenLevel: Array<Record<string, number>>;
    };
  }>;
  prompts?: Array<{ id: string; prompt: string }>;
  benchmarkDefinition?: { prompts?: Array<{ id: string; prompt: string }> };
};

function usage() {
  console.log("Usage: bun run examples/plot-json.ts <context-entropy.json> [--out <file>] [--format html|svg]");
  console.log("Optional: --response <index>");
  console.log("Optional: --prompt <text> or --prompt-file <path>");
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
  const promptOverride = getArg("--prompt", args);
  const promptFile = getArg("--prompt-file", args);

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

  let promptText = promptOverride;
  if (!promptText && promptFile) {
    promptText = await Bun.file(promptFile).text();
  }

  if (!promptText) {
    promptText =
      response.prompt ??
      response.promptText ??
      findPromptById(data, response.promptId);
  }

  const metrics = ["entropy", "perplexity", "normalizedEntropy", "variance", "topKMass", "klDivergence", "giniCoefficient"];
  const positions = tokenLevel.map((t) => Number(t.position ?? 0));
  const tokens = tokenLevel.map((t) => String(t.token ?? ""));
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
    prompt: promptText,
    model: response.model,
    provider: response.provider,
    positions,
    tokens,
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
  prompt?: string;
  model?: string;
  provider?: string;
  positions: number[];
  tokens: string[];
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
      .prompt {
        border: 1px solid #ddd;
        background: #fff;
        padding: 12px 14px;
        border-radius: 8px;
        margin-bottom: 16px;
        white-space: pre-wrap;
        font-size: 13px;
      }
      .heatmap {
        border: 1px solid #ddd;
        background: #fff;
        padding: 12px;
        border-radius: 8px;
        margin-top: 12px;
      }
      .heatmap-title {
        font-size: 12px;
        color: #555;
        margin-bottom: 8px;
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .heatmap-title select {
        font-size: 12px;
        padding: 2px 6px;
      }
      .token-row {
        display: flex;
        flex-wrap: wrap;
        gap: 4px 2px;
      }
      .token {
        display: inline-flex;
        align-items: center;
        padding: 2px 6px;
        border-radius: 4px;
        font-size: 12px;
        border: 1px solid rgba(0,0,0,0.08);
        white-space: pre;
      }
      .legend-bar {
        height: 8px;
        border-radius: 999px;
        background: linear-gradient(90deg, #0b7285, #e03131);
        margin-top: 10px;
      }
      .legend-labels {
        display: flex;
        justify-content: space-between;
        font-size: 11px;
        color: #666;
        margin-top: 4px;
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
    <div class="meta">Model: ${payload.model ?? "unknown"} | Provider: ${payload.provider ?? "unknown"}</div>
    <div class="prompt" id="prompt"></div>
    <div class="controls" id="controls"></div>
    <div class="chart-wrap">
      <canvas id="chart" width="1200" height="420"></canvas>
      <div class="legend" id="legend"></div>
    </div>
    <div class="heatmap">
      <div class="heatmap-title">
        <span id="heatmap-label">Token Heatmap</span>
        <select id="heatmap-metric"></select>
      </div>
      <div class="token-row" id="heatmap"></div>
      <div class="legend-bar"></div>
      <div class="legend-labels">
        <span id="legend-min"></span>
        <span id="legend-max"></span>
      </div>
    </div>

    <script>
      const payload = ${data};
      const colors = ${JSON.stringify(colors)};

      const state = {
        enabled: new Set(payload.series.map(s => s.key))
      };

      const controls = document.getElementById("controls");
      const legend = document.getElementById("legend");
      const promptEl = document.getElementById("prompt");
      const heatmapEl = document.getElementById("heatmap");
      const heatmapMetric = document.getElementById("heatmap-metric");
      const heatmapLabel = document.getElementById("heatmap-label");

      if (payload.prompt) {
        promptEl.textContent = payload.prompt;
      } else {
        promptEl.textContent = "Prompt not found. Provide --prompt or include it in the JSON.";
      }

      function getSeriesValues(key) {
        const series = payload.series.find(s => s.key === key);
        return series ? series.values.map(v => Number(v)) : [];
      }

      function colorForValue(value, minValue, maxValue) {
        if (!Number.isFinite(value)) return "rgba(0,0,0,0.1)";
        const t = (value - minValue) / ((maxValue - minValue) || 1);
        const start = [11, 114, 133];
        const end = [224, 49, 49];
        const r = Math.round(start[0] + (end[0] - start[0]) * t);
        const g = Math.round(start[1] + (end[1] - start[1]) * t);
        const b = Math.round(start[2] + (end[2] - start[2]) * t);
        return \`rgb(\${r}, \${g}, \${b})\`;
      }

      function textColorForBackground(rgb) {
        const match = rgb.match(/\\d+/g);
        if (!match) return "#111";
        const [r, g, b] = match.map(Number);
        const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        return luminance > 0.6 ? "#111" : "#fff";
      }

      function formatToken(token) {
        if (!token) return "∅";
        return token
          .replace(/\\n/g, "⏎")
          .replace(/\\t/g, "⇥")
          .replace(/ /g, "\\u00a0");
      }

      payload.series.forEach(series => {
        const opt = document.createElement("option");
        opt.value = series.key;
        opt.textContent = series.key;
        heatmapMetric.appendChild(opt);
      });

      function renderHeatmap(metricKey) {
        const values = getSeriesValues(metricKey);
        const finiteValues = values.filter(v => Number.isFinite(v));
        const minValue = Math.min(...finiteValues);
        const maxValue = Math.max(...finiteValues);

        document.getElementById("legend-min").textContent = minValue.toFixed(4);
        document.getElementById("legend-max").textContent = maxValue.toFixed(4);
        heatmapLabel.textContent = "Token Heatmap (" + metricKey + ")";

        heatmapEl.innerHTML = "";
        payload.tokens.forEach((token, idx) => {
          const value = values[idx];
          const span = document.createElement("span");
          span.className = "token";
          span.textContent = formatToken(token);
          const color = colorForValue(value, minValue, maxValue);
          span.style.background = color;
          span.style.color = textColorForBackground(color);
          span.title = "#" + idx + " \\"" + token + "\\"\\n" + metricKey + ": " + value.toFixed(6);
          heatmapEl.appendChild(span);
        });
      }

      const defaultMetric = payload.series.some(s => s.key === "entropy") ? "entropy" : payload.series[0].key;
      heatmapMetric.value = defaultMetric;
      heatmapMetric.addEventListener("change", () => {
        renderHeatmap(heatmapMetric.value);
      });
      renderHeatmap(defaultMetric);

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
  prompt?: string;
  model?: string;
  provider?: string;
  positions: number[];
  tokens: string[];
  series: Array<{ key: string; values: number[] }>;
}): string {
  const width = 1200;
  const padding = { left: 60, right: 20 };
  const chart = {
    x: padding.left,
    y: 90,
    width: width - padding.left - padding.right,
    height: 260,
  };
  const plotW = chart.width;
  const plotH = chart.height;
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
    <line x1="${chart.x}" y1="${chart.y}" x2="${chart.x}" y2="${chart.y + plotH}" stroke="#ccc" />
    <line x1="${chart.x}" y1="${chart.y + plotH}" x2="${chart.x + plotW}" y2="${chart.y + plotH}" stroke="#ccc" />
    <text x="10" y="${chart.y + plotH}" font-size="12" fill="#666">${minY.toFixed(4)}</text>
    <text x="10" y="${chart.y + 12}" font-size="12" fill="#666">${maxY.toFixed(4)}</text>
    <text x="${chart.x}" y="${chart.y + plotH + 30}" font-size="12" fill="#666">${minX}</text>
    <text x="${chart.x + plotW - 14}" y="${chart.y + plotH + 30}" font-size="12" fill="#666">${maxX}</text>
  `;

  const seriesLines = payload.series
    .map((series) => {
      const points = series.values
        .map((value, idx) => {
          if (!Number.isFinite(value)) return null;
          const x = chart.x + ((xs[idx] - minX) / xRange) * plotW;
          const y = chart.y + plotH - ((value - minY) / yRange) * plotH;
          return `${x.toFixed(2)},${y.toFixed(2)}`;
        })
        .filter(Boolean)
        .join(" ");
      return `<polyline fill="none" stroke="${colors[series.key] ?? "#333"}" stroke-width="2" points="${points}" />`;
    })
    .join("\n");

  const legendItems = payload.series
    .map((series, idx) => {
      const x = chart.x + (idx % 4) * 220;
      const y = chart.y + plotH + 35 + Math.floor(idx / 4) * 16;
      return `
        <rect x="${x}" y="${y - 10}" width="10" height="10" fill="${colors[series.key] ?? "#333"}" />
        <text x="${x + 16}" y="${y - 1}" font-size="12" fill="#333">${series.key}</text>
      `;
    })
    .join("\n");

  const legendRows = Math.ceil(payload.series.length / 4);
  const legendHeight = legendRows * 16;
  const heatmapStartY = chart.y + plotH + 35 + legendHeight + 20;
  const heatmapMetric = getSeriesValues(payload.series, "entropy") ?? payload.series[0].values;
  const heatmap = buildHeatmapSvg(payload.tokens, heatmapMetric, chart.x, heatmapStartY, width - padding.right);
  const height = heatmapStartY + heatmap.height + 30;
  const promptLine = payload.prompt ? truncateText(payload.prompt, 140) : "Prompt not found";
  const modelLine = `${payload.model ?? "unknown"} (${payload.provider ?? "unknown"})`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="${width}" height="${height}" fill="#faf9f6" />
  <text x="${chart.x}" y="24" font-size="16" fill="#111">Context Entropy Metrics</text>
  <text x="${chart.x}" y="40" font-size="12" fill="#555">Response: ${payload.responseId}</text>
  <text x="${chart.x}" y="54" font-size="12" fill="#555">Model: ${escapeXml(modelLine)}</text>
  <text x="${chart.x}" y="68" font-size="12" fill="#555">Prompt: ${escapeXml(promptLine)}</text>
  ${axis}
  ${seriesLines}
  ${legendItems}
  ${heatmap.svg}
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

function findPromptById(data: BenchmarkResult, promptId?: string): string | undefined {
  if (!promptId) return undefined;
  const allPrompts = [
    ...(data.prompts ?? []),
    ...((data.benchmarkDefinition?.prompts as Array<{ id: string; prompt: string }>) ?? []),
  ];
  const match = allPrompts.find((item) => item.id === promptId);
  return match?.prompt;
}

function buildHeatmapSvg(
  tokens: string[],
  values: number[],
  startX: number,
  startY: number,
  maxX: number
): { svg: string; height: number } {
  const rowHeight = 22;
  const padding = 4;
  const minValue = Math.min(...values.filter(v => Number.isFinite(v)));
  const maxValue = Math.max(...values.filter(v => Number.isFinite(v)));
  let x = startX;
  let y = startY;
  let rows = 1;
  const elements: string[] = [];

  tokens.forEach((token, idx) => {
    const value = values[idx];
    const width = Math.max(28, token.length * 7 + 12);
    if (x + width > maxX) {
      x = startX;
      y += rowHeight + 4;
      rows += 1;
    }
    const color = colorForEntropy(value, minValue, maxValue);
    elements.push(
      `<rect x="${x}" y="${y}" width="${width}" height="${rowHeight}" rx="4" ry="4" fill="${color}" stroke="rgba(0,0,0,0.08)"/>`
    );
    const textColor = textColorForBackground(color);
    const tokenText = escapeXml(formatTokenLabel(token));
    elements.push(
      `<text x="${x + padding}" y="${y + rowHeight - 6}" font-size="12" fill="${textColor}">${tokenText}</text>`
    );
    x += width + 4;
  });

  elements.push(
    `<text x="${startX}" y="${y + rowHeight + 18}" font-size="11" fill="#666">Token heatmap (entropy, low → high)</text>`
  );
  const height = rows * (rowHeight + 4) + 28;
  return { svg: elements.join("\n"), height };
}

function colorForEntropy(value: number, min: number, max: number): string {
  if (!Number.isFinite(value)) return "rgba(0,0,0,0.1)";
  const t = (value - min) / ((max - min) || 1);
  const start = [11, 114, 133];
  const end = [224, 49, 49];
  const r = Math.round(start[0] + (end[0] - start[0]) * t);
  const g = Math.round(start[1] + (end[1] - start[1]) * t);
  const b = Math.round(start[2] + (end[2] - start[2]) * t);
  return `rgb(${r}, ${g}, ${b})`;
}

function textColorForBackground(color: string): string {
  const match = color.match(/\d+/g);
  if (!match) return "#111";
  const [r, g, b] = match.map(Number);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.6 ? "#111" : "#fff";
}

function truncateText(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return text.slice(0, maxLen - 1) + "…";
}

function escapeXml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function getSeriesValues(series: Array<{ key: string; values: number[] }>, key: string): number[] | null {
  const match = series.find((item) => item.key === key);
  return match ? match.values.map((value) => Number(value)) : null;
}

function formatTokenLabel(token: string): string {
  if (!token) return "∅";
  return token.replace(/\n/g, "⏎").replace(/\t/g, "⇥").replace(/ /g, "\u00a0");
}

main().catch((error) => {
  console.error("Failed:", error);
  process.exit(1);
});
