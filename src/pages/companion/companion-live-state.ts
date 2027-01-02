import { trainerDisplayName } from '@/lib/profile/trainer-name';
import {
  readTraineeLevel,
  readTraineeUpgrades,
  type TraineeUpgrades
} from '@/lib/game-data/cards/trainee-upgrades';
import type { ClientEnvelope } from '@/services/client/generated/client-envelope';
import { isWindowOpacity } from './appearance/appearance';
import {
  parseUploadHealth,
  type UploadHealth,
  type UploadProblem
} from './connection/upload-health';
import { stripUnityTags } from './unity-rich-text';

export type { UploadHealth, UploadProblem };

export type DesktopWindowLayout =
  | 'right-half'
  | 'right-third'
  | 'full'
  | 'beside-game'
  | 'career-slot'
  | 'game-overlay'
  | 'pop-out';

export type GameDisplayMode = 'windowed' | 'bordered-full' | 'borderless';

export type ScreenshotLayout = 'vertical' | 'compact';

export type ScreenshotHotkey = 'F9' | 'F10' | 'Ctrl+Shift+C' | 'off';

export interface ScreenshotRenderRequestPayload {
  requestId: string;
  veteran: Record<string, unknown>;
  layout: ScreenshotLayout;
  showLooped: boolean;
  trainerName: string;
}

export type DesktopWindowAction =
  | DesktopWindowLayout
  | 'toggle-overlay'
  | 'toggle-overlay-lock'
  | 'game-windowed'
  | 'game-bordered-full'
  | 'game-borderless'
  | 'toggle-topmost'
  | 'topmost-on'
  | 'topmost-off'
  | 'focus'
  | 'open_browser'
  | 'open-browser'
  | 'close';

export interface DesktopCompanionCapabilities {
  localAutomation: boolean;
  windowDocking: boolean;
  silentMode: boolean;
  discordRpc: boolean;
  alwaysOnTop: boolean;
  gameDisplay: boolean;
  careerSlot: boolean;
  overlayTransparency: boolean;
  autoUpdate: boolean;
}

export interface DiscordRpcButtonPayload {
  label: string;
  url: string;
}

export interface DesktopBrowserOption {
  id: string;
  label: string;
  kind: 'chromium' | 'firefox' | 'other';
  appMode: boolean;
  isDefault: boolean;
}

const INSTALLATION_STATES = ['connected', 'not_connected', 'removed', 'banned'] as const;

/** What Umapyon knows about the account it uploads for. */
export interface UmapyonInstallation {
  state: (typeof INSTALLATION_STATES)[number];
  userId: string | null;
  /** The public key, signed for a user that asked to connect. */
  registration: { userId: string; key: string; proof: string } | null;
}

export interface DesktopCompanionStatus {
  companionVersion: string;
  pluginConnected: boolean;
  uploadKey: boolean;
  /** Missing in versions that still upload with a token. */
  installation: UmapyonInstallation | null;
  silentMode: boolean;
  setupCompleted: boolean;
  openOnGameStart: boolean;
  windowOpacity: number | null;
  overlayActive: boolean;
  overlayClickThroughLocked: boolean;
  windowLayout: DesktopWindowLayout;
  gameDisplayMode: GameDisplayMode;
  companionBrowser: string;
  defaultBrowserLabel: string | null;
  availableBrowsers: DesktopBrowserOption[];
  alwaysOnTop: boolean;
  discordRpc: boolean;
  discordRpcConnected: boolean;
  discordRpcDetails: string | null;
  discordRpcState: string | null;
  discordRpcImage: string | null;
  discordRpcLargeText: string | null;
  discordRpcSmallImage: string | null;
  discordRpcSmallText: string | null;
  discordRpcStartedAt: number | null;
  discordRpcButtons: DiscordRpcButtonPayload[];
  discordRpcSummary: string | null;
  localArchive: boolean;
  branch: string;
  gameDetected: boolean;
  gameRunning: boolean;
  gameEdition: string | null;
  hookLabel: string;
  uploadLabel: string;
  uploadHealth: UploadHealth | null;
  screenshotLayout: ScreenshotLayout;
  screenshotAutoSave: boolean;
  screenshotShowLooped: boolean;
  screenshotHotkey: ScreenshotHotkey;
  capabilities: DesktopCompanionCapabilities;
}

export interface LiveCareerEventChoicePayload {
  choice_number: number;
  label: string;
  prediction_mark: number;
}

export interface LiveCareerEventPayload {
  capture_id: string;
  turn: number;
  card_id: number;
  scenario_id: number;
  story_id: number;
  event_id: number;
  support_card_id: number;
  chara_id: number;
  choice_count: number;
  choice_numbers: number[];
  choices?: LiveCareerEventChoicePayload[];
  hovered_choice_number?: number | null;
  cleared?: boolean;
}

export interface LiveTrainingSelectPayload {
  in_training: boolean;
  command_id: number;
  facility: number | null;
  hovered_command_id?: number | null;
  hovered_facility?: number | null;
}

export interface ChoiceRewardGainPayload {
  display_id: number;
  effect_value_0: number;
  effect_value_1: number;
  effect_value_2: number;
}

export interface ChoiceRewardBranchPayload {
  branch_index: number;
  gains: ChoiceRewardGainPayload[];
}

export interface ChoiceRewardOptionPayload {
  choice_number: number;
  branches: ChoiceRewardBranchPayload[];
}

export interface LiveEventEffectsPayload {
  story_id: number;
  cached: boolean;
  choices: ChoiceRewardOptionPayload[];
}

export interface SparkAncestor {
  positionId: number;
  cardId: number;
  factors: number[];
}

export interface LiveCareerFactorsPayload {
  lineage?: SparkAncestor[];
  capture_id: string;
  trained_chara_id: number;
  card_id: number;
  scenario_id: number;
  rank_score: number;
  rarity: number;
  stats: [number, number, number, number, number];
  aptitudes: LiveAptitudesPayload | null;
  factors: number[];
  candidate_factors: number[];
  reroll_count: number;
  max_reroll_count: number | null;
  skill_ids: number[];
  win_saddle_ids: number[];
  stage: 'finish' | 'reroll' | 'resume';
}

export interface LiveRaceResultPayload {
  capture_id: string;
  turn: number;
  program_id: number;
  result_rank: number;
  stat_gains: [number, number, number, number, number];
  skill_points: number;
  energy_delta: number;
  fans: number;
}

export interface LiveCareerRaceRunnerPayload {
  is_player: boolean;
  frame_order: number;
  card_id: number;
  chara_id: number;
  mob_id: number;
  npc_type: number;
  name: string;
  stats: [number, number, number, number, number];
  running_style: number;
  motivation: number;
  aptitudes: LiveAptitudesPayload;
  skills: LiveSkillPayload[];
  popularity: number;
  team_id: number;
  team_member_id: number;
  team_rank: number;
  single_mode_win_count: number;
  fan_count?: number | null;
}

export type LiveCareerRacePreviewStage = 'projected' | 'analyze' | 'entry' | 'started';

export interface LiveCareerRacePreviewPayload {
  capture_id: string;
  stage: LiveCareerRacePreviewStage;
  turn: number;
  program_id: number;
  race_instance_id: number;
  course_id: number;
  race_name: string;
  grade: number;
  distance: number;
  ground: number;
  season: number;
  weather: number;
  ground_condition: number;
  start_time: number;
  continue_num: number;
  is_force_running_style: boolean;
  player_index: number;
  runners: LiveCareerRaceRunnerPayload[];
}

export interface LivePartnerPayload {
  chara_id: number;
  bond: number;
  bond_pressure?: number | null;
}

export interface LiveEvaluationPayload {
  chara_id: number;
  bond: number;
  training_facility?: number | null;
  bond_pressure?: number | null;
  story_step: number;
  is_appear: boolean;
}

export interface LiveFacilityPayload {
  facility: number;
  level?: number | null;
  fail_rate?: number | null;
  gains: [number, number, number, number, number];
  total_gain: number;
  partners: LivePartnerPayload[];
}

export interface LiveAptitudesPayload {
  distance: [number, number, number, number];
  style: [number, number, number, number];
  ground: [number, number];
}

export interface LiveScenarioPayload {
  id: number;
  state: Record<string, unknown>;
}

export interface LiveDeckSlotPayload {
  slot: number;
  support_card_id: number;
}

export interface LiveSkillPayload {
  skill_id: number;
  level: number;
}

export interface LiveSkillTipPayload {
  group_id: number;
  rarity: number;
  level: number;
}

export interface LiveInspirationFactorPayload {
  factor_id: number;
  position_id: number | null;
  chara_id: number | null;
  level: number | null;
}

