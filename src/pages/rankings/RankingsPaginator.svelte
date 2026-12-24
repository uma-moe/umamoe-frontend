<script lang="ts">
  import IconButton from '@/components/controls/IconButton.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import type { PagedResult } from '@/pages/clubs/community-types';
  import { pageSizeOptions } from './rankings-options';

  interface Props {
    page: number;
    pageSize: string;
    result: PagedResult<unknown> | undefined;
    onpage: (page: number) => void;
    onpagesizechange: () => void;
  }

  let { page, pageSize = $bindable(), result, onpage, onpagesizechange }: Props = $props();
</script>

<div class="mat-paginator">
  <span>Items per page:</span>
  <SelectField
    id="ranking-page-size"
    label="Items per page"
    hideLabel
    options={pageSizeOptions}
    bind:value={pageSize}
    onchange={onpagesizechange}
  />
  <strong>
    {result?.total
      ? `${(page - 1) * Number(pageSize) + 1}–${Math.min(page * Number(pageSize), result.total)} of ${result.total}`
      : '0 of 0'}
  </strong>
  <IconButton
    variant="toolbar"
    icon="arrow-left"
    label="Previous page"
    disabled={page <= 1}
    onclick={() => onpage(page - 1)}
  />
  <IconButton
    variant="toolbar"
    icon="arrow-right"
    label="Next page"
    disabled={page >= (result?.totalPages ?? 1)}
    onclick={() => onpage(page + 1)}
  />
</div>

<style>
  .mat-paginator {
    min-height: 58px;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 13px;
    padding: 8px 12px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-lg);
    font-size: var(--font-sm);
  }
  .mat-paginator :global(.field) {
    width: 84px;
  }
  .mat-paginator strong {
    min-width: 82px;
    font-weight: 500;
    text-align: center;
  }
  @media (max-width: 768px) {
    .mat-paginator {
      display: grid;
      grid-template-columns: minmax(0, 1fr) repeat(2, var(--control-height));
      gap: 4px;
      padding: 8px 12px;
    }
    .mat-paginator > span {
      grid-column: 1;
      text-align: right;
    }
    .mat-paginator :global(.field) {
      grid-column: 2/4;
      justify-self: end;
    }
    .mat-paginator strong {
      grid-column: 1;
      text-align: right;
      padding-right: 16px;
    }
  }
</style>
