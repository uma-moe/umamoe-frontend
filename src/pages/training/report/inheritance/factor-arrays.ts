import { fields } from '@/pages/profile/records/records-data';

export function factorArrays(data: unknown) {
  const arrays: unknown[][] = [];
  if (!fields(data)) return arrays;

  for (const root of [data, data.single_mode_load_common]) {
    if (!fields(root)) continue;
    if (Array.isArray(root.effected_factor_array)) arrays.push(root.effected_factor_array);
    if (!Array.isArray(root.unchecked_event_array)) continue;

    for (const event of root.unchecked_event_array) {
      if (!fields(event)) continue;

      for (const item of [event, event.event_contents_info]) {
        if (fields(item) && Array.isArray(item.effected_factor_array))
          arrays.push(item.effected_factor_array);
      }
    }
  }

  return arrays;
}