export interface LiveCareerInspirationPayload {
  capture_id: string;
  turn: number;
  card_id: number;
  scenario_id: number;
  factors: LiveInspirationFactorPayload[];
  stats: [number, number, number, number, number] | null;
  aptitudes: LiveAptitudesPayload | null;
  skill_tips: LiveSkillTipPayload[];
}

export type LiveCareerPhaseName =
  'training' | 'pre_complete' | 'skills_shop' | 'inspiration' | 'complete';

export interface LiveCareerPhasePayload {
  capture_id: string;
  phase: LiveCareerPhaseName;
  view_id: number;
  turn: number;
  card_id: number;
  scenario_id: number;
  // Null when the companion does not know the run yet or is too old to send it.
  single_mode_chara_id: number | null;
  /** Null when the companion is too old to send it. */
  talent_level: number | null;
  skill_points: number | null;
  stats: [number, number, number, number, number] | null;
  aptitudes: LiveAptitudesPayload | null;
  skills: LiveSkillPayload[];
  skill_tips: LiveSkillTipPayload[];
}

export interface LiveSkillShopOverlay {
  turn: number;
  card_id: number;
  scenario_id: number;
  talent_level?: number | null;
  skill_points: number | null;
  stats: [number, number, number, number, number] | null;
  aptitudes: LiveAptitudesPayload | null;
  skills: LiveSkillPayload[];
  skill_tips: LiveSkillTipPayload[];
}

export interface LiveReservedRacePayload {
  year: number;
  program_id: number;
}

export interface LiveTrainingTurnPayload {
  capture_id: string;
  turn: number;
  month: number;
  card_id: number;
  scenario_id: number;
  energy: number;
  max_energy: number;
  mood: number;
  skill_points: number;
  fans: number;
  evaluation_value: number | null;
  total_races: number;
  win_count: number;
  star: number;
  stats: [number, number, number, number, number];
  stat_caps: number[];
  conditions: number[];
  aptitudes: LiveAptitudesPayload | null;
  scenario: LiveScenarioPayload | null;
  facilities: LiveFacilityPayload[];
  bond_pressures: number[];
  evaluations: LiveEvaluationPayload[];
  deck: LiveDeckSlotPayload[];
  skills: LiveSkillPayload[];
  reserved_races: LiveReservedRacePayload[];
  region?: string;
}

export interface LiveCareerPacketPayload {
  capture_id: string;
  turn: number;
  card_id: number;
  scenario_id: number;
  fans: number;
  deck_ids: number[];
  kind: 'home' | 'event' | 'static';
  career_static: {
    schema?: string;
    chara_info?: Record<string, unknown>;
  };
  data: Record<string, unknown>;
  // chara_info from a later same-turn event packet. It can hold only some of the fields.
  event_chara_info?: Record<string, unknown>;
  // Latest wins known for this run, kept because only race results and career loads send them.
  win_saddle_ids?: number[];
  region?: string;
}

export interface LiveCharacterEntry extends TraineeUpgrades {
  card_id: number;
  talent_level: number;
}

export type GameRegion = 'global' | 'jp';

