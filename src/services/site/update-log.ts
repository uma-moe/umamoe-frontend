import type { IconName } from '@/components/icon-types';

export interface ChangeItem {
  text: string;
  link?: string; // Internal route link
}

export interface ChangeCategory {
  category: 'major' | 'improvement' | 'minor' | 'bugfix';
  label: string;
  icon?: IconName;
  /** The page the section is about, offered as its Open button. */
  link?: string;
  /** A page that did not exist before this release. */
  isNew?: boolean;
  items: ChangeItem[];
  betaOnly?: boolean;
  preview?: {
    image: string;
    alt: string;
    link: string;
    action: string;
  };
}

export interface UpdateEntry {
  title: string;
  date?: string;
  version?: string;
  season?: 'winter';
  summary?: string;
  categories: ChangeCategory[];
}

// Define your updates here - newest first
export const UPDATE_LOG: UpdateEntry[] = [
  {
    title: 'December update',
    version: '2.3',
    date: '2026-12-01',
    season: 'winter',
    summary:
      'Both things I promised last time are in: multi-race analysis and simulator results that are easier to read. Also three new tools, a regrouped menu, and snow.',
    categories: [
      {
        category: 'major',
        label: 'Team Compare',
        icon: 'users',
        link: '/simulator/teams',
        isNew: true,
        items: [
          { text: 'Put your CM teams into the same real CM rooms and see which one wins more.' },
          {
            text: 'The What if button swaps a skill or a whole build on one Uma and races it against the original.'
          },
          { text: 'Results are shown as the difference to your first team, room by room.' }
        ]
      },
      {
        category: 'major',
        label: 'Gacha Simulator',
        icon: 'dice',
        link: '/tools/gacha-simulator',
        isNew: true,
        items: [
          { text: 'Pull on live, preliminary and future banners with the game’s rates.' },
          { text: 'It can take its budget from your Carat Planner.' },
          {
            text: 'Every pull opens with a quirky animation and little sound effects, which you can turn off.'
          }
        ]
      },
      {
        category: 'major',
        label: 'Racecourse Viewer',
        icon: 'stadium',
        link: '/tools/racecourse-viewer',
        isNew: true,
        items: [
          { text: 'The game’s racecourses in 3D. Drag and zoom like a map.' },
          { text: 'Pick a course to see its line on the track and which way it runs.' }
        ]
      },
      {
        category: 'major',
        label: 'Race Analysis',
        icon: 'analysis',
        link: '/competitive/race-analysis',
        items: [
          {
            text: 'Multi-race sessions have their own analysis: Your Umas, Uma details, Points, Field and Skills.'
          },
          {
            text: 'Team Trials files with several races are read as one session, with a points breakdown.'
          },
          {
            text: 'Win rate estimates list the races behind them, with spurt and survival per runner.'
          },
          {
            text: 'The course map shows Speed Up check ranges. Keep zones are measured from the pacemaker.'
          },
          { text: 'Replays show which runners a debuff hit.' }
        ]
      },
      {
        category: 'major',
        label: 'Race Simulator',
        icon: 'stopwatch',
        link: '/simulator/race',
        items: [
          { text: 'The results are one page of sections, built like the race replay.' },
          { text: 'Replay the fastest, the average or the slowest race of a run.' },
          {
            text: 'Skills show where they usually fire. If one never did, you see whether it was the Wit roll or the condition.'
          },
          { text: 'Other builds are shown as changes to your current one.' },
          { text: 'Runs go up to 10,000 races.' },
          {
            text: 'Import runners from a screenshot of their details screen, a JSON file or the top CM teams.'
          },
          { text: 'Populating marks its runners and keeps yours.' }
        ]
      },
      {
        category: 'improvement',
        label: 'HP Calculator',
        icon: 'battery',
        link: '/simulator/hp',
        items: [
          {
            text: 'A new section, Where the HP goes, adds up the race from max HP to the finish, with a line for every skill.'
          },
          {
            text: 'Skills that could not trigger in this race are listed with the reason, like Rainy weather only.'
          }
        ]
      },
      {
        category: 'improvement',
        label: 'Build Optimizer',
        icon: 'tune',
        link: '/simulator/skills',
        items: [
          { text: 'Says when the runner-up build is as good as the recommended one.' },
          { text: 'A skill’s score is what you would lose by dropping it.' }
        ]
      },
      {
        category: 'improvement',
        label: 'Skill Explorer',
        icon: 'search',
        link: '/tools/skill-explorer',
        items: [
          {
            text: 'Each style is measured across four real CM ace builds instead of one generated build. Click Reference builds to see all four.'
          },
          { text: 'New chart for win rate by proc position, and 95% intervals on the values.' },
          { text: 'SP efficiency shows what a skill gives per skill point.' },
          {
            text: 'Evolved skills are in, and you can switch between inherited and own uniques.'
          }
        ]
      },
      {
        category: 'improvement',
        label: 'Timeline & Carat Planner',
        icon: 'timeline',
        link: '/timeline',
        items: [
          {
            text: 'Banners that show up in the game files early are listed as preliminary, here and in Master Data.'
          },
          { text: 'On select banners you can pick more than one rate-up.' },
          { text: 'Lower rarity featured trainees can be pull targets.' }
        ]
      },
      {
        category: 'improvement',
        label: 'CM Data',
        icon: 'trophy',
        link: '/competitive/cm-data',
        items: [
          {
            text: 'Skill charts show how often a skill activates within a part of the track. Drag the two handles to set the range.'
          }
        ]
      },
      {
        category: 'minor',
        label: 'Around the site',
        icon: 'compass',
        items: [
          {
            text: 'The menu is regrouped into CM Data, Race Analysis, Simulator and Tools. All links still work.'
          },
          { text: 'Pages start loading when you hover a link, so they open faster.' },
          {
            text: 'New Feedback tab on the right edge of every page. Tell me what is broken or missing.'
          },
          { text: 'Database search can match trainer names exactly.' },
          { text: 'JP art is shown where Global has no picture yet.' },
          { text: 'Christmas theme. The snowflake in the top bar turns it off.' }
        ]
      },
      {
        category: 'bugfix',
        label: 'Fixes',
        icon: 'check',
        items: [
          {
            text: 'Club fan gains over days a trainer was clubless are spread across those days.'
          },
          { text: 'Importing a veteran in the Lineage Planner replaces the old lineage.' },
          { text: 'Settings says whether connecting a login worked.' },
          { text: 'Race history puts each race on the turn it was run.' },
          { text: 'Carat Planner keeps your pulls when banners merge.' },
          { text: 'Master Data lists versions in the right order.' }
        ]
      }
    ]
  },
  {
    title: 'Race replay & Skill Explorer update',
    date: '2026-11-08',
    summary: 'Mostly usability improvements and making things generally better.',
    categories: [
      {
        category: 'major',
        label: 'Race replay',
        icon: 'play',
        items: [
          {
            text: 'Single race replays now have everything Hakuraku’s replay had, plus a few new things like skill gains, the last spurt calculation and clip export.',
            link: '/competitive/race-analysis'
          },
          { text: 'The view is cut down so it feels more familiar and is easier to use.' }
        ]
      },
      {
        category: 'major',
        label: 'Skill Explorer',
        icon: 'search',
        items: [
          {
            text: 'Big overhaul. I got a lot of feedback and criticism on the old version, so I pushed it a lot further.',
            link: '/tools/skill-explorer'
          },
          {
            text: 'Shows the generated reference build every skill is compared in. It’s not meant to be a perfect build.'
          },
          {
            text: 'Proc rates are a lot closer to real CM data, outside of a few outliers, and scoring should be much better on all tracks.'
          },
          {
            text: 'Added the optimal proc point, and for skills you can force through prerequisites (like the trigger-5 skills) what they’re worth at each proc point.'
          }
        ]
      },
      {
        category: 'improvement',
        label: 'Race Simulator',
        icon: 'stopwatch',
        items: [
          {
            text: 'You can now fill the field with 9 random real CM runners.',
            link: '/simulator/race'
          }
        ]
      },
      {
        category: 'minor',
        label: 'Smaller changes',
        icon: 'star',
        items: [
          { text: 'Race sim shows why a skill never activated.' },
          { text: 'Option to let position skills ignore place and field size.' },
          { text: 'Build Optimizer lists skills in shop order, and you can sort them.' },
          { text: 'Skill points use the game’s hint icon.' }
        ]
      },
      {
        category: 'bugfix',
        label: 'Fixes',
        icon: 'check',
        items: [
          { text: 'Uploading a lot of races at once no longer hits the rate limit.' },
          { text: 'Fixed saved partners not loading in the parent picker.' }
        ]
      },
      {
        category: 'minor',
        label: 'Coming next',
        icon: 'timeline',
        items: [
          { text: 'Multi race analysis.' },
          {
            text: 'Making the simulator results easier to understand, like we did with the race replay.'
          }
        ]
      }
    ]
  },
  {
    title: 'Hakuraku comes to uma.moe',
    version: '2.2',
    date: '2026-11-01',
    summary:
      'A new home for racing: Hakuraku’s race analysis, CM data and research join uma.moe, with new tools to simulate races, compare skills and plan builds.',
    categories: [
      {
        category: 'major',
        label: 'Race Simulator',
        icon: 'stopwatch',
        preview: {
          image: '/updates/2.2/race-simulator.jpg',
          alt: 'Race simulator setup with race options, course conditions and an interactive track breakdown.',
          link: '/simulator/race',
          action: 'Simulate a race'
        },
        items: [
          {
            text: 'Race your Veterans or a build code against a full field over many sampled races.'
          },
          {
            text: 'See win rates, finishing spread, skill activations and a replay.'
          }
        ]
      },
      {
        category: 'major',
        label: 'Race Analysis',
        icon: 'analysis',
        preview: {
          image: '/updates/2.2/race-analysis.jpg',
          alt: 'Race analysis with a race replay, runner positions and performance details.',
          link: '/competitive/race-analysis',
          action: 'Analyse your races'
        },
        items: [
          { text: 'Upload one race or a whole session to replay it.' },
          {
            text: 'Compare builds, HP, speed, position and skill timing.'
          },
          { text: 'Resimulate a race, or send runners to the simulator.' }
        ]
      },
      {
        category: 'major',
        label: 'Champions Meeting Data',
        icon: 'trophy',
        preview: {
          image: '/updates/2.2/cm-data.jpg',
          alt: 'Champions Meeting overview with running style win rates and the most represented Umas.',
          link: '/competitive/cm-data',
          action: 'Explore CM data'
        },
        items: [
          {
            text: 'CM results and simulations by running style, Uma and team.'
          },
          {
            text: 'Uma and team win rates, stats and skill performance.'
          },
          {
            text: 'Team and runner details with sample sizes and win ranges.'
          }
        ]
      },
      {
        category: 'major',
        label: 'Skill Explorer',
        icon: 'search',
        preview: {
          image: '/updates/2.2/skill-explorer.jpg',
          alt: 'Skill Explorer scatter plot comparing skill value and activation timing across courses.',
          link: '/tools/skill-explorer',
          action: 'Compare skills'
        },
        items: [
          {
            text: 'Modeled skill value on every course, CM and running style.'
          },
          {
            text: 'Proc timing, proc rate and error margin for each skill.'
          },
          {
            text: 'Filter by type, rarity or Uma, and open a skill for effects and sources.'
          }
        ]
      },
      {
        category: 'major',
        label: 'HP Calculator',
        icon: 'battery',
        preview: {
          image: '/updates/2.2/hp-calculator.jpg',
          alt: 'HP calculator setup with runner stats, course selection, recovery skills and race situations.',
          link: '/simulator/hp',
          action: 'Check your stamina'
        },
        items: [
          {
            text: 'Check she has the HP for a full final spurt on your course.'
          },
          {
            text: 'Account for green and recovery skills, debuffs and race situations.'
          },
          {
            text: 'See the stamina she needs as you adjust the build.'
          }
        ]
      },
      {
        category: 'major',
        label: 'Build Optimizer',
        icon: 'tune',
        preview: {
          image: '/updates/2.2/skill-planner.jpg',
          alt: 'Build optimizer setup with runner stats, a target race and a skill point budget.',
          link: '/simulator/skills',
          action: 'Plan a build'
        },
        items: [
          {
            text: 'Spend her leftover SP at the end of a career, for CM or Team Trials.'
          },
          {
            text: 'Set stats, hints and owned skills, then compare the best builds.'
          },
          {
            text: 'Review costs and gains, then share the setup as a build code.'
          }
        ]
      },
      {
        category: 'major',
        label: 'Research Library',
        icon: 'book',
        preview: {
          image: '/updates/2.2/research.jpg',
          alt: 'Hakuraku research library with searchable articles about racing and game mechanics.',
          link: '/research',
          action: 'Read the research'
        },
        items: [
          {
            text: 'Aya’s Hakuraku research on racing and game mechanics.'
          },
          {
            text: 'Search the library and read notes with formulas and figures.'
          }
        ]
      },
      {
        category: 'major',
        label: 'Master Data',
        icon: 'database',
        preview: {
          image: '/updates/2.2/master-data.jpg',
          alt: 'Master Data browser with game database tables, a SQL editor and query results.',
          link: '/tools/master-data',
          action: 'Browse game data'
        },
        items: [
          {
            text: 'Browse every game table and query it with SQL in your browser.'
          },
          {
            text: 'Follow linked columns, share queries and export JSON.'
          }
        ]
      }
    ]
  },
  {
    title: 'Usability update',
    date: '2026-09-30',
    categories: [
      {
        category: 'major',
        label: 'Pull plans & actual results',
        icon: 'diamond',
        items: [
          {
            text: 'Add banner notes and record actual pulls and copies. Both save and sync with your plan.',
            link: '/timeline?tab=carat-planner'
          },
          {
            text: 'Track goals and Uncap Crystals, compare results with your plan, and carry savings or extra spending forward.'
          }
        ]
      },
      {
        category: 'improvement',
        label: 'Income & ticket planning',
        icon: 'paid',
        items: [
          {
            text: 'Toggle monthly ticket shops individually, with exchange costs shown.',
            link: '/timeline?tab=carat-planner'
          },
          {
            text: 'See all projected resources through your last pull, or a 30-day preview for an empty plan.'
          },
          {
            text: 'Team Trials half classes now show weekly averages. Duplicate Daily Carat Packs count only once.'
          }
        ]
      },
      {
        category: 'improvement',
        label: 'Spark filters',
        icon: 'search',
        items: [
          {
            text: 'Filter lineage sparks by stars or occurrences, and combine main-parent requirements with AND/OR.',
            link: '/database'
          },
          {
            text: 'Ranges are remembered after reload. UQL supports occurrence searches like Groundwork = 3x.'
          }
        ]
      },
      {
        category: 'improvement',
        label: 'Parent picker',
        icon: 'lineage',
        items: [
          {
            text: 'Search bookmarked and partner parents by trainer username or Uma name.',
            link: '/tools/lineage-planner'
          }
        ]
      },
      {
        category: 'improvement',
        label: 'Timeline',
        icon: 'timeline',
        items: [
          {
            text: 'Smoother scrolling, dragging and date navigation in both Timeline views.',
            link: '/timeline'
          }
        ]
      },
      {
        category: 'bugfix',
        label: 'Layout improvements',
        icon: 'check',
        items: [
          {
            text: 'Better pull-plan layouts, compact mobile Notes/Results buttons and vertically centered dialogs.'
          }
        ]
      }
    ]
  },
  {
    title: 'uma.moe 2.0',
    version: '2.0',
    date: '2026-09-18',
    summary:
      'Rebuilt in Svelte for a lighter app, clearer tools, and a better experience on every screen.',
    categories: [
      {
        category: 'major',
        label: 'Rebuilt for performance',
        icon: 'gauge',
        items: [
          { text: 'Moved from Angular to Svelte. Pages and heavier tools now load on demand.' },
          { text: 'A consistent design, from phone to widescreen.' }
        ]
      },
      {
        category: 'improvement',
        label: 'Veterans & search',
        icon: 'veterans',
        items: [
          {
            text: 'Compact veteran cards, clearer comparisons, and target Uma affinity.',
            link: '/veterans'
          },
          { text: 'Refined filters with live UQL results as you type.', link: '/veterans' }
        ]
      },
      {
        category: 'improvement',
        label: 'Lineage & planning',
        icon: 'lineage',
        items: [
          {
            text: 'Pick parents and follow affinity through your lineage.',
            link: '/tools/lineage-planner'
          },
          { text: 'A refined Timeline and more room in the Carat Planner.', link: '/timeline' }
        ]
      }
    ]
  },
  {
    title: 'Carat Planner Accuracy and Sync',
    date: '2026-08-20',
    categories: [
      {
        category: 'major',
        label: 'More Accurate Planning',
        items: [
          {
            text: 'Completionist now selects the highest results and every optional dated reward',
            link: '/timeline?tab=carat-planner'
          },
          {
            text: "Older maxed plans are migrated to Completionist and restore missing Champion's Meeting qualifying-round income"
          },
          {
            text: 'Reward totals now respect the selected plan start date, reward availability, and exact event settings'
          }
        ]
      },
      {
        category: 'improvement',
        label: 'Reward Planning',
        items: [
          {
            text: 'Upcoming rewards are counted automatically. Turn off only the rewards you do not expect to collect'
          },
          {
            text: 'Story Events, missions, challenges, stories, free pulls, tickets, and Uncap Crystals use sourced dated rewards'
          },
          {
            text: "Cumulative login milestones, Valentine's Day, White Day, and Christmas gifts have separate planning toggles"
          },
          {
            text: 'Global, JP, news, mission, and fallback rewards are reconciled to prevent duplicate income'
          }
        ]
      },
      {
        category: 'improvement',
        label: 'Plan Sync and Sharing',
        items: [
          {
            text: 'Signed-in plans load immediately from this device, then sync compact changes across devices'
          },
          { text: 'Server updates are bundled and sent only when the plan actually changes' },
          {
            text: 'Signed-in plans use short share links. Signed-out plans use compressed self-contained links'
          }
        ]
      },
      {
        category: 'improvement',
        label: 'Faster Setup and Mobile',
        items: [
          {
            text: 'Quick presets, grouped controls, and clearer result choices make assumptions easier to configure'
          },
          { text: 'Manual changes are visibly tracked as edits to the selected preset' },
          {
            text: 'Mobile spacing, reward rows, help buttons, dropdowns, and plan controls use screen space more efficiently'
          },
          {
            text: 'Global banner settings and simple anniversary markers make long-term pull plans easier to review'
          }
        ]
      }
    ]
  },
  {
    title: 'August Update - Inheritance, Races & Planning',
    date: '2026-08-05',
    categories: [
      {
        category: 'major',
        label: 'Inheritance Results',
        items: [
          {
            text: 'Repeated sparks are grouped together and can show either total stars or the number of lineage occurrences',
            link: '/database'
          },
          {
            text: 'Collapse common, scenario, and race spark groups or hide unwanted sparks. Your choices are remembered'
          },
          {
            text: 'Split and combined views now show consistent inheritance chances and corrected scenario badges'
          }
        ]
      },
      {
        category: 'major',
        label: 'Filters & UQL',
        items: [
          {
            text: 'Filter common, scenario, and race whites by count or total stars for the full lineage or main parent',
            link: '/database'
          },
          {
            text: 'A new UQL guide explains scopes, exact three-way matching, every available property, operators, and ranking parameters',
            link: '/database'
          },
          {
            text: 'Training Scenario and special-spark filters now include clearer normal and upgraded choices'
          },
          { text: 'Switching searches no longer leaves stale UQL filters active' }
        ]
      },
      {
        category: 'improvement',
        label: 'Race Tools',
        items: [
          {
            text: 'Race Schedule now uses in-game race art in a denser calendar',
            link: '/database'
          },
          { text: 'Conflicting optimal races automatically move into the next available slot' },
          {
            text: 'Race views and history now show clearer grade, result, and cup visuals with names available on hover'
          }
        ]
      },
      {
        category: 'major',
        label: 'Carat Planner',
        items: [
          {
            text: 'Create, rename, duplicate, import, export, and switch between saved plans',
            link: '/timeline?tab=carat-planner'
          },
          {
            text: 'Plan multiple rate-up goals with published probabilities, exchange copies, and Rainbow or Gold Uncap Crystals'
          },
          {
            text: 'Project your balance using recurring income, upcoming rewards, free pulls, and selectable event results'
          },
          {
            text: 'A compact mobile layout makes plans, banner goals, rewards, and pull controls easier to use'
          }
        ]
      },
      {
        category: 'improvement',
        label: 'Timeline',
        items: [
          {
            text: 'Switch between horizontal and vertical timelines with compact gaps, Today, search, and event filters',
            link: '/timeline'
          },
          {
            text: 'Redesigned event details make rate-up odds, free pulls, rewards, races, predictions, and sources easier to scan'
          },
          {
            text: 'Improved full-screen and mobile layouts use space better, with reliable touch scrolling from interactive controls'
          }
        ]
      },
      {
        category: 'improvement',
        label: 'Guided Tours',
        items: [
          {
            text: 'New optional tours explain the redesigned Timeline, current Database workflow, and Carat Planner where available. Restart them anytime from the help button'
          }
        ]
      },
      {
        category: 'improvement',
        label: 'Circles',
        items: [
          {
            text: 'Circle pages now show live rank, tier progress, monthly navigation, and clearer club information',
            link: '/circles'
          },
          {
            text: 'Member progression can be explored as a chart or calendar with daily contributor breakdowns'
          },
          {
            text: 'Search members, customize visible metrics, open profiles, and export circle data'
          },
          { text: 'Progress averages no longer include an unfinished current day' }
        ]
      }
    ]
  },
  {
    title: 'Search & UQL Update',
    date: '2026-06-28',
    categories: [
      {
        category: 'major',
        label: 'UQL',
        items: [
          { text: 'optional white in (February S., priority = 0)', link: '/database' },
          { text: 'lineage white in (Ramp Up, priority = 2)' },
          { text: '0 is highest priority. Higher numbers tie-break later' },
          { text: 'Arithmetic: (Stamina + Power + Wit) >= 7. Wins % 2 = 0' },
          { text: 'Dirt = 0 means missing Dirt. == now works' },
          { text: 'Owned legacy: owned legacy = [] + affinity >= 150' }
        ]
      },
      {
        category: 'improvement',
        label: 'Lineage Picker',
        items: [
          {
            text: 'Remembers search, filters, tab/account, and sort',
            link: '/tools/lineage-planner'
          },
          { text: 'Spark, factor, scope, and star settings persist' },
          { text: 'Refresh clears memory. Other pickers open fresh' }
        ]
      },
      {
        category: 'minor',
        label: 'Borrow Search',
        items: [
          { text: 'View/copy stats shown. Trainer ID copy count updates', link: '/database' },
          { text: 'Trending sort added. It is the default only without filters' },
          { text: 'Spark-filtered searches still default to affinity' }
        ]
      },
      {
        category: 'bugfix',
        label: 'Sharing & Fixes',
        items: [
          { text: 'Prio controls for Preferred and Lineage whites', link: '/database' },
          { text: 'Advanced filters generate cleaner readable UQL' },
          { text: 'optional_white(...) links restore as readable UQL' },
          { text: 'Shared URLs keep selected legacy context safely' },
          { text: 'Manual, partner, and bookmark picks share safer' },
          { text: 'Invalid UQL highlights errors. Names handle punctuation' },
          { text: 'Owned legacy is faster and avoids hidden white filters' },
          { text: 'Manual Unknown legacy and UQL sync fixes' },
          { text: 'Bookmark refresh and GP spark highlights fixed' }
        ]
      }
    ]
  },
  {
    title: 'June Update - Search & Veteran Polish',
    date: '2026-06-01',
    categories: [
      {
        category: 'major',
        label: 'Search Updates',
        items: [
          {
            text: 'UQL and basic inheritance filters have been expanded for more precise parent searches',
            link: '/database'
          },
          {
            text: 'Owned legacy are now part of the Query and will be resolved if the link is shared',
            link: '/database'
          }
        ]
      },
      {
        category: 'improvement',
        label: 'Improvements',
        items: [
          {
            text: 'Profile and veteran data loading is more reliable',
            link: '/profile'
          },
          { text: 'Veteran displays' },
          { text: 'Skills have visually been overhauled' },
          {
            text: 'Timeline data has been updated for June events and banners',
            link: '/timeline'
          }
        ]
      },
      {
        category: 'bugfix',
        label: 'Bug Fixes',
        items: [
          {
            text: 'Fixed selected veterans not restoring correctly in some saved or shared filter states'
          },
          {
            text: 'Fixed stale app files after updates causing pages to fail loading for some users'
          }
        ]
      }
    ]
  },
  {
    title: '30.04 Update - Lineage Planner & More!',
    date: '2026-04-30',
    categories: [
      {
        category: 'major',
        label: 'New Features',
        items: [
          {
            text: 'Lineage Planner with full parent and grandparent planning',
            link: '/tools/lineage-planner'
          },
          {
            text: 'Veteran Picker! Supports veterans, Practice/Trainer ID lookups, bookmarks, and manual entry',
            link: '/tools/lineage-planner'
          },
          {
            text: 'Lineage Planner save/load/import/export support for sharing and backup',
            link: '/tools/lineage-planner'
          },
          {
            text: 'New Lineage White Factors filter for borrow optimization by depth-aware weighting',
            link: '/database'
          }
        ]
      },
      {
        category: 'improvement',
        label: 'Improvements',
        items: [
          { text: 'Inheritance database is more compact and easier to use on mobile' },
          { text: 'Lineage Planner and Veteran Picker received mobile responsiveness' },
          { text: 'Character picker now supports multiple sorting methods' },
          { text: 'Added spark proc rate displays to the database' },
          { text: 'Refreshed input styling across the site for consistent visuals' },
          { text: 'Inheritance database now supports full affinity sorting for a full lineage' },
          { text: 'Race filter now supports search-based adding' },
          { text: 'Navbar now includes a live server status indicator' }
        ]
      },
      {
        category: 'minor',
        label: 'Club Improvements',
        items: [
          {
            text: 'Club members are now searchable by both name and ID',
            link: '/circles'
          },
          {
            text: 'Trainer ID is now visible for club members',
            link: '/circles'
          },
          {
            text: 'Direct profile opening added in clubs',
            link: '/circles'
          },
          {
            text: 'Direct ID copy added to the clubs menu',
            link: '/circles'
          }
        ]
      }
    ]
  },
  {
    title: 'Lineage Planner & Inheritance Update',
    date: '2026-04-21',
    categories: [
      {
        category: 'major',
        label: 'New Features',
        items: [
          {
            text: 'Legacy Builder - plan full inheritance trees with parents and grandparents',
            link: '/tools/lineage-planner'
          },
          {
            text: 'Veteran Picker - pick parents from veterans, ID lookups, bookmarks, or manual entry',
            link: '/tools/lineage-planner'
          },
          {
            text: 'Bookmarks - save entries from the Inheritance Database for quick reuse',
            link: '/database'
          }
        ]
      },
      {
        category: 'improvement',
        label: 'Database & UI Improvements',
        items: [
          { text: 'Spark proc rates shown for each entry' },
          { text: 'Per-parent affinity values, not just the combined total' },
          { text: 'Sort by true affinity for your chosen legacy' },
          { text: 'Race filter now uses a search bar instead of dropdowns' },
          { text: 'Live server status indicator in the navbar' },
          { text: 'Cleaner, more mobile-friendly database layout' },
          { text: 'Mobile layout for the Legacy Tree view' },
          { text: 'Refreshed inputs across the site for visual consistency' }
        ]
      },
      {
        category: 'minor',
        label: 'Minor Changes',
        items: [
          {
            text: 'Search clubs by user ID or name',
            link: '/circles'
          },
          { text: 'User ID shown beneath club member names for easy copying' }
        ]
      },
      {
        category: 'bugfix',
        label: 'Bug Fixes',
        items: [{ text: 'Fixed login issues' }]
      }
    ]
  },
  {
    title: '🐴 Easter Update 🐇 Part 1',
    date: '2026-04-01',
    categories: [
      {
        category: 'major',
        label: 'Major Changes',
        items: [
          { text: 'User logins - sign in to save and sync your data' },
          {
            text: 'Profile page - view your trainer stats, veterans, and more',
            link: '/profile'
          },
          {
            text: 'Veteran browser - browse, filter, and inspect your trained characters',
            link: '/profile'
          }
        ]
      },
      {
        category: 'improvement',
        label: 'Improvements',
        items: [
          { text: 'Search for parents with specific run races in the inheritance database' },
          {
            text: 'Spark splitting - click a parent to view their individual sparks',
            link: '/database'
          }
        ]
      },
      {
        category: 'minor',
        label: 'Minor Changes',
        items: [
          { text: 'Infinite scroll replaces pagination in the veteran browser' },
          { text: 'Updated rank badge color scheme' },
          { text: 'Consistent race grade colors across all dialogs' },
          { text: 'Added export instructions for veteran data upload' },
          { text: 'Various layout and styling improvements' }
        ]
      }
    ]
  },
  {
    title: 'Timeline Improvements & Predictions',
    date: '2026-03-01',
    categories: [
      {
        category: 'improvement',
        label: 'Improvements',
        items: [
          {
            text: "Improved the timeline's prediction algorithm to provide much stabler output for future event dates based on recent official announcements."
          },
          {
            text: 'Added layout adjustments to better account for uneven prediction gaps like dead weeks.'
          }
        ]
      }
    ]
  },
  {
    title: 'February 2026 Update',
    date: '2026-02-15',
    categories: [
      {
        category: 'major',
        label: 'Major Changes',
        items: [
          {
            text: 'New Trainer Rankings page - monthly, all-time, and recent gain leaderboards',
            link: '/rankings'
          }
        ]
      },
      {
        category: 'improvement',
        label: 'Improvements',
        items: [
          {
            text: 'Added include/exclude character filters for main parents and grandparents',
            link: '/database'
          },
          { text: 'Adjusted selection dialogs to match site design' },
          { text: 'Improved mobile responsive layout for inheritance filters' },
          {
            text: 'Circle calendar view, daily gain graph, and row display mode',
            link: '/circles'
          }
        ]
      },
      {
        category: 'minor',
        label: 'Minor Changes',
        items: [
          {
            text: 'Rankings support sorting by various metrics across all-time and recent gains tabs'
          },
          { text: 'Rankings show circle affiliation with link to club page' },
          { text: 'Responsive mobile layout with compact number formatting for rankings' },
          { text: 'Include prior circle fans in progression data' },
          {
            text: 'Max followers indicator in inheritance database',
            link: '/database'
          }
        ]
      }
    ]
  },
  {
    title: 'January 2026 Update',
    date: '2026-01-04',
    categories: [
      {
        category: 'major',
        label: 'Major Changes',
        items: [
          {
            text: 'New statistic for Team Trials, including new filters for scenarios',
            link: '/tools/statistics'
          }
        ]
      },
      {
        category: 'minor',
        label: 'Minor Changes',
        items: [
          {
            text: 'Added filter for total star count in inheritance',
            link: '/database?filters=eyJic3MiOjl9'
          },
          { text: 'Improved active filter chip display' },
          { text: 'Made filter UI more compact and responsive' },
          { text: 'Improved mobile filtering for statistics page' }
        ]
      },
      {
        category: 'bugfix',
        label: 'Bug Fixes',
        items: [
          { text: 'Fixed filter changes not updating results immediately' },
          { text: 'Fixed number inputs only updating on blur instead whiles typing' },
          { text: 'Fixed min white count not being saved in URL/shareable links' },
          { text: 'Fixed main white filter chip not being removable via active filters' },
          { text: 'Fixed active filter chips vertical alignment issues' },
          { text: 'Fixed filter state not syncing properly between components' },
          { text: 'Fixed min main white count filter not being applied to result count query' },
          {
            text: 'Fixed result count cache returning stale counts for different filter combinations'
          },
          {
            text: 'Fixed optional white factor filtering breaking search with non-affinity sort orders'
          },
          { text: 'Fixed sort being ignored when using optional white factor scoring' }
        ]
      }
    ]
  }
];
