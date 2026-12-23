<script lang="ts">
  import Icon from '@/components/Icon.svelte';
  import { actionIcons, decisionSymbol } from './decision-symbols';
  import { gainScale, rollingGains } from '../report/turn-graph';
  import { statIcon } from '@/lib/game-assets/art-links';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import { metrics, valueAt, difference, signed, type ComparedTurn, type Metric } from './compare';

  let {
    rows,
    selected,
    select
  }: { rows: ComparedTurn[]; selected: ComparedTurn; select: (row: ComparedTurn) => void } =
    $props();
  let metric = $state<Metric>('Stats');
  let view = $state('gain');
  let width = $state(800);
  let hover = $state<ComparedTurn>();
  const legend = $derived.by(() => {
    const used = new Set(
      rows.flatMap(({ a, b }) => [decisionSymbol(a.row), decisionSymbol(b.row)])
    );
    return Object.values(actionIcons).filter((symbol) => used.has(symbol));
  });
  const height = 120;
  const totals = $derived(view === 'totals');
  const start = $derived(width < 500 && !totals ? 36 : 46);
  const end = $derived(Math.max(start + 1, width - 12));
  const averaging = $derived(view === 'average');
  const lines = $derived(totals || averaging);
  const points = $derived.by(() => {
    if (!averaging) return rows.map(point);

    const a = rollingGains(rows.map((row) => ({ turn: row.turn, value: row.a.gain(metric) })));
    const b = rollingGains(rows.map((row) => ({ turn: row.turn, value: row.b.gain(metric) })));
    return rows.map(({ turn }, i) => {
      const left = a[i] ?? null;
      const right = b[i] ?? null;
      return { turn, a: left, b: right, gap: difference(left, right) };
    });
  });
  const windowScale = $derived(gainScale(points.flatMap((p) => [p.a, p.b])));
  const when = $derived.by(() => {
    if (averaging) return '5 turns through';
    if (view === 'gain') return 'Change on';
    return 'Start of';
  });
  const peak = $derived(
    totals ? points.flatMap((p) => [p.a ?? 0, p.b ?? 0]) : points.map((p) => Math.abs(p.gap ?? 0))
  );
  const maximum = $derived(Math.max(1, ...peak));
  const unit = $derived(10 ** Math.max(0, Math.floor(Math.log10(maximum)) - 1));
  const scale = $derived(Math.ceil(maximum / (unit * 4)) * unit * 4);
  const ticks = $derived(
    averaging
      ? windowScale.ticks
      : [0, 1, 2, 3, 4].map((step) => (totals ? (step * scale) / 4 : ((step - 2) * scale) / 2))
  );
  const first = $derived(rows[0]?.turn ?? 1);
  const last = $derived(rows.at(-1)?.turn ?? 1);
  const barWidth = $derived(Math.min(22, Math.max(1, ((end - start) / (last - first + 1)) * 0.84)));
  const spacing = $derived((end - start) / Math.max(1, last - first));
  const tile = $derived(Math.max(1, Math.min(17, spacing - 1)));
  const focus = $derived(
    points.find((p) => p.turn === selected.turn) ?? { a: null, b: null, gap: null }
  );
  const previewPoint = $derived(hover && points.find((p) => p.turn === hover?.turn));
  const showNearby = $derived(tile < 12);
  const nearby = $derived.by(() => {
    const count = Math.max(5, Math.min(17, Math.floor((width - 20) / 35)));
    const from = Math.max(
      0,
      Math.min(rows.length - count, rows.indexOf(selected) - Math.floor(count / 2))
    );
    return rows.slice(from, from + count);
  });

  function preview(event: PointerEvent) {
    if (event.pointerType !== 'mouse' || !(event.currentTarget instanceof HTMLInputElement)) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - rect.left - 8) / Math.max(1, rect.width - 16);
    hover = nearest(first + ratio * (last - first));
  }

  function nearest(goal: number) {
    return rows.reduce(
      (best, row) => (Math.abs(row.turn - goal) < Math.abs(best.turn - goal) ? row : best),
      selected
    );
  }

  function point(row: ComparedTurn) {
    const a = view === 'gain' ? row.a.gain(metric) : valueAt(row.a.row, metric);
    const b = view === 'gain' ? row.b.gain(metric) : valueAt(row.b.row, metric);
    return { turn: row.turn, a, b, gap: difference(a, b) };
  }

  function format(value: number | null) {
    if (view === 'gain' || averaging) return signed(value);
    return value?.toLocaleString('en-US') ?? '-';
  }

  function navigate(event: KeyboardEvent) {
    const backwards = event.key === 'ArrowLeft' || event.key === 'ArrowDown';
    if (!backwards && event.key !== 'ArrowRight' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const next = rows[rows.indexOf(selected) + (backwards ? -1 : 1)];
    if (next) select(next);
  }

  function x(turn: number) {
    return start + ((turn - first) / Math.max(1, last - first)) * (end - start);
  }

  function y(value: number) {
    if (averaging)
      return 9 + (height * (windowScale.max - value)) / (windowScale.max - windowScale.min);
    return 9 + (height * (1 - value / scale)) / (totals ? 1 : 2);
  }

  function line(key: 'a' | 'b') {
    let d = '';
    let previous = -1;
    for (const p of points) {
      const value = p[key];
      if (value == null) continue;
      d += (p.turn === previous + 1 ? 'L' : 'M') + x(p.turn) + ' ' + y(value);
      previous = p.turn;
    }
    return d;
  }

  function scrub(event: Event) {
    if (!(event.target instanceof HTMLInputElement)) return;
    const goal = event.target.valueAsNumber;
    const closest = nearest(goal);
    event.target.valueAsNumber = closest.turn;
    select(closest);
  }
</script>

<section aria-label="Progress by turn">
  <div class="controls">
    <SelectField
      id="comparison-metric"
      label="Measure"
      hideLabel
      options={metrics.map((value) => ({ value, label: value === 'Stats' ? 'Stat total' : value }))}
      value={metric}
      onchange={(key) => (metric = metrics.find((v) => v === key) ?? 'Stats')}
    />
    <SegmentedControl
      label="Chart view"
      compact
      options={[
        { value: 'lead', label: 'Lead' },
        { value: 'gain', label: 'Gains' },
        ...(rows.length > 5 ? [{ value: 'average', label: '5-turn avg', short: '5T avg' }] : []),
        { value: 'totals', label: 'Totals' }
      ]}
      bind:value={view}
    />
    <div class="numbers">
      <span>{when} T{selected.turn}</span>
      <strong class="a">
        A {format(focus.a)}
        <span title={selected.a.action ?? undefined}>{selected.a.action ?? '-'}</span>
      </strong>
      <strong class="b">
        B {format(focus.b)}
        <span title={selected.b.action ?? undefined}>{selected.b.action ?? '-'}</span>
      </strong>
      <span>
        A - B <strong>{signed(focus.gap)}</strong>
      </span>
    </div>
  </div>
  <div
    class="plot"
    style:--axis-width={start + 'px'}
    bind:clientWidth={width}
  >
    <svg
      width="100%"
      height={showNearby ? 155 : 203}
      role="img"
      aria-label={metric + ' ' + view + ' by turn, A in blue and B in orange'}
    >
      {#each ticks as value}
        <text
          x={start - 7}
          y={y(value) + 4}
          text-anchor="end"
        >
          {totals ? value.toLocaleString('en-US') : signed(value)}
        </text>
        <line
          class:baseline={!totals && value === 0}
          x1={start}
          x2={end}
          y1={y(value)}
          y2={y(value)}
        />
      {/each}
      {#each ['Junior', 'Classic', 'Senior', 'Finals'] as phase, i}
        {@const from = Math.max(first, 1 + i * 24)}
        {@const to = Math.min(last, i === 3 ? last : 24 * (i + 1))}
        {#if to >= from}
          <line
            x1={x(from)}
            x2={x(from)}
            y1="9"
            y2="129"
          />
          {#if x(to) - x(from) > 32}
            <text
              x={(x(from) + x(to)) / 2}
              y={showNearby ? 149 : 198}
              text-anchor="middle"
            >
              {phase}
            </text>
          {/if}
        {/if}
      {/each}
      {#if averaging && !points.some((p) => p.a !== null || p.b !== null)}
        <text
          x={(start + end) / 2}
          y="69"
          text-anchor="middle"
        >
          No five consecutive gains
        </text>
      {:else if lines}
        <path
          d={line('b')}
          class="b"
          stroke-dasharray="6 3"
        />
        <path
          d={line('a')}
          class="a"
        />
        {#if focus.b != null}
          <circle
            class="b"
            cx={x(selected.turn)}
            cy={y(focus.b)}
            r="5"
          />
        {/if}
        {#if focus.a != null}
          <circle
            class="a"
            cx={x(selected.turn)}
            cy={y(focus.a)}
            r="4"
          />
        {/if}
      {:else}
        {#each points as p}
          {#if p.gap !== null}
            <rect
              x={x(p.turn) - barWidth / 2}
              y={Math.min(y(0), y(p.gap))}
              width={barWidth}
              height={Math.max(1, Math.abs(y(0) - y(p.gap)))}
              class:a={p.gap > 0}
              class:b={p.gap < 0}
              class:active={p.turn === selected.turn}
            />
          {/if}
        {/each}
        {#if focus.gap !== null}
          <circle
            class:a={focus.gap > 0}
            class:b={focus.gap < 0}
            cx={x(selected.turn)}
            cy={y(focus.gap)}
            r="4"
          />
        {/if}
      {/if}
      {#if !showNearby}
        {#each ['a', 'b'] as label, index}
          {@const top = 137 + index * 21}
          <text
            class={label}
            x={start - 14}
            y={top + 13}
            text-anchor="end"
          >
            {label.toUpperCase()}
          </text>
          {#each rows as row}
            {@const outcome = index === 0 ? row.a : row.b}
            {@const symbol = decisionSymbol(outcome.row)}
            {@const left = x(row.turn) - tile / 2}
            {@const iconTop = top + (17 - tile) / 2}
            {#if typeof symbol === 'string'}
              <image
                href={statIcon(symbol)}
                x={left}
                y={iconTop}
                width={tile}
                height={tile}
              />
            {:else if symbol}
              <g
                transform={'translate(' + left + ' ' + iconTop + ')'}
                style:color={symbol.color}
              >
                <Icon
                  name={symbol.icon}
                  size={tile}
                />
              </g>
            {:else}
              <text
                x={x(row.turn)}
                y={top + 12}
                text-anchor="middle"
              >
                -
              </text>
            {/if}
          {/each}
        {/each}
      {/if}
      <line
        class="cursor"
        x1={x(selected.turn)}
        x2={x(selected.turn)}
        y1="9"
        y2="134"
      />
      {#if !showNearby}
        <rect
          class="mark"
          x={x(selected.turn) - tile / 2 - 1}
          width={tile + 2}
          y="135"
          height="42"
          rx="2"
        />
      {/if}
    </svg>
    {#if hover && previewPoint}
      <div
        class="tooltip"
        aria-hidden="true"
        style:left={Math.max(0, Math.min(width - 198, x(hover.turn) - 98)) + 'px'}
      >
        <strong>T{hover.turn} / {hover.calendar}</strong>
        <span class="a">
          A / {hover.a.action ?? '-'}
          <b>{format(previewPoint.a)}</b>
        </span>
        <span class="b">
          B / {hover.b.action ?? '-'}
          <b>{format(previewPoint.b)}</b>
        </span>
      </div>
    {/if}
    <input
      onpointermove={preview}
      onpointerleave={() => (hover = undefined)}
      aria-label="Inspect turn"
      type="range"
      min={first}
      max={last}
      step="1"
      value={selected.turn}
      aria-valuetext={'Turn ' +
        selected.turn +
        ', A ' +
        (selected.a.action ?? 'unknown') +
        ', B ' +
        (selected.b.action ?? 'unknown')}
      onkeydown={navigate}
      oninput={scrub}
    />
  </div>
  {#if showNearby}
    <div
      class="nearby"
      role="group"
      aria-label="Nearby decisions"
    >
      <div class="labels">
        <b class="a">A</b>
        <b class="b">B</b>
      </div>
      {#each nearby as row (row.turn)}
        <button
          aria-pressed={selected === row}
          aria-label={'Turn ' +
            row.turn +
            ', A ' +
            (row.a.action ?? 'unknown') +
            ', B ' +
            (row.b.action ?? 'unknown')}
          onclick={() => select(row)}
        >
          T{row.turn}
          {#each [row.a, row.b] as outcome}
            {@const symbol = decisionSymbol(outcome.row)}
            {#if typeof symbol === 'string'}
              <img
                src={statIcon(symbol)}
                alt={symbol}
                width="17"
                height="17"
              />
            {:else if symbol}
              <span
                style:color={symbol.color}
                title={outcome.action ?? symbol.label}
              >
                <Icon
                  name={symbol.icon}
                  size={17}
                />
              </span>
            {:else}
              <span>-</span>
            {/if}
          {/each}
        </button>
      {/each}
    </div>
  {/if}
  {#if legend.length}
    <ul
      class="legend"
      aria-label="Turn actions"
    >
      {#each legend as symbol}
        <li>
          <span style:color={symbol.color}>
            <Icon
              name={symbol.icon}
              size={15}
            />
          </span>
          {symbol.label}
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  @import './turn-chart.css';
</style>