export function normalizeRegion(raw: unknown): GameRegion {
  return typeof raw === 'string' && raw.trim().toLowerCase() === 'jp' ? 'jp' : 'global';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asInt(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.trunc(value);
  return fallback;
}

function asOptionalInt(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.trunc(value);
  return null;
}

function asOptionalNum(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return null;
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function asBool(value: unknown, fallback = false): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function parseWindowLayout(value: unknown): DesktopWindowLayout {
  switch (value) {
    case 'right-third':
    case 'right_third':
      return 'right-third';
    case 'full':
      return 'full';
    case 'beside-game':
    case 'beside_game':
      return 'beside-game';
    case 'career-slot':
    case 'career_slot':
      return 'career-slot';
    case 'game-overlay':
    case 'game_overlay':
      return 'game-overlay';
    case 'pop-out':
    case 'pop_out':
      return 'pop-out';
    default:
      return 'right-half';
  }
}

function parseGameDisplayMode(value: unknown): GameDisplayMode {
  switch (value) {
    case 'bordered-full':
    case 'bordered_full':
      return 'bordered-full';
    case 'borderless':
      return 'borderless';
    default:
      return 'windowed';
  }
}

export function toDesktopWireWindowLayout(
  layout: DesktopWindowLayout
):
  | 'right_half'
  | 'right_third'
  | 'full'
  | 'beside_game'
  | 'career_slot'
  | 'game_overlay'
  | 'pop_out' {
  switch (layout) {
    case 'right-third':
      return 'right_third';
    case 'full':
      return 'full';
    case 'beside-game':
      return 'beside_game';
    case 'career-slot':
      return 'career_slot';
    case 'game-overlay':
      return 'game_overlay';
    case 'pop-out':
      return 'pop_out';
    default:
      return 'right_half';
  }
}

export function toDesktopWireWindowAction(action: DesktopWindowAction): string {
  switch (action) {
    case 'right-third':
      return 'snap_third';
    case 'right-half':
      return 'snap_half';
    case 'full':
      return 'snap_full';
    case 'beside-game':
      return 'snap_beside_game';
    case 'career-slot':
      return 'snap_career_slot';
    case 'game-overlay':
      return 'game_overlay';
    case 'toggle-overlay':
      return 'toggle_overlay';
    case 'toggle-overlay-lock':
      return 'toggle_overlay_lock';
    case 'pop-out':
      return 'snap_pop_out';
    case 'game-windowed':
      return 'game_windowed';
    case 'game-bordered-full':
      return 'game_bordered_full';
    case 'game-borderless':
      return 'game_borderless';
    case 'toggle-topmost':
      return 'toggle_topmost';
    case 'topmost-on':
      return 'topmost_on';
    case 'topmost-off':
      return 'topmost_off';
    case 'open-browser':
      return 'open_browser';
    default:
      return action;
  }
}

export function formatDesktopWindowLayout(layout: DesktopWindowLayout): string {
  switch (layout) {
    case 'right-third':
      return 'Right 1/3';
    case 'full':
      return 'Full screen';
    case 'beside-game':
      return 'Beside game';
    case 'career-slot':
      return 'Career slot';
    case 'game-overlay':
      return 'Full Game Overlay';
    case 'pop-out':
      return 'Pop-out';
    default:
      return 'Right 1/2';
  }
}

export function shouldAcceptCareerPacket(
  current: LiveCareerPacketPayload | null,
  incoming: LiveCareerPacketPayload
): boolean {
  if (incoming.kind === 'home') return true;
  if (!current) return true;
  if (incoming.kind === 'static') {
    if (current.kind === 'home') return false;
    return current.card_id !== incoming.card_id || current.turn !== incoming.turn;
  }
  if (current.kind === 'home' && isSameRunTurn(current, incoming)) return false;
  return true;
}

// An event packet without a card_id (parsed as 0) belongs to the current run.
function isSameRunTurn(current: LiveCareerPacketPayload, incoming: LiveCareerPacketPayload) {
  const isSameCard = incoming.card_id === 0 || incoming.card_id === current.card_id;
  return isSameCard && incoming.turn === current.turn;
}

/**
 * Returns the current home packet refreshed with a same-turn event packet's chara_info,
 * or null when the incoming packet is not such an event. Keeps the home command data.
 */
export function withEventCharaInfo(
  current: LiveCareerPacketPayload | null,
  incoming: LiveCareerPacketPayload
): LiveCareerPacketPayload | null {
  if (!current || current.kind !== 'home' || incoming.kind !== 'event') return null;
  if (!isSameRunTurn(current, incoming)) return null;

  const common = isRecord(incoming.data.single_mode_load_common)
    ? incoming.data.single_mode_load_common
    : null;
  const eventCharaInfo = isRecord(incoming.data.chara_info)
    ? incoming.data.chara_info
    : isRecord(common?.chara_info)
      ? common.chara_info
      : null;
  if (!eventCharaInfo) return null;

  const winSaddleIds = readWinSaddleIds(incoming.data);

  return {
    ...current,
    event_chara_info: eventCharaInfo,
    ...(winSaddleIds && { win_saddle_ids: winSaddleIds })
  };
}

// Returns null when the packet omits the wins, which does not mean the run has none.
function readWinSaddleIds(data: Record<string, unknown>): number[] | null {
  const common = isRecord(data.single_mode_load_common) ? data.single_mode_load_common : null;
  const sources = [data, common, data.chara_info, common?.chara_info];

  for (const source of sources) {
    if (isRecord(source) && Array.isArray(source.win_saddle_id_array)) {
      return parseIntList(source.win_saddle_id_array);
    }
  }

  return null;
}

export function extractPacketWinSaddleIds(
  packet: LiveCareerPacketPayload | null | undefined
): number[] {
  if (!packet) return [];

  return packet.win_saddle_ids ?? readWinSaddleIds(packet.data) ?? [];
}

/** Carries the known wins over to a later packet of the same run that omits them. */
export function withKnownWinSaddleIds(
  current: LiveCareerPacketPayload | null,
  incoming: LiveCareerPacketPayload
): LiveCareerPacketPayload {
  if (readWinSaddleIds(incoming.data)) return incoming;

  const knownIds = extractPacketWinSaddleIds(current);
  if (knownIds.length === 0) return incoming;

  return { ...incoming, win_saddle_ids: knownIds };
}

function parseInstallation(value: unknown): UmapyonInstallation | null {
  if (!isRecord(value)) return null;

  const state = INSTALLATION_STATES.find((known) => known === value.state);
  if (!state) return null;

  const offer = isRecord(value.registration) ? value.registration : null;
  const registration = offer && {
    userId: asString(offer.user_id),
    key: asString(offer.key),
    proof: asString(offer.proof)
  };

  return { state, userId: asString(value.user_id) || null, registration };
}

/** Versions without an installation key get their token from this page. */
export function needsUploadToken(status: DesktopCompanionStatus): boolean {
  return status.installation === null && !status.uploadKey;
}

export function parseDesktopCompanionStatus(payload: unknown): DesktopCompanionStatus | null {
  if (!isRecord(payload)) return null;
  const hasDesktopFields =
    'companion_version' in payload ||
    'upload_key' in payload ||
    'silent_mode' in payload ||
    'plugin_connected' in payload;
  if (!hasDesktopFields) return null;

  const caps = isRecord(payload.capabilities) ? payload.capabilities : {};
  const edition =
    typeof payload.game_edition === 'string' && payload.game_edition.trim()
      ? payload.game_edition.trim()
      : null;

  const optionalString = (v: unknown): string | null =>
    typeof v === 'string' && v.trim() ? v.trim() : null;

  const discordButtons: DiscordRpcButtonPayload[] = Array.isArray(payload.discord_rpc_buttons)
    ? payload.discord_rpc_buttons
        .filter(isRecord)
        .map((btn) => ({
          label: asString(btn.label).trim(),
          url: asString(btn.url).trim()
        }))
        .filter((btn) => btn.label.length > 0 && btn.url.length > 0)
    : [];

  const availableBrowsers: DesktopBrowserOption[] = Array.isArray(payload.available_browsers)
    ? payload.available_browsers
        .filter(isRecord)
        .map((entry) => {
          const rawKind = asString(entry.kind, 'other').trim().toLowerCase();
          const kind: DesktopBrowserOption['kind'] =
            rawKind === 'chromium' || rawKind === 'firefox' ? rawKind : 'other';
          return {
            id: asString(entry.id).trim().toLowerCase(),
            label: asString(entry.label).trim(),
            kind,
            appMode: asBool(entry.app_mode, kind === 'chromium'),
            isDefault: asBool(entry.is_default)
          };
        })
        .filter((entry) => entry.id.length > 0 && entry.label.length > 0)
    : [];

  return {
    companionVersion: asString(payload.companion_version, asString(payload.version, '0.1.0')),
    pluginConnected: asBool(payload.plugin_connected),
    uploadKey: asBool(payload.upload_key),
    installation: parseInstallation(payload.installation),
    silentMode: asBool(payload.silent_mode),
    setupCompleted: asBool(payload.setup_completed),
    openOnGameStart: asBool(payload.open_on_game_start, true),
    windowOpacity: isWindowOpacity(payload.window_opacity) ? payload.window_opacity : null,
    overlayActive: asBool(payload.overlay_active),
    overlayClickThroughLocked: asBool(payload.overlay_click_through_locked),
    windowLayout: parseWindowLayout(payload.window_layout),
    gameDisplayMode: parseGameDisplayMode(payload.game_display_mode),
    companionBrowser: asString(payload.companion_browser, 'auto').trim().toLowerCase() || 'auto',
    defaultBrowserLabel: optionalString(payload.default_browser_label),
    availableBrowsers,
    alwaysOnTop: asBool(payload.always_on_top),
    discordRpc: asBool(payload.discord_rpc, true),
    discordRpcConnected: asBool(payload.discord_rpc_connected),
    discordRpcDetails: optionalString(payload.discord_rpc_details),
    discordRpcState: optionalString(payload.discord_rpc_state),
    discordRpcImage: optionalString(payload.discord_rpc_image),
    discordRpcLargeText: optionalString(payload.discord_rpc_large_text),
    discordRpcSmallImage: optionalString(payload.discord_rpc_small_image),
    discordRpcSmallText: optionalString(payload.discord_rpc_small_text),
    discordRpcStartedAt: asOptionalInt(payload.discord_rpc_started_at),
    discordRpcButtons: discordButtons,
    discordRpcSummary: optionalString(payload.discord_rpc_summary),
    localArchive: asBool(payload.local_archive),
    branch: asString(payload.branch, 'stable'),
    gameDetected: asBool(payload.game_detected),
    gameRunning: asBool(payload.game_running),
    gameEdition: edition,
    hookLabel: asString(payload.hook_label),
    uploadLabel: asString(payload.upload_label),
    uploadHealth: parseUploadHealth(payload.upload_health),
    screenshotLayout:
      asString(payload.screenshot_layout).trim().toLowerCase() === 'compact'
        ? 'compact'
        : 'vertical',
    screenshotAutoSave: asBool(payload.screenshot_auto_save),
    screenshotShowLooped: asBool(payload.screenshot_show_looped),
    screenshotHotkey: parseScreenshotHotkey(payload.screenshot_hotkey),
    capabilities: {
      localAutomation: asBool(caps.local_automation),
      windowDocking: asBool(caps.window_docking, true),
      silentMode: asBool(caps.silent_mode, true),
      discordRpc: asBool(caps.discord_rpc, true),
      alwaysOnTop: asBool(caps.always_on_top, true),
      gameDisplay: asBool(caps.game_display, true),
      careerSlot: asBool(caps.career_slot, true),
      overlayTransparency: asBool(caps.overlay_transparency, false),
      autoUpdate: asBool(caps.auto_update, true)
    }
  };
}

function parseFiveInts(value: unknown): [number, number, number, number, number] {
  if (!Array.isArray(value)) return [0, 0, 0, 0, 0];
  return [asInt(value[0]), asInt(value[1]), asInt(value[2]), asInt(value[3]), asInt(value[4])];
}

function parseFourInts(value: unknown): [number, number, number, number] {
  if (!Array.isArray(value)) return [1, 1, 1, 1];
  return [asInt(value[0], 1), asInt(value[1], 1), asInt(value[2], 1), asInt(value[3], 1)];
}

function parseTwoInts(value: unknown): [number, number] {
  if (!Array.isArray(value)) return [1, 1];
  return [asInt(value[0], 1), asInt(value[1], 1)];
}

export function parseLiveTrainingTurn(envelope: ClientEnvelope): LiveTrainingTurnPayload | null {
  if (envelope.type !== 'training.turn' || !isRecord(envelope.payload)) return null;
  const p = envelope.payload;
  const turn = asInt(p.turn, -1);
  if (turn < 1) return null;

  const facilities: LiveFacilityPayload[] = Array.isArray(p.facilities)
    ? p.facilities.filter(isRecord).map((fac, idx) => ({
        facility: asInt(fac.facility, idx),
        level: asOptionalInt(fac.level),
        fail_rate: asOptionalInt(fac.fail_rate),
        gains: parseFiveInts(fac.gains),
        total_gain: asInt(fac.total_gain),
        partners: Array.isArray(fac.partners)
          ? fac.partners.filter(isRecord).map((partner) => ({
              chara_id: asInt(partner.chara_id),
              bond: asInt(partner.bond),
              bond_pressure: asOptionalNum(partner.bond_pressure)
            }))
          : []
      }))
    : [];

  const evaluations: LiveEvaluationPayload[] = Array.isArray(p.evaluations)
    ? p.evaluations.filter(isRecord).map((entry) => ({
        chara_id: asInt(entry.chara_id),
        bond: asInt(entry.bond),
        training_facility: asOptionalInt(entry.training_facility),
        bond_pressure: asOptionalNum(entry.bond_pressure),
        story_step: asInt(entry.story_step),
        is_appear: asBool(entry.is_appear)
      }))
    : [];

  const deck: LiveDeckSlotPayload[] = Array.isArray(p.deck)
    ? p.deck.filter(isRecord).map((slot, idx) => ({
        slot: asInt(slot.slot, idx + 1),
        support_card_id: asInt(slot.support_card_id)
      }))
    : [];

  const skills: LiveSkillPayload[] = Array.isArray(p.skills)
    ? p.skills.filter(isRecord).map((skill) => ({
        skill_id: asInt(skill.skill_id),
        level: asInt(skill.level, 1)
      }))
    : [];

  const reservedRaces: LiveReservedRacePayload[] = Array.isArray(p.reserved_races)
    ? p.reserved_races.filter(isRecord).map((race) => ({
        year: asInt(race.year),
        program_id: asInt(race.program_id)
      }))
    : [];

  const aptitudes = isRecord(p.aptitudes)
    ? {
        distance: parseFourInts(p.aptitudes.distance),
        style: parseFourInts(p.aptitudes.style),
        ground: parseTwoInts(p.aptitudes.ground)
      }
    : null;

  const scenario =
    isRecord(p.scenario) && isRecord(p.scenario.state)
      ? {
          id: asInt(p.scenario.id, asInt(p.scenario_id)),
          state: p.scenario.state
        }
      : null;

  return {
    capture_id: asString(p.capture_id, envelope.messageId),
    turn,
    month: asInt(p.month),
    card_id: asInt(p.card_id),
    scenario_id: asInt(p.scenario_id, 1),
    energy: asInt(p.energy),
    max_energy: asInt(p.max_energy, 100),
    mood: asInt(p.mood, 3),
    skill_points: asInt(p.skill_points),
    fans: asInt(p.fans),
    evaluation_value: asOptionalInt(p.evaluation_value),
    total_races: asInt(p.total_races),
    win_count: asInt(p.win_count),
    star: asInt(p.star, 3),
    stats: parseFiveInts(p.stats),
    stat_caps: Array.isArray(p.stat_caps) ? p.stat_caps.map((v) => asInt(v, 1200)) : [],
    conditions: Array.isArray(p.conditions)
      ? p.conditions.map((v) => asInt(v)).filter((v) => v > 0)
      : [],
    aptitudes,
    scenario,
    facilities,
    bond_pressures: Array.isArray(p.bond_pressures)
      ? p.bond_pressures.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0))
      : [],
    evaluations,
    deck,
    skills,
    reserved_races: reservedRaces,
    region: envelope.region
  };
}

