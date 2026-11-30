<script lang="ts">
  import HpBudgetStrip from './HpBudgetStrip.svelte';
  import type { HpLedger } from './hp-ledger';
  import type { HpPhaseBudget } from './hp-needed';
  import { signed, whole } from './hp-result';

  interface Props {
    ledger: HpLedger;
    budget?: HpPhaseBudget;
    /** The result has a distribution over many races, so the ledger is the median race's. */
    median: boolean;
  }

  let { ledger, budget, median }: Props = $props();

  const hasSkills = $derived(ledger.skills.length > 0);
</script>

<section
  class="bill-card"
  aria-label="HP breakdown"
>
  <header class="bill-head">
    <h3>Where the HP goes</h3>
    <span class="meta">{median ? 'Median race' : 'Single race'}</span>
  </header>

  {#if budget}
    <HpBudgetStrip
      maxHp={budget.maxHp}
      recovered={budget.recovered}
      debuffs={budget.debuffs}
      left={budget.left}
      short={budget.short}
      phases={budget.phases}
    />
  {/if}

  <table
    class="ledger"
    class:with-budget={Boolean(budget)}
  >
    <caption class="sr-only">HP from the start to the finish</caption>
    <tbody>
      <tr class="start">
        <th scope="row">Max HP</th>
        <td>{whole(ledger.maxHp)}</td>
      </tr>
      <tr
        class:minus={ledger.running < 0}
        title={hasSkills ? 'HP her running used, apart from the skills below' : undefined}
      >
        <th scope="row">Running</th>
        <td>{signed(ledger.running)}</td>
      </tr>
      {#if hasSkills}
        <tr
          class:minus={ledger.skillsTotal < 0}
          class:plus={ledger.skillsTotal > 0}
          title="Her finish HP with each skill against the same race without it"
        >
          <th scope="row">Skills</th>
          <td>{signed(ledger.skillsTotal)}</td>
        </tr>
        {#each ledger.skills as skill (skill.skillId)}
          <tr
            class="item"
            class:minus={skill.hp < 0}
            class:plus={skill.hp > 0}
          >
            <th scope="row">
              {#if skill.icon}
                <img
                  src={skill.icon}
                  alt=""
                  width="16"
                  height="16"
                  loading="lazy"
                />
              {/if}
              <span class="item-name">{skill.name}</span>
            </th>
            <td>{signed(skill.hp)}</td>
          </tr>
        {/each}
      {/if}
      {#if ledger.recovery > 0}
        <tr class="plus">
          <th scope="row">{hasSkills ? 'Other recovery' : 'Recovery'}</th>
          <td>{signed(ledger.recovery)}</td>
        </tr>
      {/if}
      {#if ledger.debuffs > 0}
        <tr class="minus">
          <th scope="row">HP debuffs</th>
          <td>{signed(-ledger.debuffs)}</td>
        </tr>
      {/if}
      <tr
        class="total"
        class:short={ledger.exhausted}
        class:plus={!ledger.exhausted}
      >
        <th scope="row">{ledger.exhausted ? 'Short at finish' : 'Finish HP'}</th>
        <td>{whole(ledger.finish)}</td>
      </tr>
    </tbody>
  </table>
  {#if ledger.wastedRecoveryHp >= 1}
    <p class="overheal">
      Overheal: <strong>{whole(ledger.wastedRecoveryHp)} HP</strong>
      wasted above max HP
    </p>
  {/if}
</section>

<style>
  @import './hp-bill.css';
</style>
