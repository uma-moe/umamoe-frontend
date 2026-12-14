import { contenders } from '../report/scenario/grandmasters';
import { colors, type Color, type Shard } from '../report/scenario/snapshot';

const commands = [101, 105, 102, 103, 106];
const chara = { red: 9040, blue: 9041, yellow: 9042 };
function id(shard: Shard) {
  return colors.indexOf(shard.color) * 8 + (shard.stat ?? 0) + 1;
}

export function exampleTrees() {
  let board: Shard[] = [];
  let cycle = 0;
  const levels = { red: 0, blue: 0, yellow: 0 };

  return (turn: number, facility: number, friendships: boolean[], passion: boolean) => {
    if (turn < 3) return undefined;

    const roll = contenders(board);
    const active = roll?.options[cycle % roll.options.length];
    if (active) levels[active]++;

    const theme: Color = colors[cycle % 3] ?? 'yellow';
    const alternate: Color = colors[(cycle + 1) % 3] ?? 'red';
    const chosen = cycle % 3 === 0 ? theme : alternate;
    const pattern = [theme, alternate, alternate, theme, chosen, theme, alternate, theme];
    const options = active
      ? []
      : commands.map((command_id, i) => {
          const color = colors[(turn * 7 + i * 5 + Math.floor(turn / 3)) % 3] ?? 'red';
          const shard = {
            color: i === facility ? (pattern[board.length] ?? theme) : color,
            stat: (turn * turn + i * 3 + turn) % 6
          };
          const doubled =
            board.length < 7 && Boolean(friendships[i]) && (i !== 4 || turn % 2 === 0);
          return { command_id, spirit_id: id(shard), is_boost: Number(doubled), shard };
        });
    const result = {
      spirit_info_array: board.map((s, i) => ({ spirit_id: id(s), spirit_num: i + 1 })),
      venus_chara_info_array: colors.map((color) => ({
        chara_id: chara[color],
        venus_level: levels[color]
      })),
      venus_spirit_active_effect_info_array: active ? [{ chara_id: chara[active] }] : [],
      venus_chara_command_info_array: options.map(({ command_id, spirit_id, is_boost }) => ({
        command_id,
        spirit_id,
        is_boost
      }))
    };

    if (active) {
      cycle++;
      board = [];
    } else {
      const option = options[facility];
      const shard = option?.shard ?? { color: pattern[board.length] ?? theme, stat: turn % 6 };
      board.push(shard);
      if (option?.is_boost) board.push(shard);
      if (passion && board.length < 8) board.push({ color: theme, stat: 5 });
    }
    return result;
  };
}