export function parseLiveCareerPacket(envelope: ClientEnvelope): LiveCareerPacketPayload | null {
  if (envelope.type !== 'career.packet' || !isRecord(envelope.payload)) return null;
  const p = envelope.payload;
  const turn = asInt(p.turn, -1);
  if (turn < 0 || !isRecord(p.data)) return null;

  const careerStatic = isRecord(p.career_static)
    ? {
        schema: typeof p.career_static.schema === 'string' ? p.career_static.schema : undefined,
        chara_info: isRecord(p.career_static.chara_info) ? p.career_static.chara_info : undefined
      }
    : {};

  return {
    capture_id: asString(p.capture_id, envelope.messageId),
    turn,
    card_id: asInt(p.card_id),
    scenario_id: asInt(p.scenario_id, 1),
    fans: asInt(p.fans),
    deck_ids: Array.isArray(p.deck_ids) ? p.deck_ids.map((v) => asInt(v)).filter((v) => v > 0) : [],
    kind: p.kind === 'event' ? 'event' : p.kind === 'static' && turn === 0 ? 'static' : 'home',
    career_static: careerStatic,
    data: p.data,
    region: envelope.region
  };
}

export function parseLiveCareerEvent(envelope: ClientEnvelope): LiveCareerEventPayload | null {
  if (envelope.type !== 'career.event' || !isRecord(envelope.payload)) return null;
  const p = envelope.payload;
  const storyId = asInt(p.story_id);
  const eventId = asInt(p.event_id);
  const choiceNumbers = Array.isArray(p.choice_numbers)
    ? p.choice_numbers.map((v) => asInt(v)).filter((v) => v > 0)
    : [];
  const choiceCount = Math.max(asInt(p.choice_count), choiceNumbers.length);
  if (storyId <= 0 && eventId <= 0 && choiceCount === 0) {
    return {
      capture_id: asString(p.capture_id, envelope.messageId),
      turn: Math.max(0, asInt(p.turn, 0)),
      card_id: asInt(p.card_id),
      scenario_id: asInt(p.scenario_id, 1),
      story_id: 0,
      event_id: 0,
      support_card_id: 0,
      chara_id: 0,
      choice_count: 0,
      choice_numbers: [],
      hovered_choice_number: null,
      cleared: true
    };
  }
  if (storyId <= 0 && eventId <= 0) return null;
  if (choiceCount <= 1) return null;
  const rawHoveredChoice = asOptionalInt(p.hovered_choice_number);
  const hoveredChoiceNumber =
    rawHoveredChoice !== null && rawHoveredChoice > 0 ? rawHoveredChoice : null;
  const choices: LiveCareerEventChoicePayload[] = Array.isArray(p.choices)
    ? p.choices
        .filter(isRecord)
        .map((c) => ({
          choice_number: asInt(c.choice_number),
          label: stripUnityTags(asString(c.label)),
          prediction_mark: asInt(c.prediction_mark)
        }))
        .filter((c) => c.choice_number > 0)
    : [];
  return {
    capture_id: asString(p.capture_id, envelope.messageId),
    turn: Math.max(1, asInt(p.turn, 1)),
    card_id: asInt(p.card_id),
    scenario_id: asInt(p.scenario_id, 1),
    story_id: storyId,
    event_id: eventId,
    support_card_id: asInt(p.support_card_id),
    chara_id: asInt(p.chara_id),
    choice_count: choiceCount,
    choice_numbers:
      choiceNumbers.length > 0
        ? choiceNumbers
        : Array.from({ length: choiceCount }, (_, i) => i + 1),
    ...(choices.length > 0 ? { choices } : {}),
    hovered_choice_number: hoveredChoiceNumber
  };
}

export function parseLiveTrainingSelect(
  envelope: ClientEnvelope
): LiveTrainingSelectPayload | null {
  if (envelope.type !== 'career.training_select' || !isRecord(envelope.payload)) return null;
  const p = envelope.payload;
  const inTraining = asBool(p.in_training);
  const rawFacility = asOptionalInt(p.facility);
  const facility =
    inTraining && rawFacility !== null && rawFacility >= 0 && rawFacility < 5 ? rawFacility : null;
  const rawHoveredCommandId = asOptionalInt(p.hovered_command_id);
  const hoveredCommandId =
    inTraining && rawHoveredCommandId !== null && rawHoveredCommandId > 0
      ? rawHoveredCommandId
      : null;
  const rawHoveredFacility = asOptionalInt(p.hovered_facility);
  const hoveredFacility =
    inTraining && rawHoveredFacility !== null && rawHoveredFacility >= 0 && rawHoveredFacility < 5
      ? rawHoveredFacility
      : null;
  return {
    in_training: inTraining,
    command_id: inTraining ? Math.max(0, asInt(p.command_id)) : 0,
    facility,
    hovered_command_id: hoveredCommandId,
    hovered_facility: hoveredFacility
  };
}

export function parseChoiceRewardOptions(raw: unknown): ChoiceRewardOptionPayload[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isRecord)
    .map((choice, idx) => {
      const branches: ChoiceRewardBranchPayload[] = Array.isArray(choice.branches)
        ? choice.branches.filter(isRecord).map((branch, bIdx) => ({
            branch_index: asInt(branch.branch_index, bIdx),
            gains: Array.isArray(branch.gains)
              ? branch.gains.filter(isRecord).map((gain) => ({
                  display_id: asInt(gain.display_id),
                  effect_value_0: asInt(gain.effect_value_0),
                  effect_value_1: asInt(gain.effect_value_1),
                  effect_value_2: asInt(gain.effect_value_2)
                }))
              : []
          }))
        : [];
      return {
        choice_number: asInt(choice.choice_number, idx + 1),
        branches
      };
    })
    .filter((c) => c.branches.length > 0);
}

export function parseLiveEventEffects(envelope: ClientEnvelope): LiveEventEffectsPayload | null {
  if (envelope.type !== 'career.event_effects' || !isRecord(envelope.payload)) return null;
  const p = envelope.payload;
  const choices = parseChoiceRewardOptions(p.choices);
  if (choices.length === 0) return null;
  return {
    story_id: asInt(p.story_id),
    cached: asBool(p.cached),
    choices
  };
}

