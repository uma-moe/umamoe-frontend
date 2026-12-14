import { DatabaseSync } from 'node:sqlite';
import { writeFileSync } from 'node:fs';
import { format, resolveConfig } from 'prettier';

// Run with the Global master.mdb from umamoe-resources. Only project the rows the report uses.
const db = new DatabaseSync(process.argv[2] ?? '../umamoe-resources/master.mdb', {
  readOnly: true
});
const all = (sql, ...params) => db.prepare(sql).all(...params);
const names = new Map(
  all('SELECT "index" AS id, text FROM text_data WHERE category=23').map((r) => [r.id, r.text])
);
const items = Object.fromEntries(names);
function reward(id, amount) {
  const name = names.get(id);
  if (!name) throw Error('Missing item ' + id);
  items[id] = name;
  return { id, amount };
}

const records = all(
  'SELECT scenario_id as scenario,need_record_min AS score,reward_item_category AS category,reward_item_id AS id,reward_num AS amount FROM single_mode_scenario_record ORDER BY scenario_id,need_record_min'
).map(({ scenario, score, category, id, amount }) => {
  if (category === 55)
    names.set(id, all('SELECT text FROM text_data WHERE category=65 AND "index"=?', id)[0]?.text);
  return { scenario, score, ...reward(id, amount), title: category === 55 };
});

const classes = all(
  'SELECT * FROM team_stadium_class_reward WHERE team_stadium_id=1 ORDER BY team_class,class_reward_type'
).map((r) => {
  const items = [];
  for (let i = 1; i <= 5; i++) {
    const id = r['item_id_' + i];
    if (id) items.push(reward(id, r['item_num_' + i]));
  }
  return { tier: r.team_class, type: r.class_reward_type, items };
});
const ranks = all(
  'SELECT team_min_value AS score,item_id,item_num FROM team_stadium_rank WHERE item_num>0 ORDER BY score'
).map((r) => ({ score: r.score, ...reward(r.item_id, r.item_num) }));
function prizes(sql) {
  return all(sql).map((r) => reward(r.item_id, r.item_num));
}
const champions = prizes(
  'SELECT item_id,item_num FROM champions_entry_reward WHERE champions_id=0'
);
const boxes = all(
  `SELECT b.box_id AS id,b.box_step AS step,d.difficulty_id as difficulty FROM single_mode_difficulty_box b JOIN single_mode_difficulty_mode d USING(reward_set_id) ORDER BY d.difficulty_id, b.box_step`
).map((b) => {
  const rows = all(
    'SELECT item_category,item_id,item_num FROM single_mode_difficulty_box_reward WHERE box_id=? ORDER BY id',
    b.id
  );
  const drops = rows.map(({ item_id: id, item_num: amount, item_category: category }) => {
    if (category === 102) {
      const card = all('SELECT text FROM text_data WHERE category=4 AND "index"=?', id)[0];
      if (!card) throw Error('Missing trainee ' + id);
      names.set(id, card.text + ' Star Piece');
    }
    return { ...reward(id, amount), piece: category === 102 };
  });
  return { ...b, drops };
});

const programs = Object.fromEntries(
  all(
    'SELECT p.id,t.text AS name FROM single_mode_program p JOIN text_data t ON t."index"=p.race_instance_id AND t.category=28 ORDER BY p.id'
  ).map(({ id, name }) => [id, name])
);

const raceSets = all(
  `SELECT DISTINCT t.text AS name,p.reward_set_id AS pool FROM single_mode_program p JOIN text_data t ON t."index"=p.race_instance_id AND t.category=28 ORDER BY name,pool`
);
const pools = all('SELECT * FROM single_mode_reward_set ORDER BY reward_set_id,bonus, item_id');
const races = [];
for (const name of new Set(raceSets.map((r) => r.name))) {
  const eligible = raceSets.filter((r) => r.name === name).map((r) => r.pool);
  // Multiple course variants can have different shoes. Keep the rewards common to every variant.
  const choices = eligible.map((id) => pools.filter((r) => r.reward_set_id === id));
  const drops = [];
  for (const r of choices[0]) {
    if (r.order_min !== 1 || ![1, 18].includes(r.order_max))
      throw Error('Check finish condition for ' + name);
    const match = (row) =>
      r.item_id === row.item_id &&
      r.item_num === row.item_num &&
      r.odds === row.odds &&
      r.bonus === row.bonus &&
      r.order_max === row.order_max;
    if (!choices.every((set) => set.some(match))) continue;
    const existing = drops.find(
      (drop) =>
        drop.id === r.item_id &&
        drop.amount === r.item_num &&
        drop.percent === r.odds / 10000 &&
        drop.win === (r.order_max === 1) &&
        Boolean(drop.bonuses.length) === Boolean(r.bonus)
    );
    if (existing) {
      if (r.bonus) existing.bonuses.push(r.bonus);
      continue;
    }

    drops.push({
      ...reward(r.item_id, r.item_num),
      percent: r.odds / 10000,
      win: r.order_max === 1,
      bonuses: r.bonus ? [r.bonus] : []
    });
  }

  const variants = eligible.length > 1;
  const key = JSON.stringify(drops);
  const group = races.find(
    (group) => group.variants === variants && JSON.stringify(group.drops) === key
  );
  if (group) group.names.push(name);
  else races.push({ names: [name], drops, variants });
}

const caps = all(
  'SELECT id,max_speed,max_stamina,max_pow,max_guts,max_wiz FROM single_mode_scenario ORDER BY id'
).map(({ id, max_speed, max_stamina, max_pow, max_guts, max_wiz }) => ({
  id,
  limits: [max_speed, max_stamina, max_pow, max_guts, max_wiz].map((value) => 1200 + value)
}));
db.close();
const path = 'src/pages/training/report/rewards/global.json';
const config = await resolveConfig(path);
writeFileSync(
  'src/pages/training/report/scenario/global-caps.json',
  await format(JSON.stringify(caps), { ...config, filepath: path })
);
writeFileSync(
  path,
  await format(
    JSON.stringify({ items, programs, records, races, boxes, classes, ranks, champions }),
    {
      ...config,
      filepath: path
    }
  )
);
