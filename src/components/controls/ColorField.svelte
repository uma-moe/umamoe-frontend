<script lang="ts">
  interface Props {
    id: string;
    label: string;
    value: string;
    onchange: (value: string) => void;
  }

  let { id, label, value, onchange }: Props = $props();
</script>

<label for={id}>
  <input
    {id}
    type="color"
    {value}
    oninput={(event) => onchange(event.currentTarget.value)}
  />
  <span>{label}</span>
</label>

<style>
  label {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    min-height: var(--control-height);
    color: var(--text-primary);
    font-size: var(--font-sm);
    cursor: pointer;
  }

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  input {
    flex: none;
    width: 28px;
    height: 20px;
    padding: 0;
    border: 1px solid var(--border-secondary);
    border-radius: var(--radius-xs);
    background: transparent;
    cursor: pointer;
  }

  input::-webkit-color-swatch-wrapper {
    padding: 0;
  }

  input::-webkit-color-swatch {
    border: 0;
    border-radius: 3px;
  }

  input::-moz-color-swatch {
    border: 0;
    border-radius: 3px;
  }

  input:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
</style>