function parseIntList(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const out: number[] = [];
  for (const item of raw) {
    if (typeof item === 'number' && Number.isFinite(item)) {
      const id = Math.trunc(item);
      if (id > 0) out.push(id);
    } else if (isRecord(item)) {
      const id = asInt(item.factor_id, asInt(item.id));
      if (id > 0) out.push(id);
    }
  }
  return out;
}

function parseAptitudesField(raw: unknown): LiveAptitudesPayload | null {
  if (!isRecord(raw)) return null;
  if (Array.isArray(raw.distance) || Array.isArray(raw.style) || Array.isArray(raw.ground)) {
    return {
      distance: parseFourInts(raw.distance),
      style: parseFourInts(raw.style),
      ground: parseTwoInts(raw.ground)
    };
  }
  const turf = asOptionalInt(raw.proper_ground_turf);
  const dirt = asOptionalInt(raw.proper_ground_dirt);
  const short = asOptionalInt(raw.proper_distance_short);
  const mile = asOptionalInt(raw.proper_distance_mile);
  const middle = asOptionalInt(raw.proper_distance_middle);
  const long = asOptionalInt(raw.proper_distance_long);
  if (
    turf === null &&
    dirt === null &&
    short === null &&
    mile === null &&
    middle === null &&
    long === null
  ) {
    return null;
  }
  return {
    ground: [turf ?? 1, dirt ?? 1],
    distance: [short ?? 1, mile ?? 1, middle ?? 1, long ?? 1],
    style: [
      asInt(raw.proper_running_style_nige, 1),
      asInt(raw.proper_running_style_senko, 1),
      asInt(raw.proper_running_style_sashi, 1),
      asInt(raw.proper_running_style_oikomi, 1)
    ]
  };
}

function parseSparkLineage(raw: unknown): SparkAncestor[] | undefined {
  if (!Array.isArray(raw)) return;

  const members: SparkAncestor[] = [];
  const positions = new Set<number>();

  for (const item of raw) {
    if (!isRecord(item)) continue;

    const positionId = asInt(item.position_id ?? item.positionId);
    if (positionId && ![10, 11, 12, 20, 21, 22].includes(positionId)) continue;
    if (positionId && positions.has(positionId)) continue;

    const ids = parseIntList(item.factor_id_array);
    const factors = ids.length ? ids : parseFactorEntries(item.factor_info_array ?? item.factors);
    if (!factors.length) continue;

    positions.add(positionId);
    members.push({ positionId, cardId: asInt(item.card_id ?? item.cardId), factors });
    if (members.length === 6) break;
  }

  return members.length ? members : undefined;
}

function parseFactorEntries(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];

  const ids: number[] = [];
  for (const entry of raw) {
    const id = isRecord(entry) ? asInt(entry.factor_id ?? entry.id) : asInt(entry);
    if (id <= 0) continue;

    const level = isRecord(entry) ? asInt(entry.level) : 0;
    // Some captures split the base factor ID and its final star digit.
    ids.push(id % 10 === 0 && level >= 1 && level <= 3 ? id * 10 + level : id);
  }

  return ids;
}

export function careerPacketRunId(packet: LiveCareerPacketPayload | null): number | null {
  return parseRunId(packet?.career_static.chara_info?.single_mode_chara_id);
}

function parseRunId(raw: unknown): number | null {
  const runId = asInt(raw);
  return runId > 0 ? runId : null;
}

export function careerPacketLineage(packet: LiveCareerPacketPayload | null | undefined) {
  if (!packet) return;

  const common = packet.data?.single_mode_load_common;
  const sources = [
    packet.career_static?.chara_info,
    packet.data?.chara_info,
    isRecord(common) ? common.chara_info : null
  ];

  for (const source of sources) {
    if (!isRecord(source)) continue;

    const members = parseSparkLineage(source.succession_chara_array);
    if (members) return members;
  }

  return undefined;
}

function parseCharaStats(chara: Record<string, unknown>): LiveCareerFactorsPayload['stats'] {
  return [
    asInt(chara.speed),
    asInt(chara.stamina),
    asInt(chara.power),
    asInt(chara.guts),
    asInt(chara.wiz, asInt(chara.wisdom))
  ];
}

function parseSkillIds(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];

  return raw
    .map((skill) => (isRecord(skill) ? asInt(skill.skill_id, asInt(skill.id)) : asInt(skill)))
    .filter((id) => id > 0);
}

/** Reads the trainee's latest stats, aptitudes and skills. Missing values are null or empty. */
export function careerPacketTrainee(packet: LiveCareerPacketPayload) {
  const common = packet.data.single_mode_load_common;
  const sources = [
    packet.event_chara_info,
    packet.data.chara_info,
    isRecord(common) ? common.chara_info : null
  ].filter(isRecord);

  const statSource = sources.find((chara) => parseCharaStats(chara).some((stat) => stat > 0));
  const skillSource = sources.find((chara) => parseSkillIds(chara.skill_array).length > 0);
  const aptitudeSource = sources.find((chara) => parseAptitudesField(chara) !== null);

  return {
    stats: statSource ? parseCharaStats(statSource) : null,
    aptitudes: parseAptitudesField(aptitudeSource),
    skillIds: parseSkillIds(skillSource?.skill_array)
  };
}

// The game sets this chara_info.state when training is over and only skill buying is left.
const TRAINING_OVER_STATE = 3;

/** Reads what the trainee can still buy after training is over, or null while training goes on. */
export function careerPacketFinalSkills(packet: LiveCareerPacketPayload) {
  const common = packet.data.single_mode_load_common;
  const chara = [packet.data.chara_info, isRecord(common) ? common.chara_info : null].find(
    isRecord
  );
  if (!chara || asInt(chara.state) !== TRAINING_OVER_STATE) return null;

  return {
    skill_points: asOptionalInt(chara.skill_point),
    stats: parseCharaStats(chara),
    aptitudes: parseAptitudesField(chara),
    skills: parseLiveSkills(chara.skill_array),
    skill_tips: parseLiveSkillTips(chara.skill_tips_array)
  };
}

export function parseLiveCareerFactors(envelope: ClientEnvelope): LiveCareerFactorsPayload | null {
  if (envelope.type !== 'career.factors' || !isRecord(envelope.payload)) return null;
  const p = envelope.payload;
  const factors = parseFactorEntries(p.factors);
  const candidateFactors = parseFactorEntries(p.candidate_factors);
  if (factors.length === 0 && candidateFactors.length === 0) return null;
  const stage = p.stage === 'reroll' ? 'reroll' : p.stage === 'resume' ? 'resume' : 'finish';
  return {
    capture_id: asString(p.capture_id, envelope.messageId),
    trained_chara_id: asInt(p.trained_chara_id),
    card_id: asInt(p.card_id),
    scenario_id: asInt(p.scenario_id, 1),
    rank_score: asInt(p.rank_score),
    rarity: Math.max(1, asInt(p.rarity, 3)),
    stats: parseFiveInts(p.stats),
    aptitudes: parseAptitudesField(p.aptitudes),
    factors,
    candidate_factors: candidateFactors,
    lineage: parseSparkLineage(p.succession_chara_array),
    reroll_count: Math.max(0, asInt(p.reroll_count)),
    max_reroll_count: asOptionalInt(p.max_reroll_count),
    skill_ids: Array.isArray(p.skill_ids)
      ? p.skill_ids.map((v) => asInt(v)).filter((v) => v > 0)
      : [],
    win_saddle_ids: Array.isArray(p.win_saddle_ids)
      ? p.win_saddle_ids.map((v) => asInt(v)).filter((v) => v > 0)
      : [],
    stage
  };
}

/** The sparks screen sends trained_chara_id 0, so the card and the roll have to tell runs apart. */
export function isSameSparkRun(
  previous: LiveCareerFactorsPayload,
  incoming: LiveCareerFactorsPayload
): boolean {
  const hasTrainedIds = previous.trained_chara_id > 0 && incoming.trained_chara_id > 0;
  if (hasTrainedIds && previous.trained_chara_id === incoming.trained_chara_id) return true;

  const hasCardIds = previous.card_id > 0 && incoming.card_id > 0;
  if (hasCardIds && previous.card_id !== incoming.card_id) return false;

  if (incoming.trained_chara_id > 0) return hasCardIds && incoming.stage === 'reroll';
  if (incoming.stage !== 'finish') return true;

  // Only a repeated frame shows the same first roll again. A different one is the next run.
  return (
    previous.factors.length === incoming.factors.length &&
    previous.factors.every((factorId, index) => factorId === incoming.factors[index])
  );
}

