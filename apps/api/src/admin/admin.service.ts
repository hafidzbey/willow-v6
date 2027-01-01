import { Inject, Injectable } from '@nestjs/common'
import { env } from '@willow/config'
import { PrismaService } from '../prisma/prisma.service'
import { REALTIME_BROKER } from '../realtime/tokens'
import type { RealtimeBroker } from '../realtime/broker'

interface SpanInfo {
  name: string
  duration: number
  status: 'ok' | 'error'
  time: string
}

/**
 * Admin/observability service (§51).
 *
 * Provides dashboard data: outbox counts, recent span snapshots, system stats, and the
 * dashboard HTML page.
 */
@Injectable()
export class AdminService {
  /** Ring buffer of recent trace spans. */
  private readonly recentSpans_: SpanInfo[] = []
  private static readonly MAX_SPANS = 200
  private static readonly SPAN_AGE_MS = 300_000 // 5 min

  constructor(
    private readonly prisma: PrismaService,
    @Inject(REALTIME_BROKER) private readonly broker: RealtimeBroker,
  ) {}

  /** Record a span for the dashboard. Called by the trace interceptor. */
  recordSpan(name: string, durationMs: number, status: 'ok' | 'error'): void {
    this.recentSpans_.push({ name, duration: Math.round(durationMs), status, time: new Date().toISOString() })
    if (this.recentSpans_.length > AdminService.MAX_SPANS) {
      this.recentSpans_.shift()
    }
    this.evictStale()
  }

  /** Return recent spans, newest first. */
  recentSpans(limit = 30): SpanInfo[] {
    this.evictStale()
    return this.recentSpans_.slice(-limit).reverse()
  }

  /** Outbox event counts by status. */
  async outboxCounts(): Promise<Record<string, number>> {
    const rows = await this.prisma.transactionalOutbox.groupBy({
      by: ['status'],
      _count: { status: true },
    })
    const counts: Record<string, number> = {}
    for (const row of rows) {
      counts[row.status] = row._count.status
    }
    return counts
  }

  /** System-level stats. */
  async systemStats(): Promise<Record<string, unknown>> {
    const mem = process.memoryUsage()
    const [outboxCount, connectionCount] = await Promise.all([
      this.prisma.transactionalOutbox.count(),
      this.broker.connectionCount?.() ?? 0,
    ])

    return {
      uptimeSeconds: Math.floor(process.uptime()),
      memory: {
        rssMb: Math.round(mem.rss / 1024 / 1024),
        heapUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
        heapTotalMb: Math.round(mem.heapTotal / 1024 / 1024),
      },
      connections: connectionCount,
      outboxTotal: outboxCount,
      nodeVersion: process.version,
      pid: process.pid,
    }
  }

