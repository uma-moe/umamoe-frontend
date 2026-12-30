export interface PagedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface ClubSummary {
  circleId: number;
  name: string;
  comment: string;
  leaderName: string;
  members: number;
  joinStyle: 1 | 2 | 3;
  policy: number;
  rank: number;
  yesterdayRank?: number;
  monthlyFans: number;
  yesterdayFans?: number;
  liveFans?: number;
  clubRank?: number;
}

export interface ClubQuery {
  page: number;
  pageSize: number;
  query?: string;
  name?: string;
  sortBy: string;
  sortOrder: 'asc' | 'desc';
}

export type RankingTab = 'monthly' | 'alltime' | 'gains' | 'umas';

export interface TrainerRanking {
  /** Unique on its page. A trainer can have several rows on the uma rating board. */
  key: string;
  /** Missing when the trainer stays anonymous. */
  viewerId?: number;
  /** Opens the uma of an anonymous trainer. */
  anonymousId?: string;
  name: string;
  circleId?: number;
  circleName?: string;
  /** Outfit of the rated uma, only on the uma rating boards. */
  cardId?: number;
  rank: number;
  stats: Array<{
    label: string;
    mobileLabel?: string;
    value: string;
    mobileValue?: string;
    mobileHidden?: boolean;
    emphasized?: boolean;
    positive?: boolean;
    rankScore?: number;
  }>;
  /** False when her details could not be read. */
  hasUmaDetails?: boolean;
  /** Skill points her learned skills cost without discounts. */
  effectiveSp?: number;
  /** Her learned skills as skill id * 10 + level. */
  skills?: number[];
}

export interface RankingQuery {
  tab: RankingTab;
  page: number;
  pageSize: number;
  query?: string;
  month?: number;
  year?: number;
  sortBy?: string;
  /** Uma rating board of one outfit. Without it, every uma. */
  cardId?: number;
}

/** Keep the detail record in its public wire shape so JSON exports are lossless. */
export interface ClubRecord {
  circle_id: number;
  name: string;
  comment?: string;
  leader_viewer_id?: number;
  leader_name?: string;
  member_count?: number;
  join_style?: number;
  policy?: number;
  monthly_rank?: number;
  monthly_point?: number;
  yesterday_rank?: number;
  yesterday_points?: number;
  live_points?: number;
  club_rank?: number;
  created_at?: string;
  last_updated?: string;
  last_live_update?: string;
  last_month_rank?: number;
  last_month_point?: number;
}

export interface ClubDetails {
  circle: ClubRecord;
  members: import('@/lib/clubs/member-metrics').ClubMemberSnapshot[];
  clubRank?: number;
  fansToNextTier?: number;
  fansToLowerTier?: number;
  yesterdayFansToNextTier?: number;
  yesterdayFansToLowerTier?: number;
}