function veteransDeltaEntries(payload: unknown): Record<string, unknown>[] {
  if (Array.isArray(payload)) return payload.filter(isRecord);
  if (!isRecord(payload)) return [];
  if (Array.isArray(payload.upserts)) return payload.upserts.filter(isRecord);
  if (Array.isArray(payload.added)) return payload.added.filter(isRecord);
  if (Array.isArray(payload.trained_chara_array))
    return payload.trained_chara_array.filter(isRecord);
  if (Array.isArray(payload.veterans)) return payload.veterans.filter(isRecord);
  if ('card_id' in payload || 'factor_info_array' in payload) return [payload];

  return [];
}

// A veterans.delta that adds a veteran of the live career's card means that career has ended.
export function veteransDeltaCardIds(envelope: ClientEnvelope): number[] {
  if (envelope.type !== 'veterans.delta') return [];

  return veteransDeltaEntries(envelope.payload)
    .map((veteran) => asInt(veteran.card_id, asInt(veteran.cardId)))
    .filter((cardId) => cardId > 0);
}

export function parseLiveRaceResult(envelope: ClientEnvelope): LiveRaceResultPayload | null {
  if (envelope.type !== 'career.race_result' || !isRecord(envelope.payload)) return null;
  const p = envelope.payload;
  const statGains = parseFiveInts(p.stat_gains);
  const sp = asInt(p.skill_points);
  const fans = asInt(p.fans);
  const energyDelta = asInt(p.energy_delta);
  if (statGains.every((v) => v === 0) && sp === 0 && fans === 0 && energyDelta === 0) return null;
  return {
    capture_id: asString(p.capture_id, envelope.messageId),
    turn: Math.max(0, asInt(p.turn)),
    program_id: Math.max(0, asInt(p.program_id)),
    result_rank: Math.max(0, asInt(p.result_rank)),
    stat_gains: statGains,
    skill_points: sp,
    energy_delta: energyDelta,
    fans
  };
}

export function isClearedCareerRacePreview(envelope: ClientEnvelope): boolean {
  if (envelope.type !== 'career.race_preview' || !isRecord(envelope.payload)) return false;
  const p = envelope.payload;
  return (
    p.stage === 'cleared' ||
    (asInt(p.program_id) <= 0 && (!Array.isArray(p.runners) || p.runners.length === 0))
  );
}

export function parseLiveCareerRacePreview(
  envelope: ClientEnvelope
): LiveCareerRacePreviewPayload | null {
  if (envelope.type !== 'career.race_preview' || !isRecord(envelope.payload)) return null;
  const p = envelope.payload;
  if (p.stage === 'cleared') return null;
  const programId = Math.max(0, asInt(p.program_id));
  if (
    programId <= 0 ||
    !Array.isArray(p.runners) ||
    p.runners.length < 2 ||
    p.runners.length > 18
  ) {
    return null;
  }

  const runners: LiveCareerRaceRunnerPayload[] = [];
  for (let i = 0; i < p.runners.length; i += 1) {
    const raw = p.runners[i];
    if (!isRecord(raw)) return null;
    const stats = parseFiveInts(raw.stats);
    if (stats.every((v) => v <= 0)) return null;
    const aptitudes = parseAptitudesField(raw.aptitudes) ?? {
      distance: [1, 1, 1, 1],
      style: [1, 1, 1, 1],
      ground: [1, 1]
    };
    const skills: LiveSkillPayload[] = Array.isArray(raw.skills)
      ? raw.skills
          .filter(isRecord)
          .map((skill) => ({
            skill_id: asInt(skill.skill_id),
            level: Math.max(1, Math.min(6, asInt(skill.level, 1)))
          }))
          .filter((skill) => skill.skill_id > 0)
      : [];
    const fanCount = asOptionalInt(raw.fan_count);
    runners.push({
      is_player: Boolean(raw.is_player),
      frame_order: Math.max(1, asInt(raw.frame_order, i + 1)),
      card_id: Math.max(0, asInt(raw.card_id)),
      chara_id: Math.max(0, asInt(raw.chara_id)),
      mob_id: Math.max(0, asInt(raw.mob_id)),
      npc_type: Math.max(0, asInt(raw.npc_type)),
      name: asString(raw.name, `Gate ${i + 1}`),
      stats: [
        Math.max(1, stats[0]),
        Math.max(1, stats[1]),
        Math.max(1, stats[2]),
        Math.max(1, stats[3]),
        Math.max(1, stats[4])
      ],
      running_style: Math.max(1, Math.min(5, asInt(raw.running_style, 2))),
      motivation: Math.max(1, Math.min(5, asInt(raw.motivation, 3))),
      aptitudes,
      skills,
      popularity: Math.max(0, asInt(raw.popularity)),
      team_id: Math.max(0, asInt(raw.team_id)),
      team_member_id: Math.max(0, asInt(raw.team_member_id)),
      team_rank: Math.max(0, asInt(raw.team_rank)),
      single_mode_win_count: Math.max(0, asInt(raw.single_mode_win_count)),
      ...(fanCount !== null ? { fan_count: Math.max(0, fanCount) } : {})
    });
  }

  let playerIndex = asInt(p.player_index, -1);
  if (playerIndex < 0 || playerIndex >= runners.length || !runners[playerIndex]?.is_player) {
    playerIndex = runners.findIndex((runner) => runner.is_player);
  }
  if (playerIndex < 0) return null;

  const stage: LiveCareerRacePreviewStage =
    p.stage === 'started'
      ? 'started'
      : p.stage === 'analyze'
        ? 'analyze'
        : p.stage === 'projected'
          ? 'projected'
          : 'entry';

  return {
    capture_id: asString(p.capture_id, envelope.messageId),
    stage,
    turn: Math.max(0, asInt(p.turn)),
    program_id: programId,
    race_instance_id: Math.max(0, asInt(p.race_instance_id)),
    course_id: Math.max(0, asInt(p.course_id)),
    race_name: asString(p.race_name, `Race #${programId}`),
    grade: Math.max(0, asInt(p.grade)),
    distance: Math.max(0, asInt(p.distance)),
    ground: Math.max(0, asInt(p.ground)),
    season: Math.max(1, Math.min(5, asInt(p.season, 1))),
    weather: Math.max(1, Math.min(4, asInt(p.weather, 1))),
    ground_condition: Math.max(1, Math.min(4, asInt(p.ground_condition, 1))),
    start_time: Math.max(1, Math.min(4, asInt(p.start_time, 2))),
    continue_num: Math.max(0, asInt(p.continue_num)),
    is_force_running_style: Boolean(p.is_force_running_style),
    player_index: playerIndex,
    runners
  };
}

function parseLiveSkills(raw: unknown): LiveSkillPayload[] {
  if (!Array.isArray(raw)) return [];

  return raw
    .filter(isRecord)
    .map((skill) => ({
      skill_id: asInt(skill.skill_id),
      level: Math.max(1, asInt(skill.level, 1))
    }))
    .filter((skill) => skill.skill_id > 0);
}

function parseLiveSkillTips(raw: unknown): LiveSkillTipPayload[] {
  if (!Array.isArray(raw)) return [];
  const tips: LiveSkillTipPayload[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const groupId = asInt(item.group_id);
    if (groupId <= 0) continue;
    tips.push({
      group_id: groupId,
      rarity: asInt(item.rarity),
      level: Math.max(1, asInt(item.level, 1))
    });
  }
  return tips;
}

function parseOptionalFiveStats(raw: unknown): [number, number, number, number, number] | null {
  if (!Array.isArray(raw) || raw.length < 5) return null;
  const parsed = parseFiveInts(raw);
  return parsed.some((v) => v > 0) ? parsed : null;
}

export function parseLiveCareerInspiration(
  envelope: ClientEnvelope
): LiveCareerInspirationPayload | null {
  if (envelope.type !== 'career.inspiration' || !isRecord(envelope.payload)) return null;
  const p = envelope.payload;
  const turn = asInt(p.turn, -1);
  if (turn < 1) return null;

  const factors: LiveInspirationFactorPayload[] = Array.isArray(p.factors)
    ? p.factors
        .filter(isRecord)
        .map((item) => ({
          factor_id: asInt(item.factor_id, asInt(item.id)),
          position_id: asOptionalInt(item.position_id),
          chara_id: asOptionalInt(item.chara_id),
          level: asOptionalInt(item.level)
        }))
        .filter((item) => item.factor_id > 0)
    : [];
  if (factors.length === 0) return null;

  return {
    capture_id: asString(p.capture_id, envelope.messageId),
    turn,
    card_id: asInt(p.card_id),
    scenario_id: asInt(p.scenario_id, 1),
    factors,
    stats: parseOptionalFiveStats(p.stats),
    aptitudes: parseAptitudesField(p.aptitudes),
    skill_tips: parseLiveSkillTips(p.skill_tips)
  };
}