  /** Full dashboard HTML page. */
  dashboardHtml(): string {
    const secret = encodeURIComponent(this.getSecret())

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Willow Admin</title>
<style>
  * { box-sizing:border-box; margin:0; padding:0; }
  body { font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; background:#0d1117; color:#c9d1d9; padding:24px; }
  h1 { color:#58a6ff; margin-bottom:8px; }
  h2 { color:#8b949e; font-size:1rem; text-transform:uppercase; letter-spacing:0.05em; margin:24px 0 8px; }
  .grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(280px,1fr)); gap:16px; }
  .card { background:#161b22; border:1px solid #30363d; border-radius:8px; padding:16px; }
  .card h3 { color:#58a6ff; font-size:0.875rem; margin-bottom:4px; }
  .card .value { font-size:2rem; font-weight:600; }
  .card .sub { color:#8b949e; font-size:0.8rem; margin-top:4px; }
  table { width:100%; border-collapse:collapse; margin-top:8px; }
  th, td { text-align:left; padding:6px 8px; border-bottom:1px solid #21262d; font-size:0.875rem; }
  th { color:#8b949e; font-weight:600; }
  td { font-family:"SF Mono",Consolas,"Liberation Mono",monospace; }
  .ok { color:#3fb950; }
  .degraded { color:#d29922; }
  .fail { color:#f85149; }
  .badge { display:inline-block; padding:2px 8px; border-radius:12px; font-size:0.75rem; font-weight:500; }
  .badge.ok { background:#1b361c; color:#3fb950; }
  .badge.degraded { background:#362f1b; color:#d29922; }
  .badge.fail { background:#361b1b; color:#f85149; }
  .timestamp { color:#484f58; font-size:0.75rem; }
</style>
</head>
<body>
<h1>⎈ Willow Admin</h1>
<p style="color:#8b949e;margin-bottom:16px;">Operational dashboard — <span id="env"></span> · <span class="timestamp" id="ts"></span></p>

<h2>System Health</h2>
<div id="health" class="grid"></div>

<h2>System Stats</h2>
<div id="stats" class="grid"></div>

<h2>Outbox</h2>
<table id="outbox"><thead><tr><th>Status</th><th>Count</th></tr></thead><tbody id="outbox-body"><tr><td colspan="2">loading&hellip;</td></tr></tbody></table>

<h2>Recent Traces</h2>
<div id="traces"></div>

<script>
const _s = ${JSON.stringify(secret)};
function h(headers) { headers = headers || {}; headers['X-Admin-Secret'] = _s; return headers; }
async function load() {
  const base = window.location.origin;

  // Health
  try {
    const h = await (await fetch(base+'/v1/health/ready')).json();
    document.getElementById('env').textContent = h.status === 'ok' ? '✓ healthy' : '⚠ degraded';
    document.getElementById('health').innerHTML = Object.entries(h.checks).map(([k,v]) =>
      '<div class="card"><h3>'+k+'</h3><div class="value '+(v==='ok'?'ok':'degraded')+'">'+v+'</div></div>'
    ).join('');
  } catch(e) {
    document.getElementById('health').innerHTML = '<div class="card"><h3>health</h3><div class="value fail">unreachable</div></div>';
  }

  // Stats
  try {
    const s = await (await fetch(base+'/v1/admin/stats',{headers:h()})).json();
    document.getElementById('stats').innerHTML =
      '<div class="card"><h3>uptime</h3><div class="value">'+Math.floor(s.uptimeSeconds/60)+'m</div><div class="sub">'+s.uptimeSeconds+'s total</div></div>' +
      '<div class="card"><h3>connections</h3><div class="value">'+s.connections+'</div><div class="sub">WebSocket</div></div>' +
      '<div class="card"><h3>heap</h3><div class="value">'+s.memory.heapUsedMb+' MB</div><div class="sub">used / '+s.memory.heapTotalMb+' MB total</div></div>' +
      '<div class="card"><h3>outbox</h3><div class="value">'+s.outboxTotal+'</div><div class="sub">total events</div></div>';
  } catch(e) {}

  // Outbox
  try {
    const o = await (await fetch(base+'/v1/admin/outbox',{headers:h()})).json();
    document.getElementById('outbox-body').innerHTML = Object.entries(o.counts).map(([k,v]) =>
      '<tr><td>'+k+'</td><td>'+v+'</td></tr>'
    ).join('') || '<tr><td colspan="2">empty</td></tr>';
  } catch(e) {
    document.getElementById('outbox-body').innerHTML = '<tr><td colspan="2">unreachable</td></tr>';
  }

  // Traces
  try {
    const t = await (await fetch(base+'/v1/admin/traces',{headers:h()})).json();
    if (t.spans && t.spans.length) {
      document.getElementById('traces').innerHTML =
        '<table><thead><tr><th>Name</th><th>Duration</th><th>Status</th><th>Time</th></tr></thead><tbody>' +
        t.spans.map(s =>
          '<tr><td>'+s.name+'</td><td>'+s.duration+'ms</td><td class="'+(s.status==='ok'?'ok':'fail')+'">'+s.status+'</td><td class="timestamp">'+s.time+'</td></tr>'
        ).join('') + '</tbody></table>';
    } else {
      document.getElementById('traces').innerHTML = '<p style="color:#8b949e;">No recent traces. Make a request and reload.</p>';
    }
  } catch(e) {
    document.getElementById('traces').innerHTML = '<p style="color:#8b949e;">Trace endpoint unreachable</p>';
  }

  document.getElementById('ts').textContent = new Date().toISOString();
}
document.addEventListener('DOMContentLoaded',() => { load(); setInterval(load, 5000); });
</script>
</body>
</html>`
  }

  private evictStale(): void {
    const cutoff = Date.now() - AdminService.SPAN_AGE_MS
    // `noUncheckedIndexedAccess` makes every index access optional, so the oldest span is read
    // once into a local rather than re-indexed: the array may shrink between the length check
    // and the read.
    for (let oldest = this.recentSpans_[0]; oldest !== undefined; oldest = this.recentSpans_[0]) {
      if (new Date(oldest.time).getTime() >= cutoff) break
      this.recentSpans_.shift()
    }
  }

  private getSecret(): string {
    return (env() as Record<string, unknown>).ADMIN_SECRET as string ?? ''
  }
}