const VALID_CAREER_PHASES = new Set<LiveCareerPhaseName>([
  'training',
  'pre_complete',
  'skills_shop',
  'inspiration',
  'complete'
]);

export function parseLiveCareerPhase(envelope: ClientEnvelope): LiveCareerPhasePayload | null {
  if (envelope.type !== 'career.phase' || !isRecord(envelope.payload)) return null;
  const p = envelope.payload;
  const rawPhase = typeof p.phase === 'string' ? p.phase : '';
  if (!VALID_CAREER_PHASES.has(rawPhase as LiveCareerPhaseName)) return null;

  return {
    capture_id: asString(p.capture_id, envelope.messageId),
    phase: rawPhase as LiveCareerPhaseName,
    view_id: asInt(p.view_id),
    turn: Math.max(0, asInt(p.turn)),
    card_id: asInt(p.card_id),
    scenario_id: asInt(p.scenario_id, 1),
    single_mode_chara_id: parseRunId(p.single_mode_chara_id),
    talent_level: readTraineeLevel(p.talent_level) ?? null,
    skill_points: asOptionalInt(p.skill_points),
    stats: parseOptionalFiveStats(p.stats),
    aptitudes: parseAptitudesField(p.aptitudes),
    skills: parseLiveSkills(p.skills),
    skill_tips: parseLiveSkillTips(p.skill_tips)
  };
}

export interface LiveTeamTrialMatchPayload {
  fileName: string;
  sizeBytes: number;
  modifiedAtMs: number;
  rounds: number;
  totalScore: number;
  opponent?: string;
}

export function parseLiveTeamTrialMatch(
  envelope: ClientEnvelope
): LiveTeamTrialMatchPayload | null {
  if (envelope.type !== 'team_trials.match' || !isRecord(envelope.payload)) return null;
  const p = envelope.payload;
  const fileName = asString(p.fileName);
  if (!fileName) return null;
  const opponent = asString(p.opponent);
  return {
    fileName,
    sizeBytes: Math.max(0, asInt(p.sizeBytes)),
    modifiedAtMs: Math.max(0, asInt(p.modifiedAtMs)),
    rounds: Math.max(0, asInt(p.rounds)),
    totalScore: Math.max(0, asInt(p.totalScore)),
    ...(opponent ? { opponent } : {})
  };
}

export function parseLiveCharacters(envelope: ClientEnvelope): LiveCharacterEntry[] | null {
  if (envelope.type !== 'characters.snapshot' || !Array.isArray(envelope.payload)) return null;

  const byId = new Map<number, LiveCharacterEntry>();
  for (const entry of envelope.payload) {
    if (!isRecord(entry)) continue;

    const cardId = entry.card_id;
    if (typeof cardId !== 'number' || !Number.isSafeInteger(cardId) || cardId <= 0) continue;

    const talentLevel = readTraineeLevel(entry.talent_level);
    if (talentLevel === undefined) continue;

    byId.set(cardId, {
      card_id: cardId,
      talent_level: talentLevel,
      ...readTraineeUpgrades(entry)
    });
  }

  const characters = Array.from(byId.values());
  return characters.length > 0 ? characters : null;
}

export interface LiveFollowedFriendGrandparentPayload {
  positionId: number;
  cardId: number;
  factors: number[];
  winSaddleIds: number[];
}

export interface LiveFollowedFriendRentalPayload {
  trainerViewerId: string;
  trainerName: string;
  isFollowed: boolean;
  supportCardId: number | null;
  supportCardLb: number | null;
  followerCount: number | null;
  lastLoginTime: string | null;
  capturedAtMs: number | null;
  trainedCharaId: number | null;
  cardId: number;
  rankScore: number | null;
  rarity: number | null;
  scenarioId: number | null;
  factors: number[];
  winSaddleIds: number[];
  grandparents: LiveFollowedFriendGrandparentPayload[];
}

export type LivePreCareerScreen = 'scenario' | 'chara' | 'legacy' | 'support' | 'unknown';

export interface LivePreCareerStatePayload {
  viewId: number;
  screen: LivePreCareerScreen;
  selectedCardId: number | null;
  selectedP1TrainedCharaId: number | null;
  selectedP2TrainedCharaId: number | null;
  selectedP2ViewerId: string | null;
  selectedSupportCardIds: number[];
  visibleItemCount: number;
}

export type LiveIdleTrainingState = 'idle' | 'running' | 'finished' | 'collected' | 'unknown';

export interface LiveIdleTrainingPayload {
  state: LiveIdleTrainingState;
  /** Unix seconds. */
  endTime: number;
  /** Null when the game only names the character, not the outfit. */
  cardId: number | null;
  charaId: number | null;
  traineeName: string;
}

export interface PreCareerHighlightTargetCommand {
  trainedCharaId: number | null;
  viewerId: string | null;
  cardId: number | null;
  label: string;
  isFriend: boolean;
}

export interface PreCareerHighlightCommandPayload {
  active: boolean;
  slot1: PreCareerHighlightTargetCommand | null;
  slot2: PreCareerHighlightTargetCommand | null;
}

function parseFollowedFriendGrandparents(raw: unknown): LiveFollowedFriendGrandparentPayload[] {
  if (!Array.isArray(raw)) return [];
  const out: LiveFollowedFriendGrandparentPayload[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const positionId = asInt(item.positionId ?? item.position_id);
    const cardId = asInt(item.cardId ?? item.card_id);
    if ((positionId !== 10 && positionId !== 20) || cardId <= 0) continue;
    out.push({
      positionId,
      cardId,
      factors: parseIntList(item.factors ?? item.factor_id_array ?? item.factor_info_array),
      winSaddleIds: parseIntList(item.winSaddleIds ?? item.win_saddle_id_array)
    });
  }
  return out;
}

export function parseFollowedFriendRentalList(raw: unknown): LiveFollowedFriendRentalPayload[] {
  if (!Array.isArray(raw)) return [];
  const out: LiveFollowedFriendRentalPayload[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const rawViewer = item.trainerViewerId ?? item.trainer_viewer_id ?? item.viewer_id;
    const trainerViewerId =
      typeof rawViewer === 'string'
        ? rawViewer.trim()
        : typeof rawViewer === 'number' && Number.isFinite(rawViewer)
          ? String(Math.trunc(rawViewer))
          : '';
    const cardId = asInt(item.cardId ?? item.card_id);
    if (!trainerViewerId || cardId <= 0) continue;
    const factors = parseIntList(item.factors ?? item.factor_id_array ?? item.factor_info_array);
    const trainedCharaId = asOptionalInt(item.trainedCharaId ?? item.trained_chara_id);
    const supportCardId = asOptionalInt(item.supportCardId ?? item.support_card_id);
    const supportCardLb = asOptionalInt(item.supportCardLb ?? item.support_card_lb);
    const followerCount = asOptionalInt(item.followerCount ?? item.follower_count);
    const rankScore = asOptionalInt(item.rankScore ?? item.rank_score);
    const rarity = asOptionalInt(item.rarity);
    const scenarioId = asOptionalInt(item.scenarioId ?? item.scenario_id);
    const capturedAtMs = asOptionalInt(item.capturedAtMs ?? item.captured_at_ms);
    const lastLoginRaw = item.lastLoginTime ?? item.last_login_time;
    const lastLoginTime =
      typeof lastLoginRaw === 'string' && lastLoginRaw.trim() ? lastLoginRaw.trim() : null;
    out.push({
      trainerViewerId,
      trainerName: trainerDisplayName(
        asString(item.trainerName ?? item.trainer_name, ''),
        trainerViewerId
      ),
      isFollowed: item.isFollowed !== false && item.is_followed !== false,
      supportCardId: supportCardId && supportCardId > 0 ? supportCardId : null,
      supportCardLb: supportCardLb !== null && supportCardLb >= 0 ? supportCardLb : null,
      followerCount: followerCount !== null && followerCount >= 0 ? followerCount : null,
      lastLoginTime,
      capturedAtMs: capturedAtMs && capturedAtMs > 0 ? capturedAtMs : null,
      trainedCharaId: trainedCharaId && trainedCharaId > 0 ? trainedCharaId : null,
      cardId,
      rankScore: rankScore && rankScore > 0 ? rankScore : null,
      rarity: rarity && rarity > 0 ? rarity : null,
      scenarioId: scenarioId && scenarioId > 0 ? scenarioId : null,
      factors,
      winSaddleIds: parseIntList(item.winSaddleIds ?? item.win_saddle_id_array),
      grandparents: parseFollowedFriendGrandparents(
        item.grandparents ?? item.succession_chara_array
      )
    });
  }
  return out;
}

export function parseLiveFollowedFriendRentals(
  envelope: ClientEnvelope
): LiveFollowedFriendRentalPayload[] | null {
  if (envelope.type !== 'friends.rentals_snapshot') return null;
  if (Array.isArray(envelope.payload)) {
    return parseFollowedFriendRentalList(envelope.payload);
  }
  if (isRecord(envelope.payload) && Array.isArray(envelope.payload.rentals)) {
    return parseFollowedFriendRentalList(envelope.payload.rentals);
  }
  return null;
}

export function parseLivePreCareerState(
  envelope: ClientEnvelope
): LivePreCareerStatePayload | null {
  if (envelope.type !== 'career.pre_career' || !isRecord(envelope.payload)) return null;
  const p = envelope.payload;
  const rawScreen = asString(p.screen, 'unknown');
  const screen: LivePreCareerScreen =
    rawScreen === 'scenario' ||
    rawScreen === 'chara' ||
    rawScreen === 'legacy' ||
    rawScreen === 'support'
      ? rawScreen
      : 'unknown';
  const selectedCardId = asOptionalInt(p.selectedCardId ?? p.selected_card_id);
  const selectedP1 = asOptionalInt(p.selectedP1TrainedCharaId ?? p.selected_p1_trained_chara_id);
  const selectedP2 = asOptionalInt(p.selectedP2TrainedCharaId ?? p.selected_p2_trained_chara_id);
  const rawP2Viewer = p.selectedP2ViewerId ?? p.selected_p2_viewer_id;
  const selectedP2ViewerId =
    typeof rawP2Viewer === 'string' && rawP2Viewer.trim() && rawP2Viewer.trim() !== '0'
      ? rawP2Viewer.trim()
      : typeof rawP2Viewer === 'number' && Number.isFinite(rawP2Viewer) && rawP2Viewer > 0
        ? String(Math.trunc(rawP2Viewer))
        : null;
  return {
    viewId: asInt(p.viewId ?? p.view_id),
    screen,
    selectedCardId: selectedCardId && selectedCardId > 0 ? selectedCardId : null,
    selectedP1TrainedCharaId: selectedP1 && selectedP1 > 0 ? selectedP1 : null,
    selectedP2TrainedCharaId: selectedP2 && selectedP2 > 0 ? selectedP2 : null,
    selectedP2ViewerId,
    selectedSupportCardIds: parseIntList(p.selectedSupportCardIds ?? p.selected_support_card_ids),
    visibleItemCount: Math.max(0, asInt(p.visibleItemCount ?? p.visible_item_count))
  };
}

function parseIdleTrainingState(raw: unknown): LiveIdleTrainingState {
  switch (raw) {
    case 'idle':
    case 'running':
    case 'finished':
    case 'collected':
      return raw;
    default:
      return 'unknown';
  }
}

export function parseLiveIdleTraining(envelope: ClientEnvelope): LiveIdleTrainingPayload | null {
  if (envelope.type !== 'career.idle_training' || !isRecord(envelope.payload)) return null;

  const p = envelope.payload;
  const cardId = asOptionalInt(p.card_id);
  const charaId = asOptionalInt(p.chara_id);

  return {
    state: parseIdleTrainingState(p.state),
    endTime: asInt(p.end_time),
    cardId: cardId && cardId > 0 ? cardId : null,
    charaId: charaId && charaId > 0 ? charaId : null,
    traineeName: asString(p.trainee_name).trim()
  };
}

function parseScreenshotHotkey(raw: unknown): ScreenshotHotkey {
  const normalized = asString(raw, 'F9').trim();
  if (normalized === 'F10' || normalized === 'Ctrl+Shift+C' || normalized === 'off') {
    return normalized;
  }
  return 'F9';
}

export function parseScreenshotRenderRequest(
  envelope: ClientEnvelope
): ScreenshotRenderRequestPayload | null {
  if (envelope.type !== 'screenshot.request' || !isRecord(envelope.payload)) return null;
  const p = envelope.payload;
  const requestId = asString(p.requestId ?? p.request_id).trim();
  const veteran = p.veteran;
  if (!requestId || !isRecord(veteran)) return null;
  const rawLayout = asString(p.layout, 'vertical').trim().toLowerCase();
  return {
    requestId,
    veteran,
    layout: rawLayout === 'compact' ? 'compact' : 'vertical',
    showLooped: asBool(p.showLooped ?? p.show_looped),
    trainerName: asString(p.trainerName ?? p.trainer_name).trim()
  };
}

export type LiveRaceKind = 'career' | 'cm' | 'room_match' | 'tt' | 'other';

export interface LiveRaceDataPayload {
  capture_id: string;
  race_kind: LiveRaceKind;
  active: boolean;
  captured_at_ms: number;
  replay_id: string | null;
  race_id: number | null;
  cm_id: number | null;
  course_id: number | null;
  summary: Record<string, unknown>;
  payload: Record<string, unknown>;
}

export interface LiveRaceLifecyclePayload {
  state: 'active' | 'ended';
  cleared: boolean;
  capture_id: string | null;
  race_kind: LiveRaceKind | null;
  captured_at_ms: number | null;
}

function parseLiveRaceKind(raw: unknown): LiveRaceKind | null {
  if (typeof raw !== 'string') return null;

  const normalized = raw.trim().toLowerCase();
  if (!normalized) return null;

  switch (normalized) {
    case 'career':
      return 'career';
    case 'cm':
    case 'champions_meeting':
    case 'champions-meeting':
      return 'cm';
    case 'room_match':
    case 'room-match':
    case 'room':
      return 'room_match';
    case 'tt':
    case 'team_trials':
    case 'team-trials':
    case 'team_stadium':
      return 'tt';
    case 'other':
      return 'other';
    default:
      return 'other';
  }
}

function asOptionalPositiveInt(value: unknown): number | null {
  const parsed = asOptionalInt(value);
  return parsed !== null && parsed > 0 ? parsed : null;
}

function asOptionalNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function parseLiveRaceData(envelope: ClientEnvelope): LiveRaceDataPayload | null {
  if (envelope.type !== 'race.data' || !isRecord(envelope.payload)) return null;

  const p = envelope.payload;
  const hasRaceFields =
    'race_kind' in p ||
    'raceKind' in p ||
    'capture_id' in p ||
    'captureId' in p ||
    'active' in p ||
    'payload' in p ||
    'summary' in p ||
    'race_id' in p ||
    'raceId' in p ||
    'course_id' in p ||
    'courseId' in p;
  if (!hasRaceFields) return null;

  const captureId = asOptionalNonEmptyString(p.capture_id ?? p.captureId) ?? envelope.messageId;
  const parsedTimestamp = Date.parse(envelope.timestamp);
  const rawCapturedAt = asOptionalInt(p.captured_at_ms ?? p.capturedAtMs);
  const capturedAtMs =
    rawCapturedAt !== null && rawCapturedAt > 0
      ? rawCapturedAt
      : Number.isFinite(parsedTimestamp)
        ? parsedTimestamp
        : 0;

  return {
    capture_id: captureId,
    race_kind: parseLiveRaceKind(p.race_kind ?? p.raceKind) ?? 'other',
    active: asBool(p.active, true),
    captured_at_ms: capturedAtMs,
    replay_id: asOptionalNonEmptyString(p.replay_id ?? p.replayId),
    race_id: asOptionalPositiveInt(p.race_id ?? p.raceId),
    cm_id: asOptionalPositiveInt(p.cm_id ?? p.cmId),
    course_id: asOptionalPositiveInt(p.course_id ?? p.courseId),
    summary: isRecord(p.summary) ? p.summary : {},
    payload: isRecord(p.payload) ? p.payload : {}
  };
}

export function parseLiveRaceLifecycle(envelope: ClientEnvelope): LiveRaceLifecyclePayload | null {
  if (envelope.type !== 'race.lifecycle' || !isRecord(envelope.payload)) return null;

  const p = envelope.payload;
  const cleared = asBool(p.cleared, false);
  const rawState = asString(p.state).trim().toLowerCase();

  let state: 'active' | 'ended';
  if (rawState === 'active' && !cleared) {
    state = 'active';
  } else if (rawState === 'ended' || rawState === 'cleared' || cleared) {
    state = 'ended';
  } else {
    return null;
  }

  return {
    state,
    cleared,
    capture_id: asOptionalNonEmptyString(p.capture_id ?? p.captureId),
    race_kind: parseLiveRaceKind(p.race_kind ?? p.raceKind),
    captured_at_ms: asOptionalPositiveInt(p.captured_at_ms ?? p.capturedAtMs)
  };
}